package services;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Reads a short local forecast from Open-Meteo. The app still works when the
 * service or the internet is unavailable; in that case an unavailable result
 * is returned instead of stopping the trip planner.
 */
public class WeatherService {
    private static final String API_ROOT = "https://api.open-meteo.com/v1/forecast";

    public String getTripWeatherJson(double latitude, double longitude) {
        if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
            return unavailableJson("The destination coordinates are invalid.");
        }

        HttpURLConnection connection = null;
        try {
            String address = API_ROOT + "?latitude=" + latitude + "&longitude=" + longitude
                    + "&current=temperature_2m,apparent_temperature,precipitation,rain,showers,weather_code"
                    + "&hourly=precipitation_probability&forecast_days=1&timezone=Asia%2FKuala_Lumpur";
            URL url = URI.create(address).toURL();
            connection = (HttpURLConnection) url.openConnection();
            connection.setRequestMethod("GET");
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(7000);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("User-Agent", "SpotGem-FOP/1.0");

            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) {
                return unavailableJson("Weather service returned HTTP " + status + ".");
            }

            StringBuilder response = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(
                    new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    response.append(line);
                    if (response.length() > 200000) {
                        return unavailableJson("Weather response was too large to read.");
                    }
                }
            }

            String json = response.toString();
            String current = extractObject(json, "current");
            if (current.isEmpty()) {
                return unavailableJson("Weather service did not return current conditions.");
            }

            double temperature = extractNumber(current, "temperature_2m", Double.NaN);
            double feelsLike = extractNumber(current, "apparent_temperature", Double.NaN);
            double rainNow = extractNumber(current, "precipitation", 0.0);
            int weatherCode = (int) extractNumber(current, "weather_code", -1.0);
            String currentTime = extractString(current, "time");
            int rainChance = maxNextHoursRainChance(json, currentTime, 6);
            if (Double.isNaN(temperature) || Double.isNaN(feelsLike)) {
                return unavailableJson("Weather service returned incomplete conditions.");
            }

            String condition = weatherDescription(weatherCode);
            String advice = buildAdvice(rainChance, rainNow, feelsLike);
            return "{\"available\":true,\"temperatureC\":" + roundOne(temperature)
                    + ",\"feelsLikeC\":" + roundOne(feelsLike)
                    + ",\"rainNowMm\":" + roundOne(rainNow)
                    + ",\"rainChanceNext6Hours\":" + rainChance
                    + ",\"weatherCode\":" + weatherCode
                    + ",\"condition\":\"" + escapeJson(condition) + "\""
                    + ",\"advice\":\"" + escapeJson(advice) + "\""
                    + ",\"updatedAt\":\"" + escapeJson(currentTime) + "\""
                    + ",\"source\":\"Open-Meteo\"}";
        } catch (Exception e) {
            return unavailableJson("Could not load a forecast right now. Check your connection and try again.");
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static String buildAdvice(int rainChance, double rainNow, double feelsLike) {
        String advice = "";
        if (rainNow >= 0.2 || rainChance >= 40) {
            advice = "Rain is possible during the next few hours; bring an umbrella and check the route before leaving.";
        }
        if (feelsLike >= 33.0) {
            if (!advice.isEmpty()) advice += " ";
            advice += "It may feel very hot; carry water and consider reducing outdoor walking.";
        }
        if (advice.isEmpty()) {
            advice = "No strong rain or heat signal was found, but conditions can change. Check again before leaving.";
        }
        return advice;
    }

    private static int maxNextHoursRainChance(String json, String currentTime, int hoursToCheck) {
        String hourly = extractObject(json, "hourly");
        String[] times = readStringArray(extractArray(hourly, "time"), 48);
        int[] chances = readIntArray(extractArray(hourly, "precipitation_probability"), 48);
        if (times.length == 0 || chances.length == 0) return 0;

        String currentHour = currentTime.length() >= 13 ? currentTime.substring(0, 13) : "";
        int start = 0;
        for (int i = 0; i < times.length; i++) {
            if (times[i].length() >= 13 && times[i].substring(0, 13).equals(currentHour)) {
                start = i;
                break;
            }
        }

        int max = 0;
        int end = Math.min(chances.length, start + hoursToCheck + 1);
        for (int i = start; i < end; i++) {
            if (chances[i] > max) max = chances[i];
        }
        return max;
    }

    private static String extractObject(String json, String key) {
        int valueStart = findValueStart(json, key);
        if (valueStart < 0 || valueStart >= json.length() || json.charAt(valueStart) != '{') return "";
        int depth = 0;
        boolean inString = false;
        boolean escaped = false;
        for (int i = valueStart; i < json.length(); i++) {
            char c = json.charAt(i);
            if (inString) {
                if (escaped) escaped = false;
                else if (c == '\\') escaped = true;
                else if (c == '"') inString = false;
            } else if (c == '"') inString = true;
            else if (c == '{') depth++;
            else if (c == '}' && --depth == 0) return json.substring(valueStart, i + 1);
        }
        return "";
    }

    private static String extractArray(String json, String key) {
        int valueStart = findValueStart(json, key);
        if (valueStart < 0 || valueStart >= json.length() || json.charAt(valueStart) != '[') return "";
        boolean inString = false;
        boolean escaped = false;
        for (int i = valueStart + 1; i < json.length(); i++) {
            char c = json.charAt(i);
            if (inString) {
                if (escaped) escaped = false;
                else if (c == '\\') escaped = true;
                else if (c == '"') inString = false;
            } else if (c == '"') inString = true;
            else if (c == ']') return json.substring(valueStart + 1, i);
        }
        return "";
    }

    private static int findValueStart(String json, String key) {
        if (json == null || key == null) return -1;
        int keyIndex = json.indexOf("\"" + key + "\"");
        if (keyIndex < 0) return -1;
        int colon = json.indexOf(':', keyIndex + key.length() + 2);
        if (colon < 0) return -1;
        int start = colon + 1;
        while (start < json.length() && Character.isWhitespace(json.charAt(start))) start++;
        return start < json.length() ? start : -1;
    }

    private static String extractString(String json, String key) {
        int start = findValueStart(json, key);
        if (start < 0 || json.charAt(start) != '"') return "";
        StringBuilder value = new StringBuilder();
        boolean escaped = false;
        for (int i = start + 1; i < json.length(); i++) {
            char c = json.charAt(i);
            if (escaped) {
                if (c == 'n') value.append(' ');
                else if (c == 't') value.append(' ');
                else value.append(c);
                escaped = false;
            } else if (c == '\\') escaped = true;
            else if (c == '"') return value.toString();
            else value.append(c);
        }
        return "";
    }

    private static double extractNumber(String json, String key, double defaultValue) {
        int start = findValueStart(json, key);
        if (start < 0) return defaultValue;
        int end = start;
        while (end < json.length()) {
            char c = json.charAt(end);
            if ((c >= '0' && c <= '9') || c == '-' || c == '.') end++;
            else break;
        }
        if (end == start) return defaultValue;
        try { return Double.parseDouble(json.substring(start, end)); }
        catch (NumberFormatException e) { return defaultValue; }
    }

    private static String[] readStringArray(String text, int maximum) {
        String[] values = new String[maximum];
        int count = 0;
        int index = 0;
        while (index < text.length() && count < maximum) {
            while (index < text.length() && (Character.isWhitespace(text.charAt(index)) || text.charAt(index) == ',')) index++;
            if (index >= text.length() || text.charAt(index) != '"') break;
            index++;
            StringBuilder value = new StringBuilder();
            while (index < text.length() && text.charAt(index) != '"') value.append(text.charAt(index++));
            if (index < text.length()) index++;
            values[count++] = value.toString();
        }
        String[] result = new String[count];
        System.arraycopy(values, 0, result, 0, count);
        return result;
    }

    private static int[] readIntArray(String text, int maximum) {
        int[] values = new int[maximum];
        int count = 0;
        int index = 0;
        while (index < text.length() && count < maximum) {
            while (index < text.length() && (Character.isWhitespace(text.charAt(index)) || text.charAt(index) == ',')) index++;
            if (index >= text.length()) break;
            if (text.startsWith("null", index)) {
                values[count++] = 0;
                index += 4;
                continue;
            }
            int start = index;
            while (index < text.length() && text.charAt(index) >= '0' && text.charAt(index) <= '9') index++;
            if (index > start) {
                try { values[count++] = Integer.parseInt(text.substring(start, index)); }
                catch (NumberFormatException ignored) {}
            } else index++;
        }
        int[] result = new int[count];
        System.arraycopy(values, 0, result, 0, count);
        return result;
    }

    private static String weatherDescription(int code) {
        if (code == 0) return "Clear";
        if (code == 1) return "Mostly clear";
        if (code == 2) return "Partly cloudy";
        if (code == 3) return "Overcast";
        if (code == 45 || code == 48) return "Fog";
        if (code >= 51 && code <= 67) return "Drizzle or rain";
        if (code >= 71 && code <= 77) return "Snow";
        if (code >= 80 && code <= 82) return "Rain showers";
        if (code >= 95) return "Thunderstorm";
        return "Current conditions";
    }

    private static String unavailableJson(String message) {
        return "{\"available\":false,\"message\":\"" + escapeJson(message) + "\"}";
    }

    private static double roundOne(double value) { return Math.round(value * 10.0) / 10.0; }

    private static String escapeJson(String text) {
        if (text == null) return "";
        return text.replace("\\", "\\\\").replace("\"", "\\\"")
                .replace("\n", " ").replace("\r", " ");
    }
}

