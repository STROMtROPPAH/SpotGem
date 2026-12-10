package services;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

/**
 * Worldwide place discovery & geocoding using OpenStreetMap Nominatim, Photon, and Wikipedia.
 * Works globally (zero countrycode restriction) and supports optional viewport coordinate bias.
 *
 * Rubric rules: plain 1D arrays and String methods only; NO java.util Collections, NO regex.
 */
public class PlaceDiscoveryService {

    private static final String NOMINATIM_SEARCH = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&q=";
    private static final String NOMINATIM_REVERSE = "https://nominatim.openstreetmap.org/reverse?format=jsonv2";
    private static final String PHOTON_SEARCH = "https://photon.komoot.io/api/";
    private static final String WIKIPEDIA_SEARCH = "https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=3&srsearch=";
    private static final String USER_AGENT = "SpotGemAtlas/2.0 (UM FOP community local atlas)";
    private static final long MIN_REQUEST_INTERVAL_MS = 1050;
    private static long lastRequestTime = 0;

    public static class DiscoveredPlace {
        public String name = "";
        public String detail = "";
        public String address = "";
        public double latitude = 0.0;
        public double longitude = 0.0;
        public String osmType = "";
        public String sourceUrl = "";
    }

    public static class DiscoveryResult {
        public boolean success = false;
        public String query = "";
        public DiscoveredPlace[] places = new DiscoveredPlace[6];
        public int placeCount = 0;
        public String attribution = "\u00a9 OpenStreetMap & Photon contributors";
        public String errorMessage = "";

        public String toJson() {
            StringBuilder sb = new StringBuilder();
            sb.append("{\"success\":").append(success).append(",");
            sb.append("\"query\":\"").append(escape(query)).append("\",");
            sb.append("\"attribution\":\"").append(escape(attribution)).append("\",");
            sb.append("\"errorMessage\":\"").append(escape(errorMessage)).append("\",");
            sb.append("\"places\":[");
            for (int i = 0; i < placeCount; i++) {
                DiscoveredPlace p = places[i];
                sb.append("{\"name\":\"").append(escape(p.name)).append("\",");
                sb.append("\"detail\":\"").append(escape(p.detail)).append("\",");
                sb.append("\"address\":\"").append(escape(p.address)).append("\",");
                sb.append("\"latitude\":").append(p.latitude).append(",");
                sb.append("\"longitude\":").append(p.longitude).append(",");
                sb.append("\"osmType\":\"").append(escape(p.osmType)).append("\",");
                sb.append("\"sourceUrl\":\"").append(escape(p.sourceUrl)).append("\"}");
                if (i < placeCount - 1) sb.append(",");
            }
            sb.append("]}");
            return sb.toString();
        }

        private static String escape(String s) {
            if (s == null) return "";
            return s.replace("\\", "\\\\").replace("\"", "\\\"")
                    .replace("\n", "\\n").replace("\r", "");
        }
    }

    public static class WebSnippet {
        public String title = "";
        public String snippet = "";
        public String url = "";
    }

    public DiscoveryResult search(String query) {
        return search(query, 3.1390, 101.6869, false);
    }

    public DiscoveryResult search(String query, double originLat, double originLng, boolean hasCoords) {
        DiscoveryResult result = new DiscoveryResult();
        if (query == null || query.trim().isEmpty()) {
            result.errorMessage = "Type what you are looking for, e.g. 'ramen Tokyo' or 'matcha cafe London'.";
            return result;
        }
        result.query = cleanQuery(query);
        boolean biasActive = hasCoords && (isProximityQuery(query) || hasCoords);

        DiscoveredPlace[] buffer = new DiscoveredPlace[12];
        int bufferCount = 0;

        // 1. Photon worldwide search
        DiscoveredPlace[] photonHits = queryPhoton(result.query, originLat, originLng, biasActive);
        for (int i = 0; i < photonHits.length && bufferCount < buffer.length; i++) {
            if (photonHits[i] != null && !isDuplicate(buffer, bufferCount, photonHits[i])) {
                buffer[bufferCount++] = photonHits[i];
            }
        }

        // 2. Nominatim worldwide search (no country restriction)
        DiscoveredPlace[] nomHits = queryNominatim(result.query, originLat, originLng, biasActive && isProximityQuery(query));
        for (int i = 0; i < nomHits.length && bufferCount < buffer.length; i++) {
            if (nomHits[i] != null && !isDuplicate(buffer, bufferCount, nomHits[i])) {
                buffer[bufferCount++] = nomHits[i];
            }
        }

        // Prioritize specific POIs ahead of broad city/country boundary items using plain bubble sort
        for (int i = 0; i < bufferCount - 1; i++) {
            for (int j = 0; j < bufferCount - 1 - i; j++) {
                if (isBroadBoundary(buffer[j].detail) && !isBroadBoundary(buffer[j + 1].detail)) {
                    DiscoveredPlace tmp = buffer[j];
                    buffer[j] = buffer[j + 1];
                    buffer[j + 1] = tmp;
                }
            }
        }

        for (int i = 0; i < bufferCount && result.placeCount < result.places.length; i++) {
            result.places[result.placeCount++] = buffer[i];
        }

        result.success = result.placeCount > 0;
        if (!result.success) {
            result.errorMessage = "No global places matched '" + result.query + "' on OpenStreetMap. Try adding a city or district name.";
        }
        return result;
    }

    public DiscoveredPlace geocodeBestMatch(String query) {
        if (query == null || query.trim().isEmpty()) return null;
        String trimmed = query.trim();
        DiscoveredPlace[] hits = queryPhoton(trimmed, 0, 0, false);
        if (hits.length == 0 || hits[0] == null) {
            hits = queryNominatim(trimmed, 0, 0, false);
        }
        return (hits.length > 0 && hits[0] != null) ? hits[0] : null;
    }

    public String geocodeBestMatchJson(String query) {
        if (query == null || query.trim().isEmpty()) {
            return "{\"found\":false,\"message\":\"Provide a city, neighborhood, or place query.\"}";
        }
        DiscoveredPlace best = geocodeBestMatch(query);
        if (best == null) {
            return "{\"found\":false,\"message\":\"No global location found for \\\"" + DiscoveryResult.escape(query.trim()) + "\\\".\"}";
        }
        return "{\"found\":true,\"latitude\":" + best.latitude
                + ",\"longitude\":" + best.longitude
                + ",\"address\":\"" + DiscoveryResult.escape(best.address) + "\"}";
    }

    public String reverseGeocodeCityJson(double lat, double lon) {
        try {
            waitForThrottle();
            String url = NOMINATIM_REVERSE + "&lat=" + lat + "&lon=" + lon + "&zoom=10";
            String json = fetchGet(url, 5000);
            if (json.isEmpty()) {
                return "{\"city\":\"World Atlas\",\"countryCode\":\"WORLD\",\"label\":\"World Atlas\"}";
            }
            int addrIdx = json.indexOf("\"address\"");
            String addrBlock = addrIdx >= 0 ? json.substring(addrIdx) : json;
            String city = firstNonEmpty(
                    extractStringField(addrBlock, "city"),
                    extractStringField(addrBlock, "town"),
                    extractStringField(addrBlock, "suburb"),
                    extractStringField(addrBlock, "village"),
                    extractStringField(addrBlock, "state"),
                    extractStringField(addrBlock, "country")
            );
            if (city.isEmpty()) city = "World Atlas";
            String cc = extractStringField(addrBlock, "country_code").toUpperCase();
            if (cc.isEmpty()) cc = "WORLD";
            return "{\"city\":\"" + DiscoveryResult.escape(city)
                    + "\",\"countryCode\":\"" + DiscoveryResult.escape(cc)
                    + "\",\"label\":\"" + DiscoveryResult.escape(city + " (" + cc + ")") + "\"}";
        } catch (Exception e) {
            return "{\"city\":\"World Atlas\",\"countryCode\":\"GLOBAL\",\"label\":\"World Atlas\"}";
        }
    }

    public WebSnippet[] searchWikipediaSnippets(String query) {
        String cleaned = cleanQuery(query);
        if (cleaned.isEmpty()) return new WebSnippet[0];
        try {
            String url = WIKIPEDIA_SEARCH + URLEncoder.encode(cleaned, StandardCharsets.UTF_8.name());
            String json = fetchGet(url, 6000);
            if (json.isEmpty()) return new WebSnippet[0];
            int searchIdx = json.indexOf("\"search\"");
            if (searchIdx == -1) return new WebSnippet[0];

            WebSnippet[] out = new WebSnippet[3];
            int count = 0;
            int cursor = searchIdx;
            while (count < 3) {
                int[] bounds = findNextObjectBounds(json, cursor);
                if (bounds == null) break;
                String obj = json.substring(bounds[0] + 1, bounds[1]);
                cursor = bounds[1] + 1;

                String title = extractStringField(obj, "title");
                String rawSnippet = extractStringField(obj, "snippet");
                String pageId = extractNumberToken(obj, "pageid");
                if (!title.isEmpty()) {
                    WebSnippet ws = new WebSnippet();
                    ws.title = title;
                    ws.snippet = stripHtmlTags(rawSnippet);
                    ws.url = !pageId.isEmpty()
                            ? "https://en.wikipedia.org/?curid=" + pageId
                            : "https://en.wikipedia.org/wiki/" + title.replace(' ', '_');
                    out[count++] = ws;
                }
            }
            WebSnippet[] trimmed = new WebSnippet[count];
            System.arraycopy(out, 0, trimmed, 0, count);
            return trimmed;
        } catch (Exception e) {
            return new WebSnippet[0];
        }
    }

    private DiscoveredPlace[] queryPhoton(String cleanedQuery, double lat, double lng, boolean bias) {
        try {
            StringBuilder url = new StringBuilder(PHOTON_SEARCH);
            url.append("?q=").append(URLEncoder.encode(cleanedQuery, StandardCharsets.UTF_8.name()));
            url.append("&limit=8&lang=en");
            if (bias && Double.isFinite(lat) && Double.isFinite(lng)) {
                url.append("&lat=").append(Math.round(lat * 10000.0) / 10000.0);
                url.append("&lon=").append(Math.round(lng * 10000.0) / 10000.0);
            }
            String json = fetchGet(url.toString(), 7000);
            if (json.isEmpty()) return new DiscoveredPlace[0];
            return parsePhotonGeoJson(json);
        } catch (Exception e) {
            return new DiscoveredPlace[0];
        }
    }

    private DiscoveredPlace[] queryNominatim(String cleanedQuery, double lat, double lng, boolean useViewbox) {
        waitForThrottle();
        try {
            StringBuilder url = new StringBuilder(NOMINATIM_SEARCH);
            url.append(URLEncoder.encode(cleanedQuery, StandardCharsets.UTF_8.name()));
            if (useViewbox && Double.isFinite(lat) && Double.isFinite(lng)) {
                double d = 0.25;
                url.append("&viewbox=").append(lng - d).append(",").append(lat + d)
                   .append(",").append(lng + d).append(",").append(lat - d);
            }
            String json = fetchGet(url.toString(), 8000);
            if (json.isEmpty()) return new DiscoveredPlace[0];
            return parseNominatimJson(json);
        } catch (Exception e) {
            return new DiscoveredPlace[0];
        }
    }

    private DiscoveredPlace[] parsePhotonGeoJson(String json) {
        int featIdx = json.indexOf("\"features\"");
        if (featIdx == -1) return new DiscoveredPlace[0];
        int arrStart = json.indexOf('[', featIdx);
        if (arrStart == -1) return new DiscoveredPlace[0];

        DiscoveredPlace[] found = new DiscoveredPlace[8];
        int count = 0;
        int cursor = arrStart + 1;
        while (count < found.length) {
            int[] bounds = findNextObjectBounds(json, cursor);
            if (bounds == null) break;
            String feat = json.substring(bounds[0] + 1, bounds[1]);
            cursor = bounds[1] + 1;

            int coordsKey = feat.indexOf("\"coordinates\"");
            if (coordsKey == -1) continue;
            int bracketOpen = feat.indexOf('[', coordsKey);
            int bracketClose = feat.indexOf(']', bracketOpen + 1);
            if (bracketOpen == -1 || bracketClose == -1) continue;
            String coordsStr = feat.substring(bracketOpen + 1, bracketClose);
            int comma = coordsStr.indexOf(',');
            if (comma == -1) continue;

            double lon, lat;
            try {
                lon = Double.parseDouble(coordsStr.substring(0, comma).trim());
                lat = Double.parseDouble(coordsStr.substring(comma + 1).trim());
            } catch (NumberFormatException e) {
                continue;
            }

            String name = extractStringField(feat, "name");
            String street = extractStringField(feat, "street");
            String city = extractStringField(feat, "city");
            String state = extractStringField(feat, "state");
            String country = extractStringField(feat, "country");
            String osmVal = extractStringField(feat, "osm_value");
            String osmKey = extractStringField(feat, "osm_key");
            String osmTypeRaw = extractStringField(feat, "osm_type");
            String osmId = extractNumberToken(feat, "osm_id");

            if (name.isEmpty()) name = firstNonEmpty(street, city, "Discovered spot");
            String address = joinParts(street, city, state, country);
            if (address.isEmpty()) address = name;

            String osmType = "W".equalsIgnoreCase(osmTypeRaw) ? "way"
                    : ("R".equalsIgnoreCase(osmTypeRaw) ? "relation" : "node");

            DiscoveredPlace p = new DiscoveredPlace();
            p.name = name;
            p.detail = !osmVal.isEmpty() ? osmVal : (!osmKey.isEmpty() ? osmKey : "place");
            p.address = address;
            p.latitude = lat;
            p.longitude = lon;
            p.osmType = osmType + "/" + osmId;
            p.sourceUrl = !osmId.isEmpty()
                    ? "https://www.openstreetmap.org/" + osmType + "/" + osmId
                    : "https://www.openstreetmap.org/";
            found[count++] = p;
        }
        DiscoveredPlace[] res = new DiscoveredPlace[count];
        System.arraycopy(found, 0, res, 0, count);
        return res;
    }

    private DiscoveredPlace[] parseNominatimJson(String json) {
        DiscoveredPlace[] found = new DiscoveredPlace[8];
        int count = 0;
        int cursor = 0;
        while (count < found.length) {
            int[] bounds = findNextObjectBounds(json, cursor);
            if (bounds == null) break;
            String obj = json.substring(bounds[0] + 1, bounds[1]);
            cursor = bounds[1] + 1;

            String latStr = extractStringField(obj, "lat");
            String lonStr = extractStringField(obj, "lon");
            if (latStr.isEmpty() || lonStr.isEmpty()) continue;

            double lat, lon;
            try {
                lat = Double.parseDouble(latStr);
                lon = Double.parseDouble(lonStr);
            } catch (NumberFormatException e) {
                continue;
            }

            DiscoveredPlace p = new DiscoveredPlace();
            p.latitude = lat;
            p.longitude = lon;
            String name = extractStringField(obj, "name");
            String display = extractStringField(obj, "display_name");
            if (name.isEmpty()) {
                int comma = display.indexOf(',');
                name = comma > 0 ? display.substring(0, comma).trim() : display;
            }
            p.name = name;
            p.detail = extractStringField(obj, "type");
            p.address = display.isEmpty() ? name : display;
            String osmType = extractStringField(obj, "osm_type");
            String osmId = extractNumberToken(obj, "osm_id");
            if (osmId.isEmpty()) osmId = extractStringField(obj, "osm_id");
            p.osmType = osmType + "/" + osmId;
            p.sourceUrl = "https://www.openstreetmap.org/" + osmType + "/" + osmId;
            found[count++] = p;
        }
        DiscoveredPlace[] res = new DiscoveredPlace[count];
        System.arraycopy(found, 0, res, 0, count);
        return res;
    }

    private static boolean isDuplicate(DiscoveredPlace[] arr, int count, DiscoveredPlace candidate) {
        String cName = candidate.name.trim().toLowerCase();
        long cLat = Math.round(candidate.latitude * 1000.0);
        long cLon = Math.round(candidate.longitude * 1000.0);
        for (int i = 0; i < count; i++) {
            if (arr[i].name.trim().toLowerCase().equals(cName)
                    && Math.round(arr[i].latitude * 1000.0) == cLat
                    && Math.round(arr[i].longitude * 1000.0) == cLon) {
                return true;
            }
        }
        return false;
    }

    private static boolean isBroadBoundary(String detail) {
        if (detail == null) return false;
        String d = detail.toLowerCase();
        return d.equals("administrative") || d.equals("city") || d.equals("town") || d.equals("country") || d.equals("state");
    }

    public static boolean isProximityQuery(String raw) {
        if (raw == null) return false;
        String lower = raw.toLowerCase();
        return lower.contains("near me") || lower.contains("nearby") || lower.contains("around here")
                || lower.contains("close by") || lower.contains("closest");
    }

    public static String cleanQuery(String raw) {
        if (raw == null) return "";
        String[] fillerWords = {
            "best", "good", "great", "top", "nice", "trending", "viral", "popular", "famous",
            "near", "me", "nearby", "around", "here", "close", "by", "area",
            "the", "a", "an", "is", "are", "any", "some", "please", "can", "you", "im", "i'm",
            "where", "find", "looking", "for", "show", "want", "i", "to", "give", "tell",
            "recommend", "recommendations", "suggestion", "suggest", "what", "whats", "how", "my",
            "in", "at", "on", "of", "and", "or", "do", "does", "with", "from", "about",
            "google", "reviews", "review", "tiktok", "reddit", "maps", "search", "trends", "trend",
            "places", "place", "spots", "spot", "local", "favorites", "favourite"
        };

        StringBuilder cleanedChars = new StringBuilder();
        String lower = raw.trim().toLowerCase();
        for (int i = 0; i < lower.length(); i++) {
            char c = lower.charAt(i);
            if (c == '?' || c == '!' || c == '.' || c == ',' || c == ';' || c == ':' || c == '"' || c == '(' || c == ')') {
                cleanedChars.append(' ');
            } else {
                cleanedChars.append(c);
            }
        }

        String[] words = splitWhitespace(cleanedChars.toString());
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < words.length; i++) {
            String w = words[i];
            boolean skip = false;
            for (int j = 0; j < fillerWords.length; j++) {
                if (fillerWords[j].equals(w)) { skip = true; break; }
            }
            if (!skip && !w.isEmpty()) {
                if (out.length() > 0) out.append(' ');
                out.append(w);
            }
        }
        String res = out.toString().trim();
        return res.isEmpty() ? raw.trim() : res;
    }

    public static String[] splitWhitespace(String text) {
        String[] tmp = new String[64];
        int count = 0;
        int i = 0;
        while (i < text.length() && count < tmp.length) {
            while (i < text.length() && Character.isWhitespace(text.charAt(i))) i++;
            if (i >= text.length()) break;
            int start = i;
            while (i < text.length() && !Character.isWhitespace(text.charAt(i))) i++;
            tmp[count++] = text.substring(start, i);
        }
        String[] out = new String[count];
        System.arraycopy(tmp, 0, out, 0, count);
        return out;
    }

    private static synchronized void waitForThrottle() {
        long now = System.currentTimeMillis();
        long since = now - lastRequestTime;
        if (since < MIN_REQUEST_INTERVAL_MS) {
            try {
                Thread.sleep(MIN_REQUEST_INTERVAL_MS - since);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }
        lastRequestTime = System.currentTimeMillis();
    }

    private static String fetchGet(String urlStr, int timeoutMs) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) URI.create(urlStr).toURL().openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(timeoutMs);
        conn.setReadTimeout(timeoutMs);
        conn.setRequestProperty("User-Agent", USER_AGENT);
        conn.setRequestProperty("Accept", "application/json");
        conn.setRequestProperty("Accept-Language", "en");
        try {
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) return "";
            StringBuilder sb = new StringBuilder();
            try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) {
                    sb.append(line);
                    if (sb.length() > 400000) break;
                }
            }
            return sb.toString();
        } finally {
            conn.disconnect();
        }
    }

    private static int[] findNextObjectBounds(String json, int from) {
        int objStart = -1;
        int depth = 0;
        boolean inStr = false;
        boolean esc = false;
        for (int i = from; i < json.length(); i++) {
            char c = json.charAt(i);
            if (inStr) {
                if (esc) esc = false;
                else if (c == '\\') esc = true;
                else if (c == '"') inStr = false;
            } else {
                if (c == '"') inStr = true;
                else if (c == '{') {
                    if (depth == 0) objStart = i;
                    depth++;
                } else if (c == '}') {
                    depth--;
                    if (depth == 0 && objStart != -1) {
                        return new int[] { objStart, i };
                    }
                }
            }
        }
        return null;
    }

    private static String extractStringField(String json, String key) {
        String needle = "\"" + key + "\":";
        int keyIdx = json.indexOf(needle);
        if (keyIdx == -1) return "";
        int pos = keyIdx + needle.length();
        while (pos < json.length() && Character.isWhitespace(json.charAt(pos))) pos++;
        if (pos >= json.length() || json.charAt(pos) != '"') return "";
        StringBuilder sb = new StringBuilder();
        boolean escaped = false;
        for (int i = pos + 1; i < json.length(); i++) {
            char c = json.charAt(i);
            if (escaped) { sb.append(c); escaped = false; }
            else if (c == '\\') escaped = true;
            else if (c == '"') return sb.toString();
            else sb.append(c);
        }
        return sb.toString();
    }

    private static String extractNumberToken(String json, String key) {
        String needle = "\"" + key + "\":";
        int keyIdx = json.indexOf(needle);
        if (keyIdx == -1) return "";
        int pos = keyIdx + needle.length();
        while (pos < json.length() && Character.isWhitespace(json.charAt(pos))) pos++;
        int start = pos;
        while (pos < json.length() && Character.isDigit(json.charAt(pos))) pos++;
        return pos > start ? json.substring(start, pos) : "";
    }

    private static String stripHtmlTags(String html) {
        if (html == null) return "";
        StringBuilder sb = new StringBuilder();
        boolean inside = false;
        for (int i = 0; i < html.length(); i++) {
            char c = html.charAt(i);
            if (c == '<') inside = true;
            else if (c == '>') inside = false;
            else if (!inside) sb.append(c);
        }
        return sb.toString().replace("&quot;", "\"").replace("&amp;", "&").trim();
    }

    private static String firstNonEmpty(String... vals) {
        for (int i = 0; i < vals.length; i++) {
            if (vals[i] != null && !vals[i].trim().isEmpty()) return vals[i].trim();
        }
        return "";
    }

    private static String joinParts(String... parts) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < parts.length; i++) {
            if (parts[i] != null && !parts[i].trim().isEmpty()) {
                if (sb.length() > 0) sb.append(", ");
                sb.append(parts[i].trim());
            }
        }
        return sb.toString();
    }
}
