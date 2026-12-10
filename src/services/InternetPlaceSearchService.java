package services;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

/**
 * Finds named OpenStreetMap places when the SpotGem catalog does not cover a
 * specific part of a user's question. Uses plain JDK networking and Strings.
 */
public final class InternetPlaceSearchService {
    private static final String PHOTON_ENDPOINT = "https://photon.komoot.io/api/?q=";
    private static final int MAX_RESULTS = 5;
    private static final int MAX_RESPONSE_CHARS = 100000;
    private static final long CACHE_MILLIS = 5 * 60 * 1000L;
    private static final long MIN_REQUEST_INTERVAL_MILLIS = 1000L;

    private static String cachedQuery = "";
    private static String cachedResults = "";
    private static long cachedAt;
    private static long lastRequestAt;

    private InternetPlaceSearchService() { }

    /**
     * @return null if the provider could not be reached, an empty String if it
     * returned no named places, or attributed map listings otherwise.
     */
    public static synchronized String search(String question) {
        if (question == null || question.trim().isEmpty()) return "";

        String query = question.trim();
        if (query.length() > 160) query = query.substring(0, 160);
        String cacheKey = query.toLowerCase();
        long now = System.currentTimeMillis();
        if (cacheKey.equals(cachedQuery) && now - cachedAt < CACHE_MILLIS) {
            return cachedResults;
        }
        if (now - lastRequestAt < MIN_REQUEST_INTERVAL_MILLIS) return null;

        HttpURLConnection connection = null;
        try {
            String encodedQuery = URLEncoder.encode(query, StandardCharsets.UTF_8.name());
            URL url = URI.create(PHOTON_ENDPOINT + encodedQuery + "&limit=" + MAX_RESULTS).toURL();
            connection = (HttpURLConnection) url.openConnection();
            connection.setRequestMethod("GET");
            connection.setRequestProperty("Accept", "application/geo+json, application/json");
            connection.setRequestProperty("User-Agent", "SpotGem/1.0 (user-triggered place search)");
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(7000);
            lastRequestAt = now;

            if (connection.getResponseCode() != 200) return null;
            String response = readResponse(connection.getInputStream());
            String results = formatResults(response);
            cachedQuery = cacheKey;
            cachedResults = results;
            cachedAt = System.currentTimeMillis();
            return results;
        } catch (Exception e) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static String readResponse(InputStream stream) throws IOException {
        StringBuilder result = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null && result.length() < MAX_RESPONSE_CHARS) {
                result.append(line);
            }
        }
        if (result.length() >= MAX_RESPONSE_CHARS) return "";
        return result.toString();
    }

    static String formatResults(String json) {
        if (json == null || json.isEmpty()) return "";
        int featuresAt = json.indexOf("\"features\"");
        int cursor = featuresAt < 0 ? -1 : json.indexOf('[', featuresAt);
        if (cursor < 0) return "";
        cursor++;

        StringBuilder listings = new StringBuilder();
        int resultCount = 0;
        while (cursor < json.length() && resultCount < MAX_RESULTS) {
            int objectStart = json.indexOf('{', cursor);
            if (objectStart < 0) break;
            int objectEnd = findObjectEnd(json, objectStart);
            if (objectEnd < 0) break;
            String feature = json.substring(objectStart, objectEnd + 1);
            cursor = objectEnd + 1;

            String name = safeText(jsonValue(feature, "name"), 100);
            if (name.isEmpty()) continue;
            String placeType = safeText(jsonValue(feature, "osm_value"), 40);
            String address = buildAddress(feature);
            String sourceUrl = buildSourceUrl(feature, name, address);

            if (resultCount == 0) {
                listings.append("Online map listings (OpenStreetMap via Photon; these are not reviews or ratings):\n");
            }
            listings.append("• ").append(name);
            if (!placeType.isEmpty()) listings.append(" — ").append(placeType);
            if (!address.isEmpty()) listings.append(" — ").append(address);
            listings.append("\n  Map source: ").append(sourceUrl).append('\n');
            resultCount++;
        }
        return listings.toString().trim();
    }

    private static String buildAddress(String feature) {
        String[] fields = new String[] {
            safeText(jsonValue(feature, "street"), 70),
            safeText(jsonValue(feature, "locality"), 70),
            safeText(jsonValue(feature, "district"), 70),
            safeText(jsonValue(feature, "city"), 70),
            safeText(jsonValue(feature, "state"), 70),
            safeText(jsonValue(feature, "country"), 70)
        };
        StringBuilder address = new StringBuilder();
        for (int i = 0; i < fields.length; i++) {
            if (!fields[i].isEmpty() && !address.toString().contains(fields[i])) {
                if (address.length() > 0) address.append(", ");
                address.append(fields[i]);
            }
        }
        return address.toString();
    }

    private static String buildSourceUrl(String feature, String name, String address) {
        String osmType = jsonValue(feature, "osm_type");
        String osmId = jsonValue(feature, "osm_id");
        if (!osmId.isEmpty() && isDigits(osmId)) {
            if ("N".equals(osmType)) return "https://www.openstreetmap.org/node/" + osmId;
            if ("W".equals(osmType)) return "https://www.openstreetmap.org/way/" + osmId;
            if ("R".equals(osmType)) return "https://www.openstreetmap.org/relation/" + osmId;
        }
        try {
            return "https://www.openstreetmap.org/search?query="
                    + URLEncoder.encode(name + " " + address, StandardCharsets.UTF_8.name());
        } catch (Exception e) {
            return "https://www.openstreetmap.org/";
        }
    }

    private static int findObjectEnd(String json, int start) {
        int depth = 0;
        boolean inString = false;
        boolean escaped = false;
        for (int i = start; i < json.length(); i++) {
            char c = json.charAt(i);
            if (inString) {
                if (escaped) escaped = false;
                else if (c == '\\') escaped = true;
                else if (c == '"') inString = false;
            } else if (c == '"') {
                inString = true;
            } else if (c == '{') {
                depth++;
            } else if (c == '}') {
                depth--;
                if (depth == 0) return i;
            }
        }
        return -1;
    }

    private static String jsonValue(String json, String key) {
        String quotedKey = "\"" + key + "\"";
        int keyAt = json.indexOf(quotedKey);
        if (keyAt < 0) return "";
        int colon = json.indexOf(':', keyAt + quotedKey.length());
        if (colon < 0) return "";
        int start = colon + 1;
        while (start < json.length() && Character.isWhitespace(json.charAt(start))) start++;
        if (start >= json.length()) return "";

        if (json.charAt(start) == '"') {
            StringBuilder value = new StringBuilder();
            boolean escaped = false;
            for (int i = start + 1; i < json.length(); i++) {
                char c = json.charAt(i);
                if (escaped) {
                    if (c == 'n') value.append(' ');
                    else if (c == 'r' || c == 't') value.append(' ');
                    else if (c == 'u' && i + 4 < json.length()) {
                        try {
                            value.append((char) Integer.parseInt(json.substring(i + 1, i + 5), 16));
                            i += 4;
                        } catch (NumberFormatException e) {
                            value.append(' ');
                        }
                    } else value.append(c);
                    escaped = false;
                } else if (c == '\\') {
                    escaped = true;
                } else if (c == '"') {
                    return value.toString();
                } else {
                    value.append(c);
                }
            }
            return "";
        }

        int end = start;
        while (end < json.length() && json.charAt(end) != ',' && json.charAt(end) != '}'
                && json.charAt(end) != ']' && !Character.isWhitespace(json.charAt(end))) end++;
        return json.substring(start, end);
    }

    private static String safeText(String value, int maxLength) {
        if (value == null) return "";
        StringBuilder clean = new StringBuilder();
        for (int i = 0; i < value.length() && clean.length() < maxLength; i++) {
            char c = value.charAt(i);
            if (Character.isISOControl(c)) clean.append(' ');
            else clean.append(c);
        }
        return clean.toString().trim();
    }

    private static boolean isDigits(String value) {
        if (value.isEmpty()) return false;
        for (int i = 0; i < value.length(); i++) {
            if (!Character.isDigit(value.charAt(i))) return false;
        }
        return true;
    }
}

