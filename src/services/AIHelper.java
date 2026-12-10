package services;

import exceptions.AIServiceException;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/**
 * Universiti Malaya - FOP Hackathon
 * Mandatory AI Integration Helper Class for SpotGem.
 *
 * Rules strictly followed:
 * 1. Single helper class routing AI requests through: String ask(String prompt)
 * 2. Uses java.net.HttpURLConnection to make requests (no external SDKs/JARs)
 * 3. Builds and parses JSON using standard String methods - NO external JSON libraries
 * 4. Reads private keys from environment variables, .env, or data/config.txt (never hardcoded)
 * 5. Throws AIServiceException if key is missing or internet fails
 * 6. Logs all AI replies to data/ai_log.txt
 */
public class AIHelper {

    private static final String MODEL_NAME = "ilmu-mini-v3.3";
    private static final String API_ENDPOINT = "https://api.ilmu.ai/v1/chat/completions";
    private static final String GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";
    private static final String CONFIG_FILE_PATH = "data" + File.separator + "config.txt";
    private static final String LOG_FILE_PATH = "data" + File.separator + "ai_log.txt";

    public static class GeminiSearchResult {
        public String text = "";
        public String[] sourceTitles = new String[6];
        public String[] sourceUrls = new String[6];
        public int sourceCount = 0;
    }

    /**
     * Reads the ILMU API key from environment or config.txt / .env.
     */
    public static String getApiKey() {
        return readConfigKey("ILMU_API_KEY");
    }

    /**
     * Reads the optional Gemini API key for Google Search grounding in Ask Maps.
     */
    public static String getGeminiApiKey() {
        return readConfigKey("GEMINI_API_KEY");
    }

    public static String readConfigKey(String varName) {
        try {
            String envVal = System.getenv(varName);
            if (isValidKey(envVal)) {
                return stripQuotes(envVal.trim());
            }
        } catch (Exception ignored) {
        }

        File[] candidateFiles = new File[] {
            new File(CONFIG_FILE_PATH),
            new File(".env"),
            new File("config.txt"),
            new File(".." + File.separator + "config.txt")
        };

        String needle = varName + "=";
        for (int i = 0; i < candidateFiles.length; i++) {
            File f = candidateFiles[i];
            if (f.exists() && f.isFile()) {
                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        line = line.trim();
                        if (line.isEmpty() || line.startsWith("#")) {
                            continue;
                        }
                        if (line.startsWith(needle)) {
                            String key = stripQuotes(line.substring(needle.length()).trim());
                            if (isValidKey(key)) {
                                return key;
                            }
                        }
                    }
                } catch (IOException ignored) {
                }
            }
        }
        return null;
    }

    private static boolean isValidKey(String key) {
        return key != null && !key.trim().isEmpty() && !key.trim().startsWith("YOUR_");
    }

    private static String stripQuotes(String s) {
        if (s.length() >= 2 && ((s.startsWith("\"") && s.endsWith("\"")) || (s.startsWith("'") && s.endsWith("'")))) {
            return s.substring(1, s.length() - 1).trim();
        }
        return s;
    }

    /**
     * Main AI method mandated by the hackathon requirements:
     * Route every AI request through AIHelper and its String ask(String prompt) method.
     */
    public static String ask(String prompt) throws AIServiceException {
        return ask(prompt, 512);
    }

    /**
     * Extended overload for richer Ask Maps responses while keeping AIHelper.ask(prompt) as the primary entry point.
     */
    public static String ask(String prompt, int maxTokens) throws AIServiceException {
        if (prompt == null || prompt.trim().isEmpty()) {
            throw new AIServiceException("Prompt cannot be empty.");
        }

        String apiKey = getApiKey();
        if (apiKey == null || apiKey.isEmpty()) {
            String message = "API Key not found in config.txt. Please check data/config.txt.";
            logAiReply(prompt, "[AI ERROR] " + message);
            throw new AIServiceException(message);
        }

        HttpURLConnection conn = null;
        try {
            URL url = URI.create(API_ENDPOINT).toURL();

            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            conn.setRequestProperty("Authorization", "Bearer " + apiKey);
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(60000);
            conn.setDoOutput(true);

            String escapedPrompt = escapeJson(prompt);
            String jsonRequestBody = "{\"model\":\"" + MODEL_NAME
                    + "\",\"messages\":[{\"role\":\"user\",\"content\":\"" + escapedPrompt
                    + "\"}],\"temperature\":0.2,\"max_tokens\":" + maxTokens + "}";

            try (OutputStream os = conn.getOutputStream()) {
                byte[] input = jsonRequestBody.getBytes(StandardCharsets.UTF_8);
                os.write(input, 0, input.length);
            }

            int statusCode = conn.getResponseCode();
            if (statusCode != 200) {
                String errorDetails = readStream(conn.getErrorStream());
                String message = "ILMU API returned HTTP " + statusCode + ": " + errorDetails;
                logAiReply(prompt, "[AI ERROR] " + message);
                throw new AIServiceException(message);
            }

            String responseJson = readStream(conn.getInputStream());
            String aiAnswer = parseTextFromJson(responseJson);
            if (aiAnswer.isEmpty()) {
                String message = "ILMU API response did not contain a chat completion.";
                logAiReply(prompt, "[AI ERROR] " + message + "\n" + responseJson);
                throw new AIServiceException(message);
            }

            logAiReply(prompt, aiAnswer);
            return aiAnswer;

        } catch (IOException e) {
            String message = "Network or connection error during AI request: " + e.getMessage();
            logAiReply(prompt, "[AI ERROR] " + message);
            throw new AIServiceException(message, e);
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    /**
     * Optional Gemini REST call with Google Search Grounding for Ask Maps when GEMINI_API_KEY is present.
     * Uses pure HttpURLConnection and String JSON parsing (zero external libraries or Collections).
     */
    public static GeminiSearchResult askGeminiWithSearch(String prompt) throws AIServiceException {
        String apiKey = getGeminiApiKey();
        if (apiKey == null || apiKey.isEmpty()) {
            throw new AIServiceException("GEMINI_API_KEY not found in environment or data/config.txt.");
        }

        HttpURLConnection conn = null;
        try {
            URL url = URI.create(GEMINI_ENDPOINT + "?key=" + apiKey).toURL();
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(35000);
            conn.setDoOutput(true);

            String body = "{\"contents\":[{\"parts\":[{\"text\":\"" + escapeJson(prompt) + "\"}]}],"
                    + "\"tools\":[{\"google_search\":{}}]}";

            try (OutputStream os = conn.getOutputStream()) {
                byte[] input = body.getBytes(StandardCharsets.UTF_8);
                os.write(input, 0, input.length);
            }

            int statusCode = conn.getResponseCode();
            if (statusCode != 200) {
                String err = readStream(conn.getErrorStream());
                throw new AIServiceException("Gemini API returned HTTP " + statusCode + ": " + err);
            }

            String responseJson = readStream(conn.getInputStream());
            GeminiSearchResult result = new GeminiSearchResult();
            result.text = parseGeminiText(responseJson);
            extractGroundingChunks(responseJson, result);

            if (result.text.isEmpty()) {
                throw new AIServiceException("Gemini response did not contain generated text.");
            }
            logAiReply(prompt, result.text);
            return result;
        } catch (IOException e) {
            throw new AIServiceException("Network error calling Gemini: " + e.getMessage(), e);
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private static String parseGeminiText(String json) {
        if (json == null) return "";
        int candIdx = json.indexOf("\"candidates\"");
        if (candIdx == -1) return "";
        int partsIdx = json.indexOf("\"parts\"", candIdx);
        if (partsIdx == -1) return "";
        int textKey = json.indexOf("\"text\"", partsIdx);
        if (textKey == -1) return "";
        return readJsonStringAfterColon(json, textKey + 6);
    }

    private static void extractGroundingChunks(String json, GeminiSearchResult res) {
        if (json == null) return;
        int metaIdx = json.indexOf("\"groundingChunks\"");
        if (metaIdx == -1) return;
        int cursor = metaIdx;
        while (res.sourceCount < res.sourceTitles.length) {
            int webIdx = json.indexOf("\"web\"", cursor);
            if (webIdx == -1) break;
            int objEnd = json.indexOf('}', webIdx);
            if (objEnd == -1) break;
            String chunk = json.substring(webIdx, objEnd + 1);
            String uri = extractFlatField(chunk, "uri");
            String title = extractFlatField(chunk, "title");
            if (!uri.isEmpty()) {
                boolean dup = false;
                for (int i = 0; i < res.sourceCount; i++) {
                    if (uri.equals(res.sourceUrls[i])) { dup = true; break; }
                }
                if (!dup) {
                    res.sourceUrls[res.sourceCount] = uri;
                    res.sourceTitles[res.sourceCount] = title.isEmpty() ? "Web source" : title;
                    res.sourceCount++;
                }
            }
            cursor = objEnd + 1;
        }
    }

    private static String extractFlatField(String json, String key) {
        int idx = json.indexOf("\"" + key + "\"");
        if (idx == -1) return "";
        return readJsonStringAfterColon(json, idx + key.length() + 2);
    }

    /**
     * Parses choices[0].message.content from an ILMU chat-completions response.
     */
    public static String parseTextFromJson(String json) {
        if (json == null) return "";
        int choicesIndex = json.indexOf("\"choices\"");
        if (choicesIndex == -1) return "";
        int contentIndex = json.indexOf("\"content\"", choicesIndex);
        if (contentIndex == -1) return "";
        return readJsonStringAfterColon(json, contentIndex + 9);
    }

    private static String readJsonStringAfterColon(String json, int afterKeyIdx) {
        int colonIndex = json.indexOf(':', afterKeyIdx);
        if (colonIndex == -1) return "";
        int textStart = colonIndex + 1;
        while (textStart < json.length() && Character.isWhitespace(json.charAt(textStart))) textStart++;
        if (textStart >= json.length() || json.charAt(textStart) != '"') return "";

        StringBuilder sb = new StringBuilder();
        boolean escaping = false;
        for (int i = textStart + 1; i < json.length(); i++) {
            char c = json.charAt(i);
            if (escaping) {
                if (c == 'n') sb.append('\n');
                else if (c == 'r') sb.append('\r');
                else if (c == 't') sb.append('\t');
                else if (c == '\"') sb.append('\"');
                else if (c == '\\') sb.append('\\');
                else if (c == 'b') sb.append('\b');
                else if (c == 'f') sb.append('\f');
                else if (c == 'u' && i + 4 < json.length()) {
                    try {
                        sb.append((char) Integer.parseInt(json.substring(i + 1, i + 5), 16));
                        i += 4;
                    } catch (NumberFormatException e) {
                        sb.append('u');
                    }
                } else {
                    sb.append(c);
                }
                escaping = false;
            } else {
                if (c == '\\') {
                    escaping = true;
                } else if (c == '\"') {
                    break;
                } else {
                    sb.append(c);
                }
            }
        }
        return sb.toString().trim();
    }

    /**
     * Appends every AI request and response to data/ai_log.txt.
     */
    public static synchronized void logAiReply(String prompt, String reply) {
        try {
            File logFile = new File(LOG_FILE_PATH);
            File parentDir = logFile.getParentFile();
            if (parentDir != null && !parentDir.exists()) {
                parentDir.mkdirs();
            }

            try (PrintWriter out = new PrintWriter(new BufferedWriter(
                    new OutputStreamWriter(new FileOutputStream(logFile, true), StandardCharsets.UTF_8)))) {
                String timestamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
                out.println("==================================================");
                out.println("[TIMESTAMP] " + timestamp);
                out.println("[PROMPT]    " + prompt);
                out.println("[AI REPLY]");
                out.println(reply);
                out.println("==================================================\n");
            }
        } catch (IOException e) {
            System.err.println("[AIHelper] Warning: Could not write to ai_log.txt: " + e.getMessage());
        }
    }

    public static String escapeJson(String s) {
        if (s == null) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '\\') sb.append("\\\\");
            else if (c == '\"') sb.append("\\\"");
            else if (c == '\b') sb.append("\\b");
            else if (c == '\f') sb.append("\\f");
            else if (c == '\n') sb.append("\\n");
            else if (c == '\r') sb.append("\\r");
            else if (c == '\t') sb.append("\\t");
            else if (c >= 32) sb.append(c);
        }
        return sb.toString();
    }

    private static String readStream(InputStream is) throws IOException {
        if (is == null) return "";
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                sb.append(line).append("\n");
            }
            return sb.toString().trim();
        }
    }
}
