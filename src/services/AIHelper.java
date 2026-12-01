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
 * Mandatory AI Integration Helper Class.
 *
 * Rules strictly followed:
 * 1. Single helper class routing AI requests through: String ask(String prompt)
 * 2. Uses java.net.HttpURLConnection to make requests
 * 3. Builds and parses JSON using standard String methods (indexOf, substring) - NO external JSON libraries
 * 4. Reads API key from config.txt (never hardcoded in source code)
 * 5. Throws AIServiceException if key is missing or internet fails
 * 6. Logs all AI replies to data/ai_log.txt
 */
public class AIHelper {

    private static final String MODEL_NAME = "gemini-2.5-flash";
    private static final String CONFIG_FILE_PATH = "data" + File.separator + "config.txt";
    private static final String LOG_FILE_PATH = "data" + File.separator + "ai_log.txt";

    /**
     * Reads the API key from config.txt.
     * Looks in data/config.txt first, then root config.txt.
     */
    public static String getApiKey() {
        File[] candidateFiles = new File[] {
            new File(CONFIG_FILE_PATH),
            new File("config.txt"),
            new File(".." + File.separator + "config.txt")
        };

        for (int i = 0; i < candidateFiles.length; i++) {
            File f = candidateFiles[i];
            if (f.exists() && f.isFile()) {
                try (BufferedReader reader = new BufferedReader(new FileReader(f))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        line = line.trim();
                        if (line.isEmpty() || line.startsWith("#")) {
                            continue;
                        }
                        if (line.startsWith("gemini.api.key=")) {
                            return line.substring("gemini.api.key=".length()).trim();
                        }
                        if (line.startsWith("GEMINI_API_KEY=")) {
                            return line.substring("GEMINI_API_KEY=".length()).trim();
                        }
                        if (line.startsWith("api_key=")) {
                            return line.substring("api_key=".length()).trim();
                        }
                        // Or if the line itself is just the raw key
                        if (line.startsWith("AQ.") || line.startsWith("AIza")) {
                            return line;
                        }
                    }
                } catch (IOException e) {
                    // Ignore and try next location
                }
            }
        }
        return null;
    }

    /**
     * Main AI method mandated by the hackathon requirements:
     * Route every AI request through AIHelper and its String ask(String prompt) method.
     *
     * @param prompt User or system question sent to Gemini AI
     * @return Raw text answer from AI
     * @throws AIServiceException if API key is missing, network is down, or response fails
     */
    public static String ask(String prompt) throws AIServiceException {
        if (prompt == null || prompt.trim().isEmpty()) {
            throw new AIServiceException("Prompt cannot be empty.");
        }

        String apiKey = getApiKey();
        if (apiKey == null || apiKey.isEmpty()) {
            throw new AIServiceException("API Key not found in config.txt. Please check data/config.txt.");
        }

        HttpURLConnection conn = null;
        try {
            // Build Gemini REST API Endpoint
            String endpointUrl = "https://generativelanguage.googleapis.com/v1beta/models/" 
                    + MODEL_NAME + ":generateContent?key=" + apiKey;
            URL url = URI.create(endpointUrl).toURL();

            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            conn.setConnectTimeout(10000); // 10s timeout
            conn.setReadTimeout(15000);    // 15s timeout
            conn.setDoOutput(true);

            // Construct JSON request body using plain String methods
            String escapedPrompt = escapeJson(prompt);
            String jsonRequestBody = "{\"contents\":[{\"parts\":[{\"text\":\"" + escapedPrompt + "\"}]}]}";

            // Send request
            try (OutputStream os = conn.getOutputStream()) {
                byte[] input = jsonRequestBody.getBytes(StandardCharsets.UTF_8);
                os.write(input, 0, input.length);
            }

            // Check HTTP status code
            int statusCode = conn.getResponseCode();
            if (statusCode != 200) {
                String errorDetails = readStream(conn.getErrorStream());
                throw new AIServiceException("Gemini API returned HTTP " + statusCode + ": " + errorDetails);
            }

            // Read response
            String responseJson = readStream(conn.getInputStream());

            // Parse response JSON using String methods (indexOf & substring)
            String aiAnswer = parseTextFromJson(responseJson);

            // Log AI answer to ai_log.txt
            logAiReply(prompt, aiAnswer);

            return aiAnswer;

        } catch (IOException e) {
            throw new AIServiceException("Network or connection error during AI request: " + e.getMessage(), e);
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    /**
     * Parses the "text" field from Gemini API's JSON response using plain String methods.
     * No external JSON libraries used (as per rubric requirements).
     */
    public static String parseTextFromJson(String json) {
        if (json == null) return "";

        int textKeyIndex = json.indexOf("\"text\": \"");
        if (textKeyIndex == -1) {
            textKeyIndex = json.indexOf("\"text\":\"");
            if (textKeyIndex == -1) {
                return json; // Fallback to raw response if not found
            }
            textKeyIndex += 8;
        } else {
            textKeyIndex += 9;
        }

        StringBuilder sb = new StringBuilder();
        boolean escaping = false;
        for (int i = textKeyIndex; i < json.length(); i++) {
            char c = json.charAt(i);
            if (escaping) {
                if (c == 'n') sb.append('\n');
                else if (c == 'r') sb.append('\r');
                else if (c == 't') sb.append('\t');
                else if (c == '\"') sb.append('\"');
                else if (c == '\\') sb.append('\\');
                else sb.append(c);
                escaping = false;
            } else {
                if (c == '\\') {
                    escaping = true;
                } else if (c == '\"') {
                    break; // End of JSON string value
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

            try (PrintWriter out = new PrintWriter(new BufferedWriter(new FileWriter(logFile, true)))) {
                String timestamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
                out.println("==================================================");
                out.println("[TIMESTAMP] " + timestamp);
                out.println("[PROMPT]    " + (prompt.length() > 200 ? prompt.substring(0, 197) + "..." : prompt));
                out.println("[AI REPLY]");
                out.println(reply);
                out.println("==================================================\n");
            }
        } catch (IOException e) {
            System.err.println("[AIHelper] Warning: Could not write to ai_log.txt: " + e.getMessage());
        }
    }

    /**
     * Escapes special characters for JSON string formatting.
     */
    private static String escapeJson(String s) {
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
            else if (c < 32) {
                // Ignore other control characters
            } else {
                sb.append(c);
            }
        }
        return sb.toString();
    }

    /**
     * Helper to read an InputStream completely as a UTF-8 String.
     */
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
