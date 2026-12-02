package services;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;
import java.io.IOException;

/**
 * Reads the optional Google Places API key from private local config only.
 * The key is NEVER hardcoded, logged, or committed. Safe placeholder values
 * (starting with "YOUR_") are ignored.
 *
 * Lookup order:
 * 1. Environment variable GOOGLE_PLACES_API_KEY
 * 2. GOOGLE_PLACES_API_KEY=... in data/config.txt (or root config.txt)
 */
public class GooglePlacesKeyProvider {

    private static final String ENV_VAR = "GOOGLE_PLACES_API_KEY";

    public static String getApiKey() {
        // 1. Environment variable (recommended; never stored on disk)
        try {
            String envKey = System.getenv(ENV_VAR);
            if (isValid(envKey)) return envKey.trim();
        } catch (Exception ignored) {
        }

        // 2. Private local config files (gitignored / not committed)
        File[] candidates = new File[] {
            new File("data" + File.separator + "config.txt"),
            new File("config.txt")
        };
        for (int i = 0; i < candidates.length; i++) {
            File f = candidates[i];
            if (f.exists() && f.isFile()) {
                try (BufferedReader reader = new BufferedReader(new FileReader(f))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        line = line.trim();
                        if (line.isEmpty() || line.startsWith("#")) continue;
                        if (line.startsWith(ENV_VAR + "=")) {
                            String key = line.substring((ENV_VAR + "=").length()).trim();
                            if (isValid(key)) return key;
                        }
                    }
                } catch (IOException ignored) {
                }
            }
        }
        return null;
    }

    private static boolean isValid(String key) {
        return key != null && !key.isEmpty() && !key.startsWith("YOUR_");
    }
}

