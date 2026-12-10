package services;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.File;
import java.io.FileReader;
import java.io.FileWriter;
import java.io.IOException;

/**
 * Manages the project's private API key configuration (data/config.txt).
 *
 * Security rules:
 * - The config file is gitignored and never committed (AI_INSTRUCTIONS.md).
 * - Keys can be updated at runtime through the Settings UI; values are written
 *   to data/config.txt with restrictive intent (local file, never served).
 * - getStatusJson() NEVER returns the key itself - only a boolean "configured"
 *   flag and a masked preview (first 4 chars) so users can tell keys apart.
 *
 * Rubric rules: plain arrays and String methods only; no Java Collections, no regex.
 */
public class ApiConfigService {

    private static final String CONFIG_FILE = "data" + File.separator + "config.txt";
    private static final String[] SUPPORTED_KEYS = { "GEMINI_API_KEY", "ILMU_API_KEY", "GOOGLE_PLACES_API_KEY" };

    /**
     * Returns whether each supported key is configured (present and not a placeholder).
     * Never includes the key value itself.
     */
    public static String getStatusJson() {
        StringBuilder sb = new StringBuilder();
        sb.append("{");
        for (int i = 0; i < SUPPORTED_KEYS.length; i++) {
            String key = readKey(SUPPORTED_KEYS[i]);
            boolean configured = isConfigured(key);
            sb.append("\"").append(SUPPORTED_KEYS[i]).append("\":{");
            sb.append("\"configured\":").append(configured).append(",");
            sb.append("\"masked\":\"").append(configured ? maskKey(key) : "").append("\",");
            sb.append("\"source\":\"").append(sourceOf(configured)).append("\"");
            sb.append("}");
            if (i < SUPPORTED_KEYS.length - 1) sb.append(",");
        }
        sb.append("}");
        return sb.toString();
    }

    /**
     * Saves one key. Empty value means "remove the key line".
     * Returns a JSON result; the key value is never echoed back.
     */
    public static String saveKeyJson(String keyName, String value) {
        boolean validName = false;
        for (int i = 0; i < SUPPORTED_KEYS.length; i++) {
            if (SUPPORTED_KEYS[i].equals(keyName)) { validName = true; break; }
        }
        if (!validName) {
            return "{\"saved\":false,\"message\":\"Unknown key name.\"}";
        }

        String trimmed = value == null ? "" : value.trim();
        if (!trimmed.isEmpty() && trimmed.startsWith("YOUR_")) {
            return "{\"saved\":false,\"message\":\"That still looks like a placeholder. Paste your real key.\"}";
        }

        try {
            writeConfig(keyName, trimmed);
            if (trimmed.isEmpty()) {
                return "{\"saved\":true,\"message\":\"" + keyName + " removed. Related features will use their fallback engine.\"}";
            }
            return "{\"saved\":true,\"message\":\"" + keyName + " saved to data/config.txt (gitignored). Restart the app or it takes effect on the next request.\"}";
        } catch (IOException e) {
            return "{\"saved\":false,\"message\":\"Could not write config: " + e.getMessage().replace("\"", "'") + "\"}";
        }
    }

    // ------------------------------------------------------------------
    // Internals
    // ------------------------------------------------------------------

    private static boolean isConfigured(String key) {
        return key != null && !key.isEmpty() && !key.startsWith("YOUR_");
    }

    private static String maskKey(String key) {
        if (key == null || key.length() <= 4) return "••••";
        return key.substring(0, 4) + "••••••••";
    }

    private static String sourceOf(boolean configured) {
        return configured ? "data/config.txt" : "";
    }

    /** Reads one key from data/config.txt. Returns null when absent/placeholder. */
    private static String readKey(String keyName) {
        File f = new File(CONFIG_FILE);
        if (!f.exists() || !f.isFile()) return null;
        String needle = keyName + "=";
        try (BufferedReader reader = new BufferedReader(new FileReader(f))) {
            String line;
            while ((line = reader.readLine()) != null) {
                line = line.trim();
                if (line.isEmpty() || line.startsWith("#")) continue;
                if (line.startsWith(needle)) {
                    String value = line.substring(needle.length()).trim();
                    return isConfigured(value) ? value : null;
                }
            }
        } catch (IOException ignored) {
        }
        return null;
    }

    /**
     * Writes data/config.txt preserving comment lines and other keys.
     * An empty value removes the key's line entirely.
     */
    private static void writeConfig(String keyName, String value) throws IOException {
        File f = new File(CONFIG_FILE);
        File parent = f.getParentFile();
        if (parent != null && !parent.exists()) parent.mkdirs();

        String needle = keyName + "=";
        StringBuilder rest = new StringBuilder();
        boolean replaced = false;

        if (f.exists()) {
            try (BufferedReader reader = new BufferedReader(new FileReader(f))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    String t = line.trim();
                    if (!t.isEmpty() && !t.startsWith("#") && t.startsWith(needle)) {
                        replaced = true;
                        if (!value.isEmpty()) {
                            rest.append(keyName).append("=").append(value).append(System.lineSeparator());
                        }
                        // empty value: drop the line entirely
                    } else {
                        rest.append(line).append(System.lineSeparator());
                    }
                }
            }
        }

        if (!replaced && !value.isEmpty()) {
            rest.append(keyName).append("=").append(value).append(System.lineSeparator());
        }

        try (BufferedWriter writer = new BufferedWriter(new FileWriter(f, false))) {
            writer.write(rest.toString());
        }
    }
}
