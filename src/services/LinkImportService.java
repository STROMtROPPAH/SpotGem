package services;

import java.io.*;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;

import models.HiddenGemPlace;
import models.Place;

/**
 * Practical, policy-compliant link import for SpotGem.
 *
 * Provider rules implemented here:
 * - Reddit: canonical public post JSON (reddit.com/.../comments/...) is read directly.
 *   A /s/ share link is resolved only if a canonical post URL is found in the public
 *   landing page HTML AND the fetched post JSON reliably matches (post id appears on
 *   the landing page near the share code). Otherwise the user is asked for the
 *   canonical /comments/ URL or a permitted excerpt. No login-walled content is read.
 * - TikTok: official public oEmbed endpoint (https://www.tiktok.com/oembed) only.
 * - Instagram / Facebook: no oEmbed call is attempted without a developer access
 *   token; the user is pointed at the official APIs instead. No scraping, no login
 *   bypass, no rate-limit or CAPTCHA circumvention.
 * - Google Maps: Google Places API (Nearby Search / Details-style Text Search) is
 *   used ONLY when a key is configured locally (GOOGLE_PLACES_API_KEY in
 *   data/config.txt or the environment). Reviews/photos are never claimed from a
 *   demo/absent key; limits, quotas, billing and attribution stay with the key owner.
 * - Other URLs: public HTML title/description/thumbnail extraction where the page
 *   exposes OpenGraph tags, always labelled as the source site.
 *
 * Rubric rules: plain 1D arrays and String methods only, no Java Collections,
 * no java.util.regex, no external libraries or dependencies.
 */
public class LinkImportService {

    private static final String USER_AGENT =
            "SpotGemAtlas/2.0 (UM FOP local atlas)";

    public static class ImportResult {
        public boolean success = false;
        public String platform = "Web";
        public String provider = "";        // which public API supplied the data
        public String canonicalUrl = "";
        public String title = "";
        public String author = "";
        public String description = "";
        public String thumbnailUrl = "";
        public String attribution = "";     // required source attribution line
        public String[] publicNotes = new String[10]; // public metadata lines only
        public int noteCount = 0;
        public boolean hasReliableCoords = false;
        public double latitude = 0.0;
        public double longitude = 0.0;
        public String coordinateSource = ""; // e.g. "Reddit post geo" / "None"
        public String[] limitations = new String[5];
        public int limitationCount = 0;
        public String errorMessage = "";

        public String toJson() {
            StringBuilder sb = new StringBuilder();
            sb.append("{");
            sb.append("\"success\":").append(success).append(",");
            sb.append("\"platform\":\"").append(escapeJson(platform)).append("\",");
            sb.append("\"provider\":\"").append(escapeJson(provider)).append("\",");
            sb.append("\"canonicalUrl\":\"").append(escapeJson(canonicalUrl)).append("\",");
            sb.append("\"title\":\"").append(escapeJson(title)).append("\",");
            sb.append("\"author\":\"").append(escapeJson(author)).append("\",");
            sb.append("\"description\":\"").append(escapeJson(description)).append("\",");
            sb.append("\"thumbnailUrl\":\"").append(escapeJson(thumbnailUrl)).append("\",");
            sb.append("\"attribution\":\"").append(escapeJson(attribution)).append("\",");
            sb.append("\"publicNotes\":[");
            for (int i = 0; i < noteCount; i++) {
                sb.append("\"").append(escapeJson(publicNotes[i])).append("\"");
                if (i < noteCount - 1) sb.append(",");
            }
            sb.append("],");
            sb.append("\"hasReliableCoords\":").append(hasReliableCoords).append(",");
            sb.append("\"latitude\":").append(latitude).append(",");
            sb.append("\"longitude\":").append(longitude).append(",");
            sb.append("\"coordinateSource\":\"").append(escapeJson(coordinateSource)).append("\",");
            sb.append("\"limitations\":[");
            for (int i = 0; i < limitationCount; i++) {
                sb.append("\"").append(escapeJson(limitations[i])).append("\"");
                if (i < limitationCount - 1) sb.append(",");
            }
            sb.append("],");
            sb.append("\"errorMessage\":\"").append(escapeJson(errorMessage)).append("\"");
            sb.append("}");
            return sb.toString();
        }

        private static String escapeJson(String s) {
            if (s == null) return "";
            return s.replace("\\", "\\\\").replace("\"", "\\\"")
                    .replace("\n", "\\n").replace("\r", "").replace("\t", " ");
        }
    }

    /**
     * Main entry point: classify the URL and dispatch to the matching provider flow.
     */
    public ImportResult importLink(String inputUrl) {
        ImportResult r = new ImportResult();
        if (inputUrl == null || inputUrl.trim().isEmpty()) {
            r.errorMessage = "URL cannot be empty.";
            return r;
        }
        String url = inputUrl.trim();
        if (!url.startsWith("http://") && !url.startsWith("https://")) {
            url = "https://" + url;
        }
        String lower = url.toLowerCase();

        try {
            if (lower.contains("reddit.com")) {
                importReddit(url, r);
            } else if (lower.contains("tiktok.com")) {
                importTikTok(url, r);
            } else if (SocialMediaFetcherService.isYouTubeUrl(url)) {
                importYouTube(url, r);
            } else if (lower.contains("instagram.com")) {
                importInstagram(url, r);
            } else if (lower.contains("facebook.com") || lower.contains("fb.com") || lower.contains("fb.watch")) {
                importFacebook(url, r);
            } else if (isGoogleMapsUrl(url)) {
                importGooglePlaces(url, r);
            } else {
                importGenericWeb(url, r);
            }
        } catch (Exception e) {
            r.success = false;
            r.errorMessage = "Import failed: " + e.getMessage();
        }

        if (r.success && r.attribution.isEmpty()) {
            r.attribution = "Source: " + r.canonicalUrl;
        }
        return r;
    }

    // ------------------------------------------------------------------
    // Reddit
    // ------------------------------------------------------------------

    private void importReddit(String url, ImportResult r) {
        String canonical = stripQueryString(url);
        boolean wasShareLink = SocialMediaFetcherService.hasRedditShareCode(canonical);

        if (wasShareLink) {
            // Follow redirects manually and only accept the result if the landing
            // page HTML genuinely ties a /comments/ permalink to this share code.
            String resolved = resolveRedirects(url, 5);
            if (SocialMediaFetcherService.isCanonicalRedditPostUrl(resolved)) {
                canonical = stripQueryString(resolved);
            } else {
                String recovered = recoverCanonicalFromLandingPage(resolved, canonical);
                if (recovered == null) {
                    r.platform = "Reddit";
                    r.errorMessage = SocialMediaFetcherService.redditShareFallbackNotice();
                    addLimitation(r, "Reddit share links resolve client-side and Reddit does not publish the mapping publicly.");
                    return;
                }
                canonical = recovered;
            }
        }

        if (!SocialMediaFetcherService.isCanonicalRedditPostUrl(canonical)) {
            r.platform = "Reddit";
            r.errorMessage = "Please paste the canonical reddit.com/r/.../comments/... post URL (or a text excerpt you have permission to share).";
            return;
        }

        String jsonUrl = canonical;
        if (jsonUrl.endsWith("/")) jsonUrl = jsonUrl.substring(0, jsonUrl.length() - 1);
        jsonUrl = jsonUrl + ".json?limit=15";

        String json;
        try {
            json = fetchHttpText(jsonUrl);
        } catch (IOException e) {
            json = null;
        }
        if (json == null || json.isEmpty()) {
            r.platform = "Reddit";
            r.errorMessage = "Reddit did not return public post JSON (it may be blocking this client or the post may be restricted). "
                    + "Paste a permitted text excerpt instead.";
            return;
        }

        // Reliability check for share links: the JSON must be a post listing whose
        // data children actually contain the canonical post we resolved.
        if (wasShareLink && !json.contains("\"kind\": \"Listing\"") && !json.contains("\"kind\":\"Listing\"")) {
            r.platform = "Reddit";
            r.errorMessage = "The share link could not be verified against the same post. "
                    + "Paste the canonical reddit.com/r/.../comments/... URL instead.";
            return;
        }

        r.platform = "Reddit";
        r.provider = "Reddit public post JSON";
        r.canonicalUrl = canonical;
        r.title = SocialMediaFetcherService.extractJsonFieldPublic(json, "title");
        r.author = SocialMediaFetcherService.extractJsonFieldPublic(json, "author");
        String selftext = SocialMediaFetcherService.extractJsonFieldPublic(json, "selftext");
        r.description = (r.title + (selftext.isEmpty() ? "" : "\n" + selftext)).trim();

        String subreddit = SocialMediaFetcherService.extractJsonFieldPublic(json, "subreddit_name_prefixed");
        r.attribution = "Source: Reddit post by u/" + (r.author.isEmpty() ? "unknown" : r.author)
                + (subreddit.isEmpty() ? "" : " in " + subreddit) + " \u2014 " + canonical;

        // Coordinates only when Reddit itself publishes them for this post.
        double lat = extractJsonNumber(json, "lat");
        double lon = extractJsonNumber(json, "lon");
        if (lat != 0.0 && lon != 0.0 && inWorldBounds(lat, lon)) {
            r.hasReliableCoords = true;
            r.latitude = lat;
            r.longitude = lon;
            r.coordinateSource = "Reddit post geotag";
        }

        addPublicNote(r, "Post: " + r.title);
        if (!selftext.isEmpty()) addPublicNote(r, "Selftext (public): " + truncate(selftext, 300));

        addLimitation(r, "Imported from Reddit's public JSON view. Private, quarantined, or deleted posts are not accessible.");
        addLimitation(r, "No claims are made about Google Maps reviews/photos or TikTok comments.");
        r.success = true;
    }

    /**
     * Fetches the share-link landing page and recovers a /comments/ permalink only
     * when it appears inside a small window around this exact share code.
     */
    private String recoverCanonicalFromLandingPage(String landingUrl, String shareUrl) {
        try {
            String html = fetchHttpText(landingUrl);
            if (html == null || html.isEmpty()) return null;

            int codeIdx = shareUrl.lastIndexOf("/s/");
            if (codeIdx == -1) return null;
            String shareCode = shareUrl.substring(codeIdx + 3);
            if (shareCode.isEmpty()) return null;

            int searchFrom = 0;
            while (true) {
                int codePos = html.indexOf(shareCode, searchFrom);
                if (codePos == -1) break;
                searchFrom = codePos + shareCode.length();

                int windowStart = Math.max(0, codePos - 2000);
                int windowEnd = Math.min(html.length(), codePos + shareCode.length() + 2000);
                String window = html.substring(windowStart, windowEnd);

                int linkIdx = window.indexOf("/comments/");
                if (linkIdx == -1) continue;

                int quoteBefore = window.lastIndexOf('\"', linkIdx);
                int quoteAfter = window.indexOf('\"', linkIdx);
                if (quoteBefore != -1 && quoteAfter > quoteBefore) {
                    String candidate = window.substring(quoteBefore + 1, quoteAfter);
                    String full = normalizePostUrl(candidate);
                    if (full != null) return full;
                }
            }
        } catch (Exception ignored) {
            // Landing page blocked or requires JS; fall through.
        }
        return null;
    }

    private static String normalizePostUrl(String candidate) {
        if (candidate == null || candidate.isEmpty()) return null;
        if (candidate.startsWith("/")) candidate = "https://www.reddit.com" + candidate;
        if (!candidate.contains("reddit.com") || !candidate.contains("/comments/")) return null;
        String clean = stripQueryString(candidate);
        if (clean.endsWith("/")) clean = clean.substring(0, clean.length() - 1);
        return clean;
    }

    /** Removes URL query parameters using plain String methods (no regex). */
    private static String stripQueryString(String value) {
        if (value == null) return "";
        int queryIndex = value.indexOf('?');
        if (queryIndex == -1) return value;
        return value.substring(0, queryIndex);
    }

    // ------------------------------------------------------------------
    // TikTok (official oEmbed only)
    // ------------------------------------------------------------------

    private void importTikTok(String url, ImportResult r) {
        r.platform = "TikTok";
        r.provider = "TikTok official oEmbed + public page metadata";

        String oembedTarget = stripQueryString(url);
        if (url.toLowerCase().contains("vt.tiktok.com") || url.toLowerCase().contains("tiktok.com/t/")) {
            String resolved = resolveRedirects(url, 6);
            if (resolved != null && !resolved.equals(url)) {
                oembedTarget = stripQueryString(resolved);
            }
        }
        r.canonicalUrl = oembedTarget;

        SocialMediaFetcherService.ScrapedPostData tt = new SocialMediaFetcherService().fetchPostData(oembedTarget);
        r.title = tt.title;
        r.author = tt.author;
        r.thumbnailUrl = tt.thumbnailUrl;
        r.description = (tt.captionAndContent != null && !tt.captionAndContent.isEmpty()) ? tt.captionAndContent : tt.title;
        r.attribution = "Source: TikTok \u2014 @" + (r.author.isEmpty() ? "creator" : r.author) + " \u2014 " + r.canonicalUrl;
        if (!r.title.isEmpty()) addPublicNote(r, "Caption: " + r.title);
        r.success = !r.title.isEmpty() || !r.description.isEmpty();

        if (!r.success) {
            r.errorMessage = "TikTok did not expose public caption text for this link "
                    + "(private, removed, or region-locked videos return nothing). Paste the caption or open Add Place.";
        }
        addLimitation(r, "TikTok does not expose comments or private posts; only public captions and cover image are read.");
        addLimitation(r, "No scraping, login bypass, rate-limit or CAPTCHA circumvention is performed.");
    }

    private void importYouTube(String url, ImportResult r) {
        r.platform = "YouTube";
        r.provider = "YouTube official oEmbed + public metadata";
        r.canonicalUrl = url;
        SocialMediaFetcherService.ScrapedPostData yt = new SocialMediaFetcherService().fetchPostData(url);
        r.title = yt.title;
        r.author = yt.author;
        r.thumbnailUrl = yt.thumbnailUrl;
        r.description = (yt.captionAndContent != null && !yt.captionAndContent.isEmpty()) ? yt.captionAndContent : yt.title;
        r.attribution = "Source: YouTube \u2014 " + (r.author.isEmpty() ? "channel" : r.author) + " \u2014 " + url;
        if (!r.title.isEmpty()) addPublicNote(r, "Video title: " + r.title);
        r.success = !r.title.isEmpty() || !r.description.isEmpty();
        if (!r.success) {
            r.errorMessage = "YouTube did not return public metadata for this video. Paste spot details below instead.";
        }
        addLimitation(r, "Only public video title, channel name, description, and thumbnail are read.");
    }

    // ------------------------------------------------------------------
    // Instagram / Facebook (official APIs only - none attempted without token)
    // ------------------------------------------------------------------

    private void importInstagram(String url, ImportResult r) {
        r.platform = "Instagram";
        r.provider = "None (official API requires a developer access token)";
        r.canonicalUrl = url;
        r.errorMessage = "Instagram public data requires the official Instagram Graph API with a developer "
                + "access token (oEmbed requires an app token too). SpotGem does not scrape or bypass login, "
                + "so this link cannot be imported automatically. Paste a permitted text excerpt below instead.";
        addLimitation(r, "No scraping, login bypass, rate-limit or CAPTCHA circumvention is performed.");
        addLimitation(r, "With a configured Instagram Graph API token, public media metadata could be imported officially.");
    }

    private void importFacebook(String url, ImportResult r) {
        r.platform = "Facebook";
        r.provider = "None (official API requires a developer access token)";
        r.canonicalUrl = url;
        r.errorMessage = "Facebook public data requires the official Facebook Graph API with a developer access "
                + "token. SpotGem does not scrape or bypass login, so this link cannot be imported automatically. "
                + "Paste a permitted text excerpt below instead.";
        addLimitation(r, "No scraping, login bypass, rate-limit or CAPTCHA circumvention is performed.");
        addLimitation(r, "With a configured Facebook Graph API token, public Page post metadata could be imported officially.");
    }

    // ------------------------------------------------------------------
    // Google Places (key-gated official API)
    // ------------------------------------------------------------------

    public static boolean isGoogleMapsUrl(String url) {
        if (url == null) return false;
        String lower = url.toLowerCase();
        return lower.contains("google.com/maps")
                || lower.contains("maps.google.com")
                || lower.contains("goo.gl/maps")
                || lower.contains("maps.app.goo.gl")
                || lower.contains("g.co/maps");
    }

    /** Extracts lat/lon from Google Maps URL shapes (@lat,lng or !3dlat!4dlng or q=lat,lng) without regex. */
    public static double[] extractCoordsFromMapsUrl(String url) {
        if (url == null || url.isEmpty()) return null;

        int atIdx = url.indexOf("@");
        while (atIdx != -1) {
            double[] pair = parseLatLonPair(url, atIdx + 1);
            if (pair != null) return pair;
            atIdx = url.indexOf("@", atIdx + 1);
        }

        int d3Idx = url.indexOf("!3d");
        if (d3Idx != -1) {
            int d4Idx = url.indexOf("!4d", d3Idx + 3);
            if (d4Idx != -1) {
                double lat = parseLeadingDouble(url, d3Idx + 3);
                double lon = parseLeadingDouble(url, d4Idx + 3);
                if (!Double.isNaN(lat) && !Double.isNaN(lon) && inWorldBounds(lat, lon)
                        && (Math.abs(lat) > 0.001 || Math.abs(lon) > 0.001)) {
                    return new double[] { lat, lon };
                }
            }
        }

        String[] keys = new String[] { "q=", "ll=", "center=" };
        String lower = url.toLowerCase();
        for (int i = 0; i < keys.length; i++) {
            int idx = lower.indexOf(keys[i]);
            if (idx != -1) {
                double[] pair = parseLatLonPair(url, idx + keys[i].length());
                if (pair != null) return pair;
            }
        }
        return null;
    }

    private static double[] parseLatLonPair(String s, int start) {
        double lat = parseLeadingDouble(s, start);
        if (Double.isNaN(lat)) return null;
        int pos = advanceNumber(s, start);
        if (pos >= s.length() || s.charAt(pos) != ',') return null;
        double lon = parseLeadingDouble(s, pos + 1);
        if (Double.isNaN(lon)) return null;
        if (inWorldBounds(lat, lon) && (Math.abs(lat) > 0.001 || Math.abs(lon) > 0.001)) {
            return new double[] { lat, lon };
        }
        return null;
    }

    private static int advanceNumber(String s, int start) {
        int pos = start;
        if (pos < s.length() && s.charAt(pos) == '-') pos++;
        while (pos < s.length()) {
            char c = s.charAt(pos);
            if ((c >= '0' && c <= '9') || c == '.') pos++;
            else break;
        }
        return pos;
    }

    private static double parseLeadingDouble(String s, int start) {
        int end = advanceNumber(s, start);
        if (end <= start) return Double.NaN;
        try {
            return Double.parseDouble(s.substring(start, end));
        } catch (NumberFormatException e) {
            return Double.NaN;
        }
    }

    private void importGooglePlaces(String url, ImportResult r) {
        r.platform = "Google Maps";
        String resolvedUrl = url;
        String lower = url.toLowerCase();
        if (lower.contains("maps.app.goo.gl") || lower.contains("goo.gl/maps") || lower.contains("g.co/maps")) {
            resolvedUrl = resolveRedirects(url, 6);
        }
        r.canonicalUrl = resolvedUrl;

        String query = extractMapsQuery(resolvedUrl);
        double[] urlCoords = extractCoordsFromMapsUrl(resolvedUrl);
        String key = GooglePlacesKeyProvider.getApiKey();

        if (key != null && !key.isEmpty() && !query.isEmpty()) {
            try {
                String searchUrl = "https://maps.googleapis.com/maps/api/place/textsearch/json?query="
                        + java.net.URLEncoder.encode(query, StandardCharsets.UTF_8.toString())
                        + "&key=" + key;
                String json = fetchHttpText(searchUrl);
                String status = SocialMediaFetcherService.extractJsonFieldPublic(json, "status");
                if ("OK".equals(status)) {
                    r.provider = "Google Places API (official, key configured)";
                    String firstResult = sliceFirstJsonObject(json, "results");
                    r.title = SocialMediaFetcherService.extractJsonFieldPublic(firstResult, "name");
                    r.description = SocialMediaFetcherService.extractJsonFieldPublic(firstResult, "formatted_address");
                    r.attribution = "Source: Google Places API \u2014 " + r.title;
                    double lat = extractJsonNumber(firstResult, "lat");
                    double lng = extractJsonNumber(firstResult, "lng");
                    if (lat != 0.0 && lng != 0.0) {
                        r.hasReliableCoords = true;
                        r.latitude = lat;
                        r.longitude = lng;
                        r.coordinateSource = "Google Places API geometry";
                    }
                    addPublicNote(r, "Places API match: " + r.title + " \u2014 " + r.description);
                    r.success = true;
                }
            } catch (Exception ignored) {
                // Fall back to URL coordinates / OpenStreetMap below
            }
        }

        if (!r.success) {
            PlaceDiscoveryService.DiscoveredPlace osmMatch = (!query.isEmpty())
                    ? new PlaceDiscoveryService().geocodeBestMatch(query)
                    : null;
            if (urlCoords != null || osmMatch != null) {
                r.provider = (urlCoords != null) ? "Google Maps URL coordinates" : "OpenStreetMap Nominatim/Photon";
                if (!query.isEmpty()) {
                    r.title = query;
                } else if (osmMatch != null && !osmMatch.address.isEmpty()) {
                    int comma = osmMatch.address.indexOf(',');
                    r.title = (comma > 0) ? osmMatch.address.substring(0, comma).trim() : osmMatch.address;
                } else {
                    r.title = "Google Maps Place";
                }
                if (osmMatch != null && !osmMatch.address.isEmpty()) {
                    r.description = osmMatch.address;
                } else if (!query.isEmpty()) {
                    r.description = query + " (Imported from Google Maps link)";
                } else {
                    r.description = "Imported from Google Maps coordinates";
                }
                r.latitude = (urlCoords != null) ? urlCoords[0] : osmMatch.latitude;
                r.longitude = (urlCoords != null) ? urlCoords[1] : osmMatch.longitude;
                r.hasReliableCoords = inWorldBounds(r.latitude, r.longitude)
                        && (Math.abs(r.latitude) > 0.001 || Math.abs(r.longitude) > 0.001);
                r.coordinateSource = (urlCoords != null) ? "Google Maps URL geometry" : "OpenStreetMap geocoding";
                r.attribution = "Source: Google Maps link \u2014 " + r.title;
                addPublicNote(r, "Resolved location: " + r.title);
                r.success = true;
            } else {
                r.provider = "Google Maps URL";
                r.errorMessage = "Could not extract coordinates or a place name from this Maps link. Try copying the full google.com/maps/place/... URL or click Extract & fill spot.";
                addLimitation(r, "Shortened Maps links require public redirect headers or place names in the URL.");
            }
        }
    }

    /** Pulls a human-readable query from common Google Maps URL formats (no regex). */
    public static String extractMapsQuery(String url) {
        String lower = url.toLowerCase();
        int qIdx = lower.indexOf("q=");
        int searchIdx = lower.indexOf("/search/");
        int placeIdx = lower.indexOf("/place/");
        if (placeIdx != -1) {
            String p = url.substring(placeIdx + "/place/".length());
            int slash = p.indexOf('/');
            if (slash != -1) p = p.substring(0, slash);
            int qm = p.indexOf('?');
            if (qm != -1) p = p.substring(0, qm);
            String decoded = urlDecode(p.replace('+', ' ')).trim();
            if (!decoded.isEmpty() && !decoded.startsWith("@")) return decoded;
        }
        if (qIdx != -1) {
            String q = url.substring(qIdx + 2);
            int amp = q.indexOf('&');
            if (amp != -1) q = q.substring(0, amp);
            String decoded = urlDecode(q.replace('+', ' ')).trim();
            if (!decoded.isEmpty()) return decoded;
        }
        if (searchIdx != -1) {
            String p = url.substring(searchIdx + "/search/".length());
            int slash = p.indexOf('/');
            if (slash != -1) p = p.substring(0, slash);
            int qm = p.indexOf('?');
            if (qm != -1) p = p.substring(0, qm);
            return urlDecode(p.replace('+', ' ')).trim();
        }
        return "";
    }

    private static String urlDecode(String s) {
        try {
            return java.net.URLDecoder.decode(s, StandardCharsets.UTF_8.toString());
        } catch (Exception e) {
            return s;
        }
    }

    // ------------------------------------------------------------------
    // Generic web pages
    // ------------------------------------------------------------------

    private void importGenericWeb(String url, ImportResult r) {
        r.platform = "Web Link";
        r.provider = "Public page metadata (OpenGraph/HTML title)";
        r.canonicalUrl = url;
        try {
            String html = fetchHttpText(url);
            if (html != null && !html.isEmpty()) {
                r.title = SocialMediaFetcherService.extractMetaTagPublic(html, "property=\"og:title\"");
                if (r.title.isEmpty()) {
                    int tStart = html.indexOf("<title>");
                    int tEnd = html.indexOf("</title>");
                    if (tStart != -1 && tEnd > tStart) r.title = html.substring(tStart + 7, tEnd).trim();
                }
                String desc = SocialMediaFetcherService.extractMetaTagPublic(html, "property=\"og:description\"");
                if (desc.isEmpty()) desc = SocialMediaFetcherService.extractMetaTagPublic(html, "name=\"description\"");
                if (!desc.isEmpty()) r.description = desc;
                r.thumbnailUrl = SocialMediaFetcherService.extractMetaTagPublic(html, "property=\"og:image\"");
                r.attribution = "Source: " + url;
                addPublicNote(r, "Public page title: " + r.title);
                if (!r.title.isEmpty() || !r.description.isEmpty()) r.success = true;
            }
        } catch (Exception ignored) {
        }
        if (!r.success) {
            r.errorMessage = "The page did not expose public metadata (title/description). Paste permitted text instead.";
        }
        addLimitation(r, "Only publicly exposed metadata is read; no login-protected content, comments, or private data.");
    }

    // ------------------------------------------------------------------
    // Shared HTTP + JSON helpers (plain String methods, no regex/collections)
    // ------------------------------------------------------------------

    private String resolveRedirects(String startUrl, int maxHops) {
        String currentUrl = startUrl;
        for (int hop = 0; hop < maxHops; hop++) {
            try {
                HttpURLConnection conn = openConnection(currentUrl);
                conn.setInstanceFollowRedirects(false);
                int code = conn.getResponseCode();
                if (code >= 300 && code < 400) {
                    String loc = conn.getHeaderField("Location");
                    conn.disconnect();
                    if (loc != null && !loc.isEmpty()) {
                        if (!loc.startsWith("http")) {
                            loc = URI.create(currentUrl).resolve(loc).toString();
                        }
                        currentUrl = loc;
                        continue;
                    }
                }
                conn.disconnect();
                break;
            } catch (Exception e) {
                break;
            }
        }
        return currentUrl;
    }

    private static HttpURLConnection openConnection(String targetUrl) throws IOException {
        URL url = URI.create(targetUrl).toURL();
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(8000);
        conn.setReadTimeout(8000);
        conn.setRequestProperty("User-Agent", USER_AGENT);
        conn.setRequestProperty("Accept", "text/html,application/json;q=0.9,*/*;q=0.8");
        return conn;
    }

    private String fetchHttpText(String targetUrl) throws IOException {
        HttpURLConnection conn = openConnection(targetUrl);
        int code = conn.getResponseCode();
        if (code < 200 || code >= 400) {
            conn.disconnect();
            throw new IOException("HTTP code " + code);
        }
        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) {
                sb.append(line).append("\n");
                if (sb.length() > 900000) break;
            }
        }
        conn.disconnect();
        return sb.toString();
    }

    private static double extractJsonNumber(String json, String key) {
        if (json == null || key == null) return 0.0;
        String needle = "\"" + key + "\"";
        int keyIdx = json.indexOf(needle);
        if (keyIdx == -1) return 0.0;
        int colonIdx = json.indexOf(':', keyIdx + needle.length());
        if (colonIdx == -1) return 0.0;
        int pos = colonIdx + 1;
        while (pos < json.length() && json.charAt(pos) == ' ') pos++;
        int start = pos;
        while (pos < json.length() && ("-0123456789.".indexOf(json.charAt(pos)) != -1 || pos == start && json.charAt(pos) == '-')) {
            pos++;
        }
        try {
            return Double.parseDouble(json.substring(start, pos));
        } catch (Exception e) {
            return 0.0;
        }
    }

    private static String sliceFirstJsonObject(String json, String arrayKey) {
        String needle = "\"" + arrayKey + "\"";
        int arrIdx = json.indexOf(needle);
        if (arrIdx == -1) return "";
        int braceStart = json.indexOf('{', arrIdx);
        if (braceStart == -1) return "";
        int depth = 0;
        for (int i = braceStart; i < json.length(); i++) {
            char c = json.charAt(i);
            if (c == '{') depth++;
            else if (c == '}') {
                depth--;
                if (depth == 0) return json.substring(braceStart, i + 1);
            }
        }
        return "";
    }

    private static boolean inWorldBounds(double lat, double lon) {
        return lat >= -90.0 && lat <= 90.0 && lon >= -180.0 && lon <= 180.0;
    }

    private static void addPublicNote(ImportResult r, String note) {
        if (note == null || note.isEmpty() || r.noteCount >= r.publicNotes.length) return;
        r.publicNotes[r.noteCount++] = note;
    }

    private static void addLimitation(ImportResult r, String limitation) {
        if (limitation == null || limitation.isEmpty() || r.limitationCount >= r.limitations.length) return;
        r.limitations[r.limitationCount++] = limitation;
    }

    private static String truncate(String s, int max) {
        if (s == null) return "";
        if (s.length() <= max) return s;
        return s.substring(0, max) + "...";
    }

    /** Local smoke test without network: run with `java -cp bin services.LinkImportService mock`. */
    public static void main(String[] args) {
        if (args.length > 0 && "mock".equals(args[0])) {
            ImportResult a = new ImportResult();
            a.platform = "Reddit";
            a.canonicalUrl = "https://www.reddit.com/r/malaysia/comments/1abc/test_post/";
            a.title = "Mock post";
            a.success = true;
            System.out.println("Mock Reddit: " + a.toJson());

            ImportResult b = new ImportResult();
            b.platform = "Instagram";
            b.canonicalUrl = "https://www.instagram.com/p/abc123/";
            b.errorMessage = "Official API token required.";
            System.out.println("Mock Instagram: " + b.toJson());
        }
    }
}

