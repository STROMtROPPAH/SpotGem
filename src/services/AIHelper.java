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
 * Mandatory AI Integration Helper Class for the ILMU API.
 *
 * Rules strictly followed:
 * 1. Single helper class routing AI requests through: String ask(String prompt)
 * 2. Uses java.net.HttpURLConnection to make requests
 * 3. Builds and parses JSON using standard String methods - NO external JSON libraries
 * 4. Reads the ILMU API key from config.txt (never hardcoded in source code)
 * 5. Throws AIServiceException if key is missing or internet fails
 * 6. Logs all AI replies to data/ai_log.txt
 */
public class AIHelper {

    private static final String MODEL_NAME = "ilmu-mini-v3.3";
    private static final String API_ENDPOINT = "https://api.ilmu.ai/v1/chat/completions";
    private static final String CONFIG_FILE_PATH = "data" + File.separator + "config.txt";
    private static final String LOG_FILE_PATH = "data" + File.separator + "ai_log.txt";

    /**
     * Reads the API key from config.txt.
     * Looks in data/config.txt first, then root config.txt.
     */
    public static String getApiKey() {
        // Hosted services should provide secrets through an environment variable.
        String environmentKey = System.getenv("ILMU_API_KEY");
        if (environmentKey != null) {
            environmentKey = environmentKey.trim();
            if (!environmentKey.isEmpty() && !environmentKey.startsWith("YOUR_")) {
                return environmentKey;
            }
        }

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
                        if (line.startsWith("ILMU_API_KEY=")) {
                            String key = line.substring("ILMU_API_KEY=".length()).trim();
                            if (!key.isEmpty() && !key.startsWith("YOUR_")) {
                                return key;
                            }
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
     * @param prompt User or system question sent to ILMU
     * @return Raw text answer from AI
     * @throws AIServiceException if API key is missing, network is down, or response fails
     */
    public static String ask(String prompt) throws AIServiceException {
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
            conn.setConnectTimeout(10000); // 10s timeout
            conn.setReadTimeout(60000);    // 60s timeout
            conn.setDoOutput(true);

            // ILMU uses an OpenAI-compatible chat-completions request.
            String escapedPrompt = escapeJson(prompt);
            String jsonRequestBody = "{\"model\":\"" + MODEL_NAME
                    + "\",\"messages\":[{\"role\":\"user\",\"content\":\"" + escapedPrompt
                    + "\"}],\"temperature\":0.2,\"max_tokens\":512}";

            // Send request
            try (OutputStream os = conn.getOutputStream()) {
                byte[] input = jsonRequestBody.getBytes(StandardCharsets.UTF_8);
                os.write(input, 0, input.length);
            }

            // Check HTTP status code
            int statusCode = conn.getResponseCode();
            if (statusCode != 200) {
                String errorDetails = readStream(conn.getErrorStream());
                String message = "ILMU API returned HTTP " + statusCode + ": " + errorDetails;
                logAiReply(prompt, "[AI ERROR] " + message);
                throw new AIServiceException(message);
            }

            // Read response
            String responseJson = readStream(conn.getInputStream());

            // Parse choices[0].message.content using plain String methods.
            String aiAnswer = parseTextFromJson(responseJson);
            if (aiAnswer.isEmpty()) {
                String message = "ILMU API response did not contain a chat completion.";
                logAiReply(prompt, "[AI ERROR] " + message + "\n" + responseJson);
                throw new AIServiceException(message);
            }

            // Log AI answer to ai_log.txt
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
     * Parses choices[0].message.content from an ILMU chat-completions response.
     * No external JSON libraries used (as per rubric requirements).
     */
    public static String parseTextFromJson(String json) {
        if (json == null) return "";

        int choicesIndex = json.indexOf("\"choices\"");
        if (choicesIndex == -1) return "";
        int contentIndex = json.indexOf("\"content\"", choicesIndex);
        if (contentIndex == -1) return "";
        int colonIndex = json.indexOf(':', contentIndex + 9);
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
                }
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
                out.println("[PROMPT]    " + prompt);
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
