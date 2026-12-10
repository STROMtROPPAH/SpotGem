package services;

import java.io.*;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Limited public-page metadata reader for social links.
 * Public details may be unavailable; this is not a Google Maps review/photo or TikTok comment importer.
 * Plain Java only - Strictly adheres to NO Java Collections (java.util.*).
 */
public class SocialMediaFetcherService {

    private static final String USER_AGENT = "SpotGemAtlas/2.0 (UM FOP local atlas)";

    public static class ScrapedPostData {
        public String platform = "Web";
        public String resolvedUrl = "";
        public String title = "";
        public String author = "";
        public String captionAndContent = "";
        public String thumbnailUrl = "";
        public String[] comments = new String[20];
        public int commentCount = 0;
        public boolean success = false;
        public String errorMessage = "";

        public String toJson() {
            StringBuilder sb = new StringBuilder();
            sb.append("{");
            sb.append("\"success\":").append(success).append(",");
            sb.append("\"platform\":\"").append(escapeJson(platform)).append("\",");
            sb.append("\"resolvedUrl\":\"").append(escapeJson(resolvedUrl)).append("\",");
            sb.append("\"title\":\"").append(escapeJson(title)).append("\",");
            sb.append("\"author\":\"").append(escapeJson(author)).append("\",");
            sb.append("\"thumbnailUrl\":\"").append(escapeJson(thumbnailUrl)).append("\",");
            sb.append("\"captionAndContent\":\"").append(escapeJson(captionAndContent)).append("\",");
            sb.append("\"errorMessage\":\"").append(escapeJson(errorMessage)).append("\",");
            sb.append("\"comments\":[");
            for (int i = 0; i < commentCount; i++) {
                sb.append("\"").append(escapeJson(comments[i])).append("\"");
                if (i < commentCount - 1) sb.append(",");
            }
            sb.append("]");
            sb.append("}");
            return sb.toString();
        }

        private static String escapeJson(String s) {
            if (s == null) return "";
            return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "");
        }
    }

    /**
     * Resolves a public link and reads metadata that the platform makes available without login.
     */
    public ScrapedPostData fetchPostData(String inputUrl) {
        ScrapedPostData result = new ScrapedPostData();
        if (inputUrl == null || inputUrl.trim().isEmpty()) {
            result.errorMessage = "URL cannot be empty";
            return result;
        }

        inputUrl = inputUrl.trim();
        if (!inputUrl.startsWith("http://") && !inputUrl.startsWith("https://")) {
            inputUrl = "https://" + inputUrl;
        }

        String originalUrl = inputUrl;
        try {
            // Step 1: Follow HTTP redirects to get final destination URL
            String resolved = resolveRedirects(inputUrl, 6);
            result.resolvedUrl = resolved;

            if (resolved.contains("tiktok.com")) {
                result.platform = "TikTok";
                fetchTikTokRealData(resolved, result);
            } else if (isYouTubeUrl(resolved)) {
                result.platform = "YouTube";
                fetchYouTubeData(resolved, result);
            } else if (resolved.contains("reddit.com")) {
                result.platform = "Reddit";
                // Keep the original share URL: a redirect may erase its /s/<code>.
                String redditUrl = hasRedditShareCode(originalUrl) ? originalUrl : resolved;
                fetchRedditRealData(redditUrl, result);
            } else if (LinkImportService.isGoogleMapsUrl(resolved)) {
                result.platform = "Google Maps";
                String query = LinkImportService.extractMapsQuery(resolved);
                double[] coords = LinkImportService.extractCoordsFromMapsUrl(resolved);
                if (!query.isEmpty()) {
                    result.title = query;
                    result.captionAndContent = (coords != null)
                            ? query + " (Coordinates: " + coords[0] + ", " + coords[1] + ")"
                            : query;
                } else if (coords != null) {
                    result.title = "Pinned location (" + coords[0] + ", " + coords[1] + ")";
                    result.captionAndContent = result.title;
                } else {
                    fetchGenericWebData(resolved, result);
                }
            } else {
                result.platform = "Web Link";
                fetchGenericWebData(resolved, result);
            }

            boolean hasPublicDetails = !result.title.isEmpty() || !result.captionAndContent.isEmpty() || result.commentCount > 0;
            if (hasPublicDetails) {
                result.success = true;
            } else if (result.errorMessage.isEmpty()) {
                result.errorMessage = "No public post details were available. Paste review text you have permission to share.";
            }
        } catch (Exception e) {
            result.success = false;
            result.errorMessage = "Failed to fetch link: " + e.getMessage();
            System.err.println("[Scraper Warning] " + e.getMessage());
        }

        return result;
    }

    /**
     * Follows HTTP 301/302 redirects (e.g. vt.tiktok.com -> www.tiktok.com/@user/video/...)
     */
    private String resolveRedirects(String startUrl, int maxHops) {
        String currentUrl = startUrl;
        for (int hop = 0; hop < maxHops; hop++) {
            try {
                URL url = URI.create(currentUrl).toURL();
                HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(6000);
                conn.setReadTimeout(6000);
                conn.setRequestProperty("User-Agent", USER_AGENT);

                int code = conn.getResponseCode();
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    String loc = conn.getHeaderField("Location");
                    if (loc != null && !loc.isEmpty()) {
                        if (!loc.startsWith("http")) {
                            loc = URI.create(currentUrl).resolve(loc).toString();
                        }
                        currentUrl = loc;
                        continue;
                    }
                }
                break;
            } catch (Exception e) {
                break;
            }
        }
        return currentUrl;
    }

    public static boolean isYouTubeUrl(String url) {
        if (url == null) return false;
        String lower = url.toLowerCase();
        return lower.contains("youtube.com/") || lower.contains("youtu.be/");
    }

    private void fetchYouTubeData(String youtubeUrl, ScrapedPostData data) {
        try {
            String oembedUrl = "https://www.youtube.com/oembed?url="
                    + java.net.URLEncoder.encode(youtubeUrl, StandardCharsets.UTF_8.toString()) + "&format=json";
            String json = fetchHttpText(oembedUrl);
            if (json != null && !json.isEmpty()) {
                data.title = extractJsonField(json, "title");
                data.author = extractJsonField(json, "author_name");
                data.thumbnailUrl = extractJsonField(json, "thumbnail_url");
                if (data.title != null && !data.title.isEmpty()) {
                    data.captionAndContent = data.title;
                }
            }
        } catch (Exception ignored) {}
        try {
            String html = fetchHttpText(youtubeUrl);
            if (html != null && !html.isEmpty()) {
                String ogDesc = extractMetaTag(html, "property=\"og:description\"");
                if (ogDesc == null || ogDesc.isEmpty()) ogDesc = extractMetaTag(html, "name=\"description\"");
                if (ogDesc != null && !ogDesc.isEmpty() && ogDesc.length() > data.captionAndContent.length()) {
                    data.captionAndContent = (data.title != null && !data.title.isEmpty())
                            ? data.title + "\n" + ogDesc
                            : ogDesc;
                }
                if (data.thumbnailUrl == null || data.thumbnailUrl.isEmpty()) {
                    String img = extractMetaTag(html, "property=\"og:image\"");
                    if (img != null) data.thumbnailUrl = img;
                }
            }
        } catch (Exception ignored) {}
    }

    /**
     * Attempts to read public TikTok metadata using its oEmbed endpoint, __UNIVERSAL_DATA_FOR_REHYDRATION__, and page tags.
     */
    private void fetchTikTokRealData(String tiktokUrl, ScrapedPostData data) {
        String cleanUrl = tiktokUrl;
        int qIdx = cleanUrl.indexOf('?');
        if (qIdx != -1) cleanUrl = cleanUrl.substring(0, qIdx);

        // 1. Query TikTok oEmbed API: https://www.tiktok.com/oembed?url=...
        try {
            String oembedUrl = "https://www.tiktok.com/oembed?url=" + java.net.URLEncoder.encode(cleanUrl, StandardCharsets.UTF_8.toString());
            String json = fetchHttpText(oembedUrl);
            if (json != null && !json.isEmpty()) {
                data.title = extractJsonField(json, "title");
                data.author = extractJsonField(json, "author_name");
                data.thumbnailUrl = extractJsonField(json, "thumbnail_url");
                if (data.title != null && !data.title.isEmpty()) {
                    data.captionAndContent = data.title;
                }
            }
        } catch (Exception ignored) {}

        // 2. Fetch page HTML for __UNIVERSAL_DATA_FOR_REHYDRATION__ + OpenGraph meta tags
        try {
            String html = fetchHttpText(cleanUrl);
            if (html != null && !html.isEmpty()) {
                int detailIdx = html.indexOf("\"webapp.video-detail\"");
                int itemIdx = (detailIdx != -1) ? html.indexOf("\"itemStruct\"", detailIdx) : -1;
                if (itemIdx != -1) {
                    String slice = html.substring(itemIdx, Math.min(html.length(), itemIdx + 25000));
                    String desc = extractJsonField(slice, "desc");
                    if (desc != null && !desc.isEmpty()) {
                        if (data.title == null || data.title.isEmpty()) data.title = desc;
                        if (desc.length() >= data.captionAndContent.length()) data.captionAndContent = desc;
                    }
                    String uniqueId = extractJsonField(slice, "uniqueId");
                    if ((data.author == null || data.author.isEmpty()) && uniqueId != null && !uniqueId.isEmpty()) {
                        data.author = uniqueId;
                    }
                    String cover = extractJsonField(slice, "cover");
                    if ((data.thumbnailUrl == null || data.thumbnailUrl.isEmpty()) && cover != null && !cover.isEmpty()) {
                        data.thumbnailUrl = cover.replace("\\u002F", "/");
                    }
                }

                String ogTitle = extractMetaTag(html, "property=\"og:title\"");
                String ogDesc = extractMetaTag(html, "property=\"og:description\"");
                if (ogDesc == null || ogDesc.isEmpty()) {
                    ogDesc = extractMetaTag(html, "name=\"description\"");
                }
                if ((data.title == null || data.title.isEmpty()) && ogTitle != null && !ogTitle.isEmpty()) {
                    data.title = ogTitle;
                }
                if (ogDesc != null && !ogDesc.isEmpty()) {
                    if (data.captionAndContent.isEmpty() || ogDesc.length() > data.captionAndContent.length()) {
                        data.captionAndContent = ogDesc;
                    }
                }

                String ogImage = extractMetaTag(html, "property=\"og:image\"");
                if ((data.thumbnailUrl == null || data.thumbnailUrl.isEmpty()) && ogImage != null) {
                    data.thumbnailUrl = ogImage;
                }
            }
        } catch (Exception ignored) {}

        if (data.author == null || data.author.isEmpty()) {
            int atIdx = cleanUrl.indexOf("/@");
            if (atIdx != -1) {
                int slashAfter = cleanUrl.indexOf('/', atIdx + 2);
                data.author = (slashAfter != -1)
                        ? cleanUrl.substring(atIdx + 2, slashAfter)
                        : cleanUrl.substring(atIdx + 2);
            }
        }
    }

    /**
     * Attempts to read a public Reddit post and returned comments using its JSON view.
     */
    private void fetchRedditRealData(String redditUrl, ScrapedPostData data) {
        String cleanUrl = redditUrl.split("\\?")[0];

        // A share link (reddit.com/r/<sub>/s/<code>) redirects to the subreddit page,
        // never straight to the post. We must not treat that landing page as post
        // details or append ".json" to it. Try to recover the canonical post URL.
        if (!isCanonicalRedditPostUrl(cleanUrl)) {
            String canonical = findCanonicalPostUrl(cleanUrl);
            if (canonical == null || canonical.isEmpty()) {
                data.errorMessage = redditShareFallbackNotice();
                return;
            }
            cleanUrl = canonical;
        }

        if (!cleanUrl.endsWith(".json")) {
            if (cleanUrl.endsWith("/")) cleanUrl = cleanUrl.substring(0, cleanUrl.length() - 1);
            cleanUrl = cleanUrl + ".json";
        }

        boolean wasShareLink = hasRedditShareCode(redditUrl);

        try {
            String json = fetchHttpText(cleanUrl);
            if (json != null && !json.isEmpty()) {
                // Extract post title
                data.title = extractJsonField(json, "title");
                data.author = extractJsonField(json, "author");
                String selftext = extractJsonField(json, "selftext");
                data.captionAndContent = (data.title + "\n" + (selftext != null ? selftext : "")).trim();

                // Extract comments ("body": "...") using plain String indexOf/substring
                int searchFrom = 0;
                int found = 0;
                while (found < data.comments.length) {
                    int keyIdx = json.indexOf("\"body\"", searchFrom);
                    if (keyIdx == -1) break;
                    int colonIdx = json.indexOf(':', keyIdx + 6);
                    if (colonIdx == -1) break;
                    int openQuote = json.indexOf('\"', colonIdx + 1);
                    if (openQuote == -1) break;
                    String commentText = readJsonQuotedString(json, openQuote + 1);
                    if (commentText != null) {
                        String clean = commentText.replace("\\n", " ").replace("\\\"", "\"");
                        if (!clean.contains("I am a bot") && !clean.startsWith("Automoderator") && clean.length() > 5) {
                            data.comments[found++] = clean;
                        }
                    }
                    searchFrom = openQuote + 1;
                }
                data.commentCount = found;
            }
        } catch (Exception e) {
            System.err.println("Reddit parse error: " + e.getMessage());
            // Reddit often blocks or rate-limits the JSON endpoint. If we got here via
            // a share link, say so explicitly instead of the generic "no details" line.
            if (wasShareLink && data.errorMessage.isEmpty()) {
                data.errorMessage = redditShareFallbackNotice()
                        + " (Reddit also blocked or limited the public JSON view: " + e.getMessage() + ")";
            }
        }
    }

    /**
     * True when the URL points at an individual post, e.g.
     * reddit.com/r/<sub>/comments/<id>/<slug> (old.reddit.com also accepted).
     * A bare subreddit page (reddit.com/r/<sub>) or a share link (/s/<code>) is not a post.
     */
    public static boolean isCanonicalRedditPostUrl(String url) {
        if (url == null) return false;
        String lower = url.toLowerCase();
        int commentsIdx = lower.indexOf("/comments/");
        if (commentsIdx == -1) return false;
        // "/comments/" must be followed by a post id and at least a slash,
        // so an ordinary subreddit listing that merely mentions it never matches.
        String after = lower.substring(commentsIdx + "/comments/".length());
        if (after.isEmpty()) return false;
        int nextSlash = after.indexOf('/');
        return nextSlash != -1;
    }

    /** Recognizes a Reddit /s/<share-code> URL without relying on regex. */
    public static boolean hasRedditShareCode(String url) {
        if (url == null) return false;
        int shareIdx = url.toLowerCase().indexOf("/s/");
        return shareIdx != -1 && shareIdx + 3 < url.length();
    }

    /** Plain, actionable fallback used when Reddit does not expose a post permalink. */
    public static String redditShareFallbackNotice() {
        return "This is a Reddit share link and Reddit did not expose the canonical post publicly. "
                + "Open the share link in a browser, copy the full reddit.com/r/.../comments/... post URL "
                + "(or paste a text excerpt you have permission to share), and scan that instead.";
    }

    /** Public wrappers so other services reuse the same parsing logic (no regex/collections). */
    public static String extractJsonFieldPublic(String json, String key) {
        return extractJsonField(json, key);
    }

    public static String extractMetaTagPublic(String html, String attributeMatch) {
        return extractMetaTag(html, attributeMatch);
    }

    /**
     * Share links redirect to the subreddit landing page, so we fetch that public
     * page and look for the share code appearing next to a post permalink
     * (for example inside embedded page data). A permalink is accepted only when
     * the share code sits close to it, so a generic subreddit listing with many
     * unrelated posts can never be mistaken for the linked post.
     * Returns null when no canonical post link is exposed (never guesses one).
     */
    private String findCanonicalPostUrl(String subredditUrl) {
        try {
            String html = fetchHttpText(subredditUrl);
            if (html == null || html.isEmpty()) return null;

            int codeIdx = subredditUrl.lastIndexOf("/s/");
            if (codeIdx == -1) return null;
            String shareCode = subredditUrl.substring(codeIdx + 3);
            if (shareCode.isEmpty()) return null;

            int searchFrom = 0;
            while (true) {
                int codePos = html.indexOf(shareCode, searchFrom);
                if (codePos == -1) break;
                searchFrom = codePos + shareCode.length();

                // Check a window around the share code for a post permalink.
                int windowStart = codePos - 2000;
                if (windowStart < 0) windowStart = 0;
                int windowEnd = codePos + shareCode.length() + 2000;
                if (windowEnd > html.length()) windowEnd = html.length();
                String window = html.substring(windowStart, windowEnd);

                int linkIdx = window.indexOf("/comments/");
                if (linkIdx == -1) continue;

                int quoteBefore = window.lastIndexOf('\"', linkIdx);
                int quoteAfter = window.indexOf('\"', linkIdx);
                if (quoteBefore != -1 && quoteAfter > quoteBefore) {
                    String candidate = window.substring(quoteBefore + 1, quoteAfter);
                    String full = normalizeRedditPostUrl(candidate);
                    if (full != null) return full;
                }
            }
        } catch (Exception ignored) {
            // Reddit may block the landing page entirely; fall through to null.
        }
        return null;
    }

    /**
     * Turns a raw permalink found in HTML into an absolute canonical post URL.
     */
    private static String normalizeRedditPostUrl(String candidate) {
        if (candidate == null || candidate.isEmpty()) return null;
        if (candidate.startsWith("/")) {
            candidate = "https://www.reddit.com" + candidate;
        }
        if (!candidate.contains("/comments/")) return null;
        try {
            String host = URI.create(candidate).getHost();
            if (host == null) return null;
            host = host.toLowerCase();
            if (!host.equals("reddit.com") && !host.endsWith(".reddit.com")) return null;
        } catch (Exception e) {
            return null;
        }
        String cleanUrl = candidate.split("\\?")[0];
        if (cleanUrl.endsWith("/")) cleanUrl = cleanUrl.substring(0, cleanUrl.length() - 1);
        return cleanUrl;
    }

    /**
     * Fetches generic web article/blog data.
     */
    private void fetchGenericWebData(String webUrl, ScrapedPostData data) {
        try {
            String html = fetchHttpText(webUrl);
            if (html != null && !html.isEmpty()) {
                data.title = extractMetaTag(html, "property=\"og:title\"");
                if (data.title == null || data.title.isEmpty()) {
                    int tStart = html.indexOf("<title>");
                    int tEnd = html.indexOf("</title>");
                    if (tStart != -1 && tEnd != -1 && tEnd > tStart) {
                        data.title = html.substring(tStart + 7, tEnd).trim();
                    }
                }

                String desc = extractMetaTag(html, "property=\"og:description\"");
                if (desc == null || desc.isEmpty()) desc = extractMetaTag(html, "name=\"description\"");
                if (desc != null && !desc.isEmpty()) data.captionAndContent = desc;
                else if (data.title != null) data.captionAndContent = data.title;

                String img = extractMetaTag(html, "property=\"og:image\"");
                if (img != null) data.thumbnailUrl = img;
            }
        } catch (Exception ignored) {}
    }

    private String fetchHttpText(String targetUrl) throws IOException {
        URL url = URI.create(targetUrl).toURL();
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(8000);
        conn.setReadTimeout(8000);
        conn.setRequestProperty("User-Agent", USER_AGENT);
        conn.setRequestProperty("Accept", "*/*");

        int code = conn.getResponseCode();
        if (code < 200 || code >= 400) {
            throw new IOException("HTTP code " + code);
        }

        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) {
                sb.append(line).append("\n");
                if (sb.length() > 900000) break; // limit buffer
            }
        }
        return sb.toString();
    }

    private static String extractMetaTag(String html, String attributeMatch) {
        int idx = html.indexOf(attributeMatch);
        if (idx == -1) return null;
        int tagStart = html.lastIndexOf("<meta", idx);
        int tagEnd = html.indexOf(">", idx);
        if (tagStart == -1 || tagEnd == -1) return null;

        String metaTag = html.substring(tagStart, tagEnd + 1);
        int contentIdx = metaTag.indexOf("content=\"");
        if (contentIdx != -1) {
            int closeQuote = metaTag.indexOf("\"", contentIdx + 9);
            if (closeQuote != -1) {
                return metaTag.substring(contentIdx + 9, closeQuote);
            }
        }
        return null;
    }

    private static String extractJsonField(String json, String key) {
        if (json == null || key == null) return "";
        String needle = "\"" + key + "\"";
        int keyIdx = json.indexOf(needle);
        if (keyIdx == -1) return "";
        int colonIdx = json.indexOf(':', keyIdx + needle.length());
        if (colonIdx == -1) return "";
        int pos = colonIdx + 1;
        while (pos < json.length() && Character.isWhitespace(json.charAt(pos))) pos++;
        if (pos >= json.length() || json.charAt(pos) != '\"') return "";
        String val = readJsonQuotedString(json, pos + 1);
        return val != null ? val.replace("\\\"", "\"").replace("\\n", "\n").replace("\\/", "/") : "";
    }

    private static String readJsonQuotedString(String json, int startIdx) {
        StringBuilder sb = new StringBuilder();
        boolean escaped = false;
        for (int i = startIdx; i < json.length(); i++) {
            char c = json.charAt(i);
            if (escaped) {
                sb.append('\\').append(c);
                escaped = false;
            } else if (c == '\\') {
                escaped = true;
            } else if (c == '\"') {
                return sb.toString();
            } else {
                sb.append(c);
            }
        }
        return null;
    }
}

