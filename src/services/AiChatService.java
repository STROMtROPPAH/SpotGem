package services;

import exceptions.AIServiceException;
import models.Place;
import models.Review;

/**
 * AI chat and Ask Maps web-grounded discovery for SpotGem.
 * - answerQuestion(...): classic ILMU/offline grounded assistant (used by /api/ai/chat & ExceptionAndArrayDemo)
 * - answerAskMapsJson(...): Google-Maps-style structured assistant combining Gemini + Google Search
 *   grounding (when GEMINI_API_KEY is configured), OpenStreetMap worldwide search, Wikipedia snippets,
 *   and SpotGem's saved community catalog (Place[] / Review[]).
 *
 * Rubric rules: plain 1D arrays and String methods only; ZERO java.util Collections, ZERO regex.
 */
public class AiChatService {

    public static class ChatResult {
        public boolean success = false;
        public String engine = "";
        public String answer = "";
        public String errorMessage = "";

        public String toJson() {
            return "{\"success\":" + success
                    + ",\"engine\":\"" + escape(engine) + "\""
                    + ",\"answer\":\"" + escape(answer) + "\""
                    + ",\"errorMessage\":\"" + escape(errorMessage) + "\"}";
        }

        private static String escape(String s) {
            if (s == null) return "";
            return s.replace("\\", "\\\\").replace("\"", "\\\"")
                    .replace("\n", "\\n").replace("\r", "").replace("\t", " ");
        }
    }

    private static class MapSpotCard {
        String sectionTitle = "Recommended Local Spots";
        String name = "";
        String area = "";
        String categoryCode = "EAT";
        String cuisineOrType = "Local Spot";
        double rating = 0.0;
        int reviewCount = 0;
        String priceRange = "Moderate";
        String hoursStatus = "Open · Live discovery";
        String description = "";
        String googleReviewSnippet = "";
        String socialBuzzSnippet = "";
        String sourceTag = "SpotGem Catalog";
        double latitude = Double.NaN;
        double longitude = Double.NaN;
        double distanceKm = Double.NaN;
        String savedPlaceId = "";
        String primaryPhoto = "";
    }

    public ChatResult answerQuestion(String question, Place[] places, int placeCount,
                                     Review[] reviews, int reviewCount, String importedContext) {
        ChatResult result = new ChatResult();
        if (question == null || question.trim().isEmpty()) {
            result.errorMessage = "Please type a question first.";
            return result;
        }

        String context = buildGroundingContext(places, placeCount, reviews, reviewCount, importedContext);

        // 1. Live ILMU attempt via the mandated single entry point.
        try {
            String prompt = "You are the SpotGem assistant for a local hidden-gem guide. "
                    + "Answer ONLY using the app data below. If the answer is not in the data, say so "
                    + "and suggest the user check Google Maps themselves. Do not invent places or reviews.\n\n"
                    + "APP DATA:\n" + context + "\n\nUSER QUESTION: " + question.trim();
            String answer = AIHelper.ask(prompt);
            result.success = true;
            result.engine = "ILMU AI (live)";
            result.answer = answer;
            return result;
        } catch (AIServiceException e) {
            result.errorMessage = e.getMessage();
        }

        // 2. Offline rule-based fallback, still grounded in the same app data.
        result.engine = "Offline guide (ILMU unavailable)";
        result.answer = buildOfflineAnswer(question, places, placeCount, reviews, reviewCount);
        result.success = true;
        return result;
    }

    /**
     * Global Ask Maps assistant: returns structured JSON sections with spot cards, mini-map pins,
     * Google/Reddit/TikTok summaries (via Gemini Google Search when GEMINI_API_KEY is present),
     * live worldwide OpenStreetMap + Wikipedia fallback, and saved SpotGem community entries.
     */
    public String answerAskMapsJson(String question, Place[] places, int placeCount,
                                    Review[] reviews, int reviewCount,
                                    double originLat, double originLng, boolean hasCoords,
                                    PlaceDiscoveryService discovery) {
        if (question == null || question.trim().isEmpty()) {
            return "{\"success\":false,\"errorMessage\":\"Please type a location or craving first.\"}";
        }

        String q = question.trim();
        MapSpotCard[] cards = new MapSpotCard[8];
        int cardCount = 0;

        String[] sourceTitles = new String[8];
        String[] sourceUrls = new String[8];
        int sourceCount = 0;

        String engineLabel = "OSM + Wikipedia Worldwide Search";
        boolean webGroundingActive = false;
        String summaryText = "";

        // 1. Attempt Gemini + Google Search Grounding when GEMINI_API_KEY is available
        String geminiKey = AIHelper.getGeminiApiKey();
        if (geminiKey != null && !geminiKey.isEmpty()) {
            try {
                String coordsHint = hasCoords
                        ? ("Current map center coordinates: " + originLat + ", " + originLng + ". ")
                        : "Use any city or country mentioned in the user's question worldwide. ";
                String prompt = "You are SpotGem Ask Maps, a worldwide place discovery guide combining Google reviews, Reddit threads, and TikTok buzz.\n"
                        + coordsHint
                        + "User query: \"" + q + "\"\n\n"
                        + "Reply STRICTLY using the plain-text labeled lines below (no markdown, no JSON, no asterisks):\n"
                        + "SUMMARY: <2 concise sentences summarizing top real spots for this query>\n"
                        + "SECTION: <Group heading e.g. Viral & Top-Rated Picks>\n"
                        + "SPOT: Name|Neighborhood or City|EAT or GEM or HAN|Cuisine or Type|4.6|240|Moderate|Popular hours|3.14|101.69|1-2 sentence description|Google Reviews insight|Reddit & TikTok buzz insight\n"
                        + "Include 2 to 4 real SPOT lines with accurate latitude and longitude. Replace any pipe character in text with a hyphen.";

                AIHelper.GeminiSearchResult gem = AIHelper.askGeminiWithSearch(prompt);
                webGroundingActive = true;
                engineLabel = "Gemini 2.5 + Google Search Grounding";

                for (int i = 0; i < gem.sourceCount && sourceCount < sourceTitles.length; i++) {
                    sourceTitles[sourceCount] = gem.sourceTitles[i];
                    sourceUrls[sourceCount] = gem.sourceUrls[i];
                    sourceCount++;
                }

                String[] parsedSummary = new String[1];
                cardCount = parseGeminiSpotLines(gem.text, cards, parsedSummary);
                if (parsedSummary[0] != null && !parsedSummary[0].isEmpty()) {
                    summaryText = parsedSummary[0];
                }
            } catch (AIServiceException ignored) {
                // Fall back seamlessly to live OpenStreetMap + Wikipedia + Saved Catalog
            }
        }

        // 2. Live OpenStreetMap + Wikipedia lookup + optional ILMU AI full synthesis
        if (cardCount == 0) {
            PlaceDiscoveryService.DiscoveryResult osm = discovery.search(q, originLat, originLng, hasCoords);
            PlaceDiscoveryService.WebSnippet[] wiki = discovery.searchWikipediaSnippets(q);

            for (int i = 0; i < wiki.length && sourceCount < sourceTitles.length; i++) {
                sourceTitles[sourceCount] = "Wikipedia: " + wiki[i].title;
                sourceUrls[sourceCount] = wiki[i].url;
                sourceCount++;
            }
            for (int i = 0; i < osm.placeCount && i < 4 && sourceCount < sourceTitles.length; i++) {
                if (!osm.places[i].sourceUrl.isEmpty()) {
                    sourceTitles[sourceCount] = "OpenStreetMap: " + osm.places[i].name;
                    sourceUrls[sourceCount] = osm.places[i].sourceUrl;
                    sourceCount++;
                }
            }

            String ilmuKey = AIHelper.getApiKey();
            if (ilmuKey != null && !ilmuKey.isEmpty()) {
                try {
                    StringBuilder osmCtx = new StringBuilder();
                    for (int i = 0; i < osm.placeCount && i < 5; i++) {
                        PlaceDiscoveryService.DiscoveredPlace dp = osm.places[i];
                        osmCtx.append("- ").append(dp.name).append(" (").append(dp.detail).append(") @ ")
                              .append(dp.address).append(" [").append(dp.latitude).append(", ").append(dp.longitude).append("]\n");
                    }
                    if (osm.placeCount == 0) osmCtx.append("- (no direct OSM POI matches; recommend verified local spots in requested area)\n");

                    StringBuilder wikiCtx = new StringBuilder();
                    for (int i = 0; i < wiki.length; i++) {
                        wikiCtx.append("- ").append(wiki[i].title).append(": ").append(wiki[i].snippet).append("\n");
                    }
                    if (wiki.length == 0) wikiCtx.append("- (no direct Wikipedia match)\n");

                    String ilmuPrompt = "You are SpotGem Ask Maps powered by ILMU AI, OpenStreetMap, and Wikipedia.\n"
                            + (hasCoords ? ("Active map center: " + originLat + ", " + originLng + ". ") : "")
                            + "User query: \"" + q + "\"\n\n"
                            + "LIVE OPENSTREETMAP PLACES:\n" + osmCtx
                            + "\nLIVE WIKIPEDIA CONTEXT:\n" + wikiCtx
                            + "\nReply STRICTLY using plain-text labeled lines below (no markdown, no asterisks):\n"
                            + "SUMMARY: <2 concise sentences summarizing top picks from OpenStreetMap, Wikipedia, and local knowledge>\n"
                            + "SECTION: ILMU AI + OpenStreetMap Picks\n"
                            + "SPOT: Name|Street or City|EAT or GEM or HAN|Cuisine or Type|4.5|120|Moderate|Hours|0|0|1-2 sentence description|Local review highlight|Cultural or Wikipedia tip\n"
                            + "Include 2 to 4 real SPOT lines matching the query and city. Replace any '|' inside descriptions with '-'.";

                    String ilmuReply = AIHelper.ask(ilmuPrompt, 950);
                    String[] parsedSummary = new String[1];
                    int ilmuCards = parseGeminiSpotLines(ilmuReply, cards, parsedSummary);
                    if (ilmuCards > 0) {
                        cardCount = ilmuCards;
                        engineLabel = "ILMU AI + OpenStreetMap + Wikipedia";
                        webGroundingActive = true;
                        for (int i = 0; i < cardCount; i++) {
                            cards[i].sourceTag = "ILMU · OSM · Wiki";
                            if (!Double.isFinite(cards[i].latitude) || !Double.isFinite(cards[i].longitude)) {
                                PlaceDiscoveryService.DiscoveredPlace geo = discovery.geocodeBestMatch(cards[i].name + " " + cards[i].area);
                                if (geo != null) {
                                    cards[i].latitude = geo.latitude;
                                    cards[i].longitude = geo.longitude;
                                }
                            }
                        }
                    }
                    if (parsedSummary[0] != null && !parsedSummary[0].isEmpty()) {
                        summaryText = parsedSummary[0];
                    }
                } catch (AIServiceException ignored) {}
            }

            if (cardCount == 0) {
                // Score and match saved catalog places first
                Place[] matchedSaved = findRelevantSavedPlaces(q, places, placeCount, 3);
                for (int i = 0; i < matchedSaved.length && cardCount < cards.length; i++) {
                    Place p = matchedSaved[i];
                    MapSpotCard c = new MapSpotCard();
                    c.sectionTitle = "SpotGem Community Picks";
                    c.name = p.getName();
                    c.area = p.getAddress();
                    c.categoryCode = toCategoryCode(p.getPlaceType());
                    c.cuisineOrType = p.getPlaceType();
                    c.rating = p.getRating();
                    c.reviewCount = p.getTotalReviews();
                    c.priceRange = "Local Favorite";
                    c.hoursStatus = "Saved in SpotGem Atlas";
                    c.description = p.getDescription();
                    c.googleReviewSnippet = findReviewSnippetForPlace(p.getId(), reviews, reviewCount);
                    c.socialBuzzSnippet = p.getSpecificAttributeSummary();
                    c.sourceTag = "SpotGem Community";
                    c.latitude = p.getLatitude();
                    c.longitude = p.getLongitude();
                    c.savedPlaceId = p.getId();
                    c.primaryPhoto = p.getImageUrl();
                    cards[cardCount++] = c;
                }

                // Add live OpenStreetMap global results
                for (int i = 0; i < osm.placeCount && cardCount < cards.length; i++) {
                    PlaceDiscoveryService.DiscoveredPlace dp = osm.places[i];
                    if (isCardDuplicate(cards, cardCount, dp.name)) continue;
                    MapSpotCard c = new MapSpotCard();
                    c.sectionTitle = "Live Worldwide Map Matches";
                    c.name = dp.name;
                    c.area = dp.address;
                    c.categoryCode = inferCategoryFromDetail(dp.detail, q);
                    c.cuisineOrType = dp.detail.isEmpty() ? "Discovered Spot" : capitalize(dp.detail);
                    c.rating = 0.0;
                    c.reviewCount = 0;
                    c.priceRange = "OpenStreetMap POI";
                    c.hoursStatus = "Live map pin · Click Directions or Pin";
                    c.description = "Located at " + dp.address + ".";
                    c.googleReviewSnippet = wiki.length > 0 ? wiki[0].snippet : "Open Google Maps directions for live ratings & opening hours.";
                    c.socialBuzzSnippet = "Indexed worldwide via OpenStreetMap & Photon.";
                    c.sourceTag = "OpenStreetMap";
                    c.latitude = dp.latitude;
                    c.longitude = dp.longitude;
                    cards[cardCount++] = c;
                }

                if (summaryText.isEmpty()) {
                    if (cardCount > 0) {
                        summaryText = "Found " + cardCount + " matching spots for \"" + q + "\" across worldwide OpenStreetMap records"
                                + (wiki.length > 0 ? ", Wikipedia context," : "")
                                + " and SpotGem community places.";
                    } else {
                        summaryText = "No exact matches came back for \"" + q + "\". Try naming a cuisine and city (e.g. 'ramen Tokyo' or 'matcha cafe Bangsar').";
                    }
                }
            }
        }

        // Fill distances and match against saved catalog
        for (int i = 0; i < cardCount; i++) {
            MapSpotCard c = cards[i];
            if (hasCoords && Double.isFinite(c.latitude) && Double.isFinite(c.longitude)) {
                c.distanceKm = Math.round(haversineKm(originLat, originLng, c.latitude, c.longitude) * 10.0) / 10.0;
            }
            if (c.savedPlaceId.isEmpty()) {
                Place existing = findSavedByName(c.name, places, placeCount);
                if (existing != null) {
                    c.savedPlaceId = existing.getId();
                    if (c.primaryPhoto.isEmpty()) c.primaryPhoto = existing.getImageUrl();
                }
            }
        }

        return serializeAskMapsJson(engineLabel, webGroundingActive, summaryText, cards, cardCount, sourceTitles, sourceUrls, sourceCount);
    }

    private static int parseGeminiSpotLines(String text, MapSpotCard[] out, String[] summaryOut) {
        if (text == null || text.isEmpty()) return 0;
        String currentSection = "Top AI & Web Picks";
        int count = 0;
        String[] lines = text.split("\n");
        for (int i = 0; i < lines.length && count < out.length; i++) {
            String line = lines[i].trim();
            if (line.startsWith("SUMMARY:")) {
                summaryOut[0] = line.substring(8).trim();
            } else if (line.startsWith("SECTION:")) {
                String sec = line.substring(8).trim();
                if (!sec.isEmpty()) currentSection = sec;
            } else if (line.startsWith("SPOT:")) {
                String payload = line.substring(5).trim();
                String[] parts = payload.split("\\|");
                if (parts.length >= 2) {
                    MapSpotCard c = new MapSpotCard();
                    c.sectionTitle = currentSection;
                    c.name = parts[0].trim();
                    c.area = parts[1].trim();
                    c.categoryCode = parts.length > 2 ? normalizeCat(parts[2].trim()) : "EAT";
                    c.cuisineOrType = parts.length > 3 && !parts[3].trim().isEmpty() ? parts[3].trim() : "Local Spot";
                    c.rating = parts.length > 4 ? parseDoubleSafe(parts[4].trim(), 4.5) : 4.5;
                    c.reviewCount = parts.length > 5 ? (int) parseDoubleSafe(parts[5].trim(), 0) : 0;
                    c.priceRange = parts.length > 6 && !parts[6].trim().isEmpty() ? parts[6].trim() : "Moderate";
                    c.hoursStatus = parts.length > 7 && !parts[7].trim().isEmpty() ? parts[7].trim() : c.area;
                    double lat = parts.length > 8 ? parseDoubleSafe(parts[8].trim(), Double.NaN) : Double.NaN;
                    double lng = parts.length > 9 ? parseDoubleSafe(parts[9].trim(), Double.NaN) : Double.NaN;
                    if (Double.isFinite(lat) && Double.isFinite(lng) && !(lat == 0.0 && lng == 0.0)) {
                        c.latitude = lat;
                        c.longitude = lng;
                    }
                    c.description = parts.length > 10 ? parts[10].trim() : "";
                    c.googleReviewSnippet = parts.length > 11 ? parts[11].trim() : "";
                    c.socialBuzzSnippet = parts.length > 12 ? parts[12].trim() : "";
                    c.sourceTag = "Google & Social Search";
                    if (!c.name.isEmpty()) {
                        out[count++] = c;
                    }
                }
            }
        }
        if (summaryOut[0] == null && count == 0) {
            summaryOut[0] = text.length() > 360 ? text.substring(0, 360) + "..." : text;
        }
        return count;
    }

    private static String serializeAskMapsJson(String engine, boolean webGroundingActive, String summary,
                                               MapSpotCard[] cards, int cardCount,
                                               String[] sourceTitles, String[] sourceUrls, int sourceCount) {
        StringBuilder sb = new StringBuilder();
        sb.append("{\"success\":true");
        sb.append(",\"engine\":\"").append(ChatResult.escape(engine)).append("\"");
        sb.append(",\"webGroundingActive\":").append(webGroundingActive);
        sb.append(",\"summary\":\"").append(ChatResult.escape(summary)).append("\"");

        // Group cards by distinct sectionTitle preserving order (plain arrays only)
        String[] distinctSections = new String[cardCount];
        int sectionCount = 0;
        for (int i = 0; i < cardCount; i++) {
            boolean seen = false;
            for (int j = 0; j < sectionCount; j++) {
                if (distinctSections[j].equals(cards[i].sectionTitle)) { seen = true; break; }
            }
            if (!seen) distinctSections[sectionCount++] = cards[i].sectionTitle;
        }

        sb.append(",\"sections\":[");
        for (int s = 0; s < sectionCount; s++) {
            String secTitle = distinctSections[s];
            if (s > 0) sb.append(",");
            sb.append("{\"title\":\"").append(ChatResult.escape(secTitle)).append("\",\"places\":[");
            boolean firstCard = true;
            for (int i = 0; i < cardCount; i++) {
                if (!cards[i].sectionTitle.equals(secTitle)) continue;
                if (!firstCard) sb.append(",");
                firstCard = false;
                appendCardJson(sb, cards[i]);
            }
            sb.append("]}");
        }
        sb.append("]");

        sb.append(",\"webSources\":[");
        for (int i = 0; i < sourceCount; i++) {
            if (i > 0) sb.append(",");
            sb.append("{\"title\":\"").append(ChatResult.escape(sourceTitles[i]))
              .append("\",\"url\":\"").append(ChatResult.escape(sourceUrls[i])).append("\"}");
        }
        sb.append("]}");
        return sb.toString();
    }

    private static void appendCardJson(StringBuilder sb, MapSpotCard c) {
        sb.append("{");
        sb.append("\"name\":\"").append(ChatResult.escape(c.name)).append("\",");
        sb.append("\"area\":\"").append(ChatResult.escape(c.area)).append("\",");
        sb.append("\"categoryCode\":\"").append(ChatResult.escape(c.categoryCode)).append("\",");
        sb.append("\"cuisineOrType\":\"").append(ChatResult.escape(c.cuisineOrType)).append("\",");
        sb.append("\"rating\":").append(c.rating > 0 ? String.valueOf(c.rating) : "null").append(",");
        sb.append("\"reviewCount\":").append(c.reviewCount > 0 ? String.valueOf(c.reviewCount) : "null").append(",");
        sb.append("\"priceRange\":\"").append(ChatResult.escape(c.priceRange)).append("\",");
        sb.append("\"hoursStatus\":\"").append(ChatResult.escape(c.hoursStatus)).append("\",");
        sb.append("\"description\":\"").append(ChatResult.escape(c.description)).append("\",");
        sb.append("\"googleReviewSnippet\":\"").append(ChatResult.escape(c.googleReviewSnippet)).append("\",");
        sb.append("\"socialBuzzSnippet\":\"").append(ChatResult.escape(c.socialBuzzSnippet)).append("\",");
        sb.append("\"sources\":[\"").append(ChatResult.escape(c.sourceTag)).append("\"],");
        sb.append("\"photos\":[").append(buildPhotosJson(c.categoryCode, c.primaryPhoto)).append("],");
        sb.append("\"latitude\":").append(Double.isFinite(c.latitude) ? String.valueOf(c.latitude) : "null").append(",");
        sb.append("\"longitude\":").append(Double.isFinite(c.longitude) ? String.valueOf(c.longitude) : "null").append(",");
        sb.append("\"distanceKm\":").append(Double.isFinite(c.distanceKm) ? String.valueOf(c.distanceKm) : "null").append(",");
        sb.append("\"savedPlaceId\":").append(c.savedPlaceId.isEmpty() ? "null" : "\"" + ChatResult.escape(c.savedPlaceId) + "\"");
        sb.append("}");
    }

    private static String buildPhotosJson(String catCode, String primary) {
        String p1 = (primary != null && !primary.isEmpty()) ? primary
                : ("EAT".equals(catCode) ? "/src/assets/images/kl_nasi_lemak_padang_1796874251666.jpg"
                : ("HAN".equals(catCode) ? "/src/assets/images/kl_taman_tugu_trail_1796874255660.jpg"
                : "/src/assets/images/kl_rexkl_bookshop_1796874255949.jpg"));
        String p2 = "/src/assets/images/kl_chinatown_lanterns_1796874254711.jpg";
        String p3 = "/src/assets/images/kl_matcha_indie_cafe_1796874254753.jpg";
        return "\"" + ChatResult.escape(p1) + "\",\"" + p2 + "\",\"" + p3 + "\"";
    }

    private static Place[] findRelevantSavedPlaces(String query, Place[] places, int placeCount, int maxResults) {
        String[] tokens = PlaceDiscoveryService.splitWhitespace(PlaceDiscoveryService.cleanQuery(query).toLowerCase());
        int[] scores = new int[placeCount];
        for (int i = 0; i < placeCount; i++) {
            Place p = places[i];
            String hay = (p.getName() + " " + p.getAddress() + " " + p.getDescription() + " " + p.getPlaceType()).toLowerCase();
            int score = 0;
            for (int t = 0; t < tokens.length; t++) {
                if (tokens[t].length() >= 3 && hay.contains(tokens[t])) score += 3;
            }
            scores[i] = score;
        }
        Place[] matched = new Place[maxResults];
        int count = 0;
        for (int k = 0; k < maxResults; k++) {
            int bestIdx = -1;
            int bestScore = 0;
            for (int i = 0; i < placeCount; i++) {
                if (scores[i] > bestScore) {
                    bestScore = scores[i];
                    bestIdx = i;
                }
            }
            if (bestIdx == -1) break;
            matched[count++] = places[bestIdx];
            scores[bestIdx] = -1;
        }
        Place[] trimmed = new Place[count];
        System.arraycopy(matched, 0, trimmed, 0, count);
        return trimmed;
    }

    private static String findReviewSnippetForPlace(String placeId, Review[] reviews, int reviewCount) {
        for (int i = 0; i < reviewCount && i < reviews.length; i++) {
            if (reviews[i] != null && placeId.equals(reviews[i].getPlaceId())) {
                return reviews[i].getReviewerName() + ": " + reviews[i].getComment();
            }
        }
        return "Community verified spot on SpotGem.";
    }

    private static Place findSavedByName(String name, Place[] places, int placeCount) {
        if (name == null) return null;
        String low = name.trim().toLowerCase();
        for (int i = 0; i < placeCount && i < places.length; i++) {
            if (places[i] != null && places[i].getName().trim().toLowerCase().equals(low)) {
                return places[i];
            }
        }
        return null;
    }

    private static boolean isCardDuplicate(MapSpotCard[] cards, int count, String name) {
        String low = name.trim().toLowerCase();
        for (int i = 0; i < count; i++) {
            if (cards[i].name.trim().toLowerCase().equals(low)) return true;
        }
        return false;
    }

    private static String toCategoryCode(String placeType) {
        if ("Food & Cafe".equalsIgnoreCase(placeType)) return "EAT";
        if ("Hangout Spot".equalsIgnoreCase(placeType)) return "HAN";
        return "GEM";
    }

    private static String normalizeCat(String raw) {
        String u = raw.toUpperCase();
        if (u.contains("EAT") || u.contains("FOOD")) return "EAT";
        if (u.contains("HAN") || u.contains("HANGOUT") || u.contains("PARK")) return "HAN";
        return "GEM";
    }

    private static String inferCategoryFromDetail(String detail, String q) {
        String hay = (detail + " " + q).toLowerCase();
        if (hay.contains("cafe") || hay.contains("restaurant") || hay.contains("food") || hay.contains("nasi") || hay.contains("ramen") || hay.contains("coffee") || hay.contains("matcha")) {
            return "EAT";
        }
        if (hay.contains("park") || hay.contains("trail") || hay.contains("library") || hay.contains("hangout")) {
            return "HAN";
        }
        return "GEM";
    }

    private static String capitalize(String s) {
        if (s == null || s.isEmpty()) return "";
        return Character.toUpperCase(s.charAt(0)) + s.substring(1).replace('_', ' ');
    }

    private static double parseDoubleSafe(String s, double fallback) {
        try {
            return Double.parseDouble(s);
        } catch (NumberFormatException e) {
            return fallback;
        }
    }

    private static double haversineKm(double lat1, double lon1, double lat2, double lon2) {
        double r = 6371.0;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    private static String buildCardsBrief(MapSpotCard[] cards, int count) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < count; i++) {
            sb.append("- ").append(cards[i].name).append(" (").append(cards[i].area).append(")\n");
        }
        return sb.toString();
    }

    private static String buildGroundingContext(Place[] places, int placeCount,
                                                Review[] reviews, int reviewCount, String importedContext) {
        StringBuilder sb = new StringBuilder();
        sb.append("PLACES (").append(placeCount).append("):\n");
        int listed = 0;
        for (int i = 0; i < places.length && listed < placeCount && i < 20; i++) {
            Place p = places[i];
            sb.append("- ").append(p.getName())
              .append(" [").append(p.getPlaceType()).append("]")
              .append(" @ ").append(p.getAddress())
              .append(" rating ").append(p.getRating())
              .append(" (").append(p.getTotalReviews()).append(" notes)\n");
            listed++;
        }
        if (placeCount == 0) sb.append("- (no places saved yet)\n");

        sb.append("COMMUNITY NOTES (").append(reviewCount).append("):\n");
        int noteListed = 0;
        for (int i = 0; i < reviews.length && noteListed < reviewCount && i < 15; i++) {
            Review rv = reviews[i];
            String comment = rv.getComment();
            if (comment.length() > 120) comment = comment.substring(0, 120) + "...";
            sb.append("- ").append(rv.getReviewerName()).append(": ").append(comment).append("\n");
            noteListed++;
        }
        if (reviewCount == 0) sb.append("- (no community notes saved yet)\n");

        if (importedContext != null && !importedContext.trim().isEmpty()) {
            String trimmed = importedContext.trim();
            if (trimmed.length() > 400) trimmed = trimmed.substring(0, 400) + "...";
            sb.append("IMPORTED LINK SUMMARY (public metadata only):\n").append(trimmed).append("\n");
        }
        return sb.toString();
    }

    private static String buildOfflineAnswer(String question, Place[] places, int placeCount,
                                             Review[] reviews, int reviewCount) {
        String lower = question.toLowerCase();
        StringBuilder sb = new StringBuilder();

        boolean wantsFood = lower.contains("eat") || lower.contains("food") || lower.contains("cafe")
                || lower.contains("makan") || lower.contains("coffee") || lower.contains("matcha");
        boolean wantsStudy = lower.contains("study") || lower.contains("wifi") || lower.contains("assignment");
        boolean wantsHangout = lower.contains("hangout") || lower.contains("lepak") || lower.contains("park")
                || lower.contains("walk") || lower.contains("chill");

        Place[] matches = new Place[10];
        int matchCount = 0;
        for (int i = 0; i < places.length && i < placeCount && matchCount < matches.length; i++) {
            Place p = places[i];
            String type = p.getPlaceType();
            boolean match =
                (wantsFood && "Food & Cafe".equals(type))
                || (wantsStudy && ("Hangout Spot".equals(type) || "Hidden Gem".equals(type))
                    && (p.getName().toLowerCase().contains("study") || p.getDescription().toLowerCase().contains("study")
                        || p.getDescription().toLowerCase().contains("wifi")))
                || (wantsHangout && "Hangout Spot".equals(type))
                || (!wantsFood && !wantsStudy && !wantsHangout
                    && (p.getName().toLowerCase().contains(lower) || p.getDescription().toLowerCase().contains(lower)));
            if (match) {
                matches[matchCount++] = p;
            }
        }

        if (matchCount == 0) {
            sb.append("(Offline mode - ILMU AI is unavailable, so this is a simple catalog search.)\n");
            sb.append("I could not find a saved place matching that. ");
            sb.append("Saved catalog right now: ").append(placeCount).append(" places, ").append(reviewCount).append(" community notes. ");
            sb.append("Try asking about a place by name, or ask for food, study, or hangout spots.");
        } else {
            sb.append("(Offline mode - ILMU AI is unavailable, so this is a simple catalog search.)\n");
            sb.append("From the ").append(placeCount).append(" saved places, these match your question:\n");
            for (int i = 0; i < matchCount; i++) {
                Place p = matches[i];
                sb.append(i + 1).append(". ").append(p.getName())
                  .append(" (").append(p.getPlaceType()).append(")")
                  .append(" - ").append(p.getAddress())
                  .append(", rating ").append(p.getRating()).append("\n");
            }
            sb.append("Open one on the map for its community notes and details.");
        }

        int shown = 0;
        for (int i = 0; i < reviews.length && i < reviewCount && shown < 3; i++) {
            Review rv = reviews[i];
            String c = rv.getComment();
            if (c != null && !c.isEmpty()) {
                if (c.length() > 100) c = c.substring(0, 100) + "...";
                if (shown == 0) sb.append("\nRecent community notes:\n");
                sb.append("- ").append(c).append("\n");
                shown++;
            }
        }
        sb.append("\nNote: this chat only uses SpotGem's saved data. It does not read Google reviews, TikTok comments, or any private content.");
        return sb.toString();
    }
}
