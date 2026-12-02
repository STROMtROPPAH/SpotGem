package services;

import exceptions.AIServiceException;
import java.io.File;

/**
 * Universiti Malaya - FOP Hackathon
 * AI Hype & Authenticity Analyzer Service (Track 7: Community & Social Impact).
 *
 * All AI requests route through AIHelper.ask(prompt) as required by project guidelines.
 * When AIHelper throws AIServiceException (e.g. no internet or no key),
 * this service catches it and switches to an offline fallback analysis engine.
 */
public class AiHypeAnalyzerService {

    private final SocialMediaFetcherService fetcherService = new SocialMediaFetcherService();

    // Trigger keyword dictionaries for offline fallback
    private static final String[] HYPE_WORDS = {
        "viral", "tiktok made me", "must try", "aesthetic af", "10/10",
        "insane", "blew my mind", "unreal", "trending", "influencer", "#ad", "sponsored"
    };

    private static final String[] CRITICISM_WORDS = {
        "overpriced", "disappointing", "waited", "queue", "average",
        "mediocre", "not worth", "bad service", "noisy", "waste of money", "expensive"
    };

    private static final String[] AUTHENTIC_WORDS = {
        "generous", "family run", "reasonable", "cheap", "affordable",
        "authentic", "friendly uncle", "friendly auntie", "quiet", "peaceful",
        "student friendly", "homely", "fresh", "hidden gem"
    };

    public AiHypeAnalyzerService() {}
    public AiHypeAnalyzerService(String dataDir) {}

    public SocialMediaFetcherService getFetcherService() {
        return fetcherService;
    }

    public boolean hasAiApiKey() {
        String key = AIHelper.getApiKey();
        return key != null && !key.isEmpty();
    }

    public SocialMediaFetcherService.ScrapedPostData scanLink(String url) {
        return fetcherService.fetchPostData(url);
    }

    /**
     * DTO for AI analysis results.
     */
    public static class AnalysisResult {
        public double hypeIndex = 15;        // 0 to 100
        public double sentimentScore = 0.6;  // -1.0 to 1.0
        public String riskLevel = "Low Risk / Genuine";
        public boolean isHypeFlagged = false;
        public String verdictTitle = "GENUINE LOCAL COMMUNITY GEM";
        public String explanation = "Review language reflects authentic, unforced personal experience.";
        public String[] detectedKeywords = new String[10];
        public int keywordCount = 0;
        public String recommendedAction = "Highly recommended for students looking for a genuine experience!";
        public String engineUsed = "ILMU AI (Live)";
        public String realScannedContent = "";

        public String toJson() {
            StringBuilder sb = new StringBuilder();
            sb.append("{");
            sb.append("\"hypeIndex\":").append(Math.round(hypeIndex * 10.0) / 10.0).append(",");
            sb.append("\"sentimentScore\":").append(Math.round(sentimentScore * 100.0) / 100.0).append(",");
            sb.append("\"riskLevel\":\"").append(escapeJson(riskLevel)).append("\",");
            sb.append("\"isHypeFlagged\":").append(isHypeFlagged).append(",");
            sb.append("\"verdictTitle\":\"").append(escapeJson(verdictTitle)).append("\",");
            sb.append("\"explanation\":\"").append(escapeJson(explanation)).append("\",");
            sb.append("\"recommendedAction\":\"").append(escapeJson(recommendedAction)).append("\",");
            sb.append("\"engineUsed\":\"").append(escapeJson(engineUsed)).append("\",");
            sb.append("\"realScannedContent\":\"").append(escapeJson(realScannedContent)).append("\",");
            sb.append("\"detectedKeywords\":[");
            for (int i = 0; i < keywordCount; i++) {
                sb.append("\"").append(escapeJson(detectedKeywords[i])).append("\"");
                if (i < keywordCount - 1) sb.append(",");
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
     * Analyzes post text or caption for hype vs authenticity.
     * Routes request through AIHelper.ask(prompt) and falls back on AIServiceException.
     */
    public AnalysisResult analyzeSocialPost(String postText, String sourceUrl) {
        String content = (postText != null) ? postText.trim() : "";
        String scannedNotes = "";

        // Auto-fetch if user provided a URL
        if ((content.isEmpty() || content.startsWith("http")) && sourceUrl != null && !sourceUrl.trim().isEmpty()) {
            SocialMediaFetcherService.ScrapedPostData scraped = scanLink(sourceUrl);
            if (scraped.success) {
                content = scraped.title + " " + scraped.captionAndContent;
                scannedNotes = scraped.captionAndContent;
            }
        }

        if (content.isEmpty()) {
            content = "Spot recommendation in Kuala Lumpur";
        }

        String prompt = "You are SpotGem Anti-Hype AI for Universiti Malaya FOP Hackathon (Track 7: Community & Social Impact).\n"
                    + "Analyze this post / caption / review for promotional marketing hype vs genuine local quality:\n"
                    + "\"" + content + "\"\n\n"
                    + "Respond ONLY in this format:\n"
                    + "HYPE_INDEX: <number between 0 and 100>\n"
                    + "SENTIMENT: <number between -1.0 and 1.0>\n"
                    + "RISK: <Low Risk / Genuine | Moderate Hype | High Promotional Alert>\n"
                    + "VERDICT: <short uppercase verdict title>\n"
                    + "EXPLANATION: <2-3 sentence analysis>\n"
                    + "ACTION: <1 sentence student advice>";

        // 1. Try ILMU AI via AIHelper
        try {
            String rawReply = AIHelper.ask(prompt);
            return parseAiReply(rawReply, content, scannedNotes);

        } catch (AIServiceException e) {
            // 2. Fallback: Catch AIServiceException and run offline NLP analysis
            System.out.println("[AI Fallback] " + e.getMessage() + " -> Running offline NLP engine.");
            AnalysisResult fallback = runOfflineHeuristic(content, scannedNotes, e.getMessage());
            AIHelper.logAiReply(prompt, "[OFFLINE FALLBACK]\n"
                    + "ENGINE: " + fallback.engineUsed + "\n"
                    + "VERDICT: " + fallback.verdictTitle + "\n"
                    + "HYPE_INDEX: " + fallback.hypeIndex + "\n"
                    + "EXPLANATION: " + fallback.explanation + "\n"
                    + "ACTION: " + fallback.recommendedAction);
            return fallback;
        }
    }

    /**
     * Parses the structured text reply from ILMU into an AnalysisResult.
     */
    private AnalysisResult parseAiReply(String reply, String rawContent, String scannedNotes) {
        AnalysisResult res = new AnalysisResult();
        res.engineUsed = "ILMU AI (Live)";
        res.realScannedContent = scannedNotes;

        String[] lines = reply.split("\n");
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i].trim();
            if (line.startsWith("HYPE_INDEX:")) {
                try {
                    res.hypeIndex = Double.parseDouble(line.substring("HYPE_INDEX:".length()).trim());
                } catch (Exception ignored) {}
            } else if (line.startsWith("SENTIMENT:")) {
                try {
                    res.sentimentScore = Double.parseDouble(line.substring("SENTIMENT:".length()).trim());
                } catch (Exception ignored) {}
            } else if (line.startsWith("RISK:")) {
                res.riskLevel = line.substring("RISK:".length()).trim();
            } else if (line.startsWith("VERDICT:")) {
                res.verdictTitle = line.substring("VERDICT:".length()).trim();
            } else if (line.startsWith("EXPLANATION:")) {
                res.explanation = line.substring("EXPLANATION:".length()).trim();
            } else if (line.startsWith("ACTION:")) {
                res.recommendedAction = line.substring("ACTION:".length()).trim();
            }
        }

        res.isHypeFlagged = res.hypeIndex >= 60;

        // Detect keywords from content
        detectKeywords(res, rawContent);

        return res;
    }

    /**
     * Offline NLP Heuristic Engine (Fallback when ILMU / internet is unavailable).
     */
    private AnalysisResult runOfflineHeuristic(String text, String scannedNotes, String reason) {
        AnalysisResult res = new AnalysisResult();
        res.engineUsed = "Offline NLP Fallback (" + (reason.contains("config.txt") ? "No API Key" : "Offline") + ")";
        res.realScannedContent = scannedNotes;

        String lower = text.toLowerCase();

        int hypePoints = 0;
        int authenticPoints = 0;
        int criticismPoints = 0;

        for (int i = 0; i < HYPE_WORDS.length; i++) {
            if (lower.contains(HYPE_WORDS[i])) {
                hypePoints += 25;
                if (res.keywordCount < res.detectedKeywords.length) {
                    res.detectedKeywords[res.keywordCount++] = HYPE_WORDS[i];
                }
            }
        }

        for (int i = 0; i < AUTHENTIC_WORDS.length; i++) {
            if (lower.contains(AUTHENTIC_WORDS[i])) {
                authenticPoints += 20;
                if (res.keywordCount < res.detectedKeywords.length) {
                    res.detectedKeywords[res.keywordCount++] = AUTHENTIC_WORDS[i];
                }
            }
        }

        for (int i = 0; i < CRITICISM_WORDS.length; i++) {
            if (lower.contains(CRITICISM_WORDS[i])) {
                criticismPoints += 15;
            }
        }

        double score = 15.0 + hypePoints - (authenticPoints * 0.7) + (criticismPoints * 0.5);
        if (score < 5.0) score = 5.0;
        if (score > 95.0) score = 95.0;
        res.hypeIndex = score;

        if (score >= 65.0) {
            res.riskLevel = "High Promotional Alert";
            res.isHypeFlagged = true;
            res.sentimentScore = -0.3;
            res.verdictTitle = "CAUTION: HIGH MARKETING HYPE DETECTED";
            res.explanation = "Detected aggressive promotional buzzwords and influencer marketing phrases. Check real student reviews before visiting.";
            res.recommendedAction = "Wait for peer community verification or visit during off-peak hours.";
        } else if (score >= 40.0) {
            res.riskLevel = "Moderate Buzz";
            res.isHypeFlagged = false;
            res.sentimentScore = 0.2;
            res.verdictTitle = "MODERATE SOCIAL MEDIA BUZZ";
            res.explanation = "Spot has active social media mentions with mixed community opinions.";
            res.recommendedAction = "Good for aesthetic photos, but manage expectations on queues and pricing.";
        } else {
            res.riskLevel = "Low Risk / Genuine";
            res.isHypeFlagged = false;
            res.sentimentScore = 0.7;
            res.verdictTitle = "GENUINE LOCAL COMMUNITY GEM";
            res.explanation = "Natural, unforced review tone. Signals indicate authentic food quality and fair student-friendly pricing.";
            res.recommendedAction = "Highly recommended for students and locals looking for a relaxed, authentic experience!";
        }

        return res;
    }

    private void detectKeywords(AnalysisResult res, String text) {
        String lower = text.toLowerCase();
        for (int i = 0; i < HYPE_WORDS.length; i++) {
            if (lower.contains(HYPE_WORDS[i]) && res.keywordCount < res.detectedKeywords.length) {
                res.detectedKeywords[res.keywordCount++] = HYPE_WORDS[i];
            }
        }
        for (int i = 0; i < AUTHENTIC_WORDS.length; i++) {
            if (lower.contains(AUTHENTIC_WORDS[i]) && res.keywordCount < res.detectedKeywords.length) {
                res.detectedKeywords[res.keywordCount++] = AUTHENTIC_WORDS[i];
            }
        }
    }

    /**
     * Extracts spot details (name, category, location) from raw caption text using AIHelper or simple parsing.
     */
    public String extractSpotDetailsJson(String rawText) {
        if (rawText == null || rawText.trim().isEmpty()) {
            return "{\"success\":false,\"errorMessage\":\"Text is empty\"}";
        }

        // Try AIHelper first
        try {
            String prompt = "Extract the place details from this post caption for a city guide app:\n"
                    + "\"" + rawText + "\"\n\n"
                    + "Respond ONLY in this exact JSON format:\n"
                    + "{\"suggestedName\": \"<Name of place>\", \"categoryCode\": \"GEM\" or \"EAT\" or \"HAN\", \"categoryName\": \"Hidden Gem\" or \"Food & Cafe\" or \"Hangout Spot\", \"locationHint\": \"<City or area>\"}";

            String reply = AIHelper.ask(prompt);
            int start = reply.indexOf("{");
            int end = reply.lastIndexOf("}");
            if (start != -1 && end != -1 && end > start) {
                String parsedJson = reply.substring(start, end + 1);
                return "{\"success\":true," + parsedJson.substring(1);
            }
        } catch (AIServiceException ignored) {
            // Fallback to local heuristic extraction
        }

        // Fallback rule-based extraction
        String lower = rawText.toLowerCase();
        String category = "GEM";
        String categoryName = "Hidden Gem";

        if (lower.contains("cafe") || lower.contains("coffee") || lower.contains("food") ||
            lower.contains("makan") || lower.contains("restaurant") || lower.contains("noodles") ||
            lower.contains("matcha") || lower.contains("tea") || lower.contains("nasi")) {
            category = "EAT";
            categoryName = "Food & Cafe";
        } else if (lower.contains("study") || lower.contains("park") || lower.contains("hangout") ||
                   lower.contains("wifi") || lower.contains("walk") || lower.contains("trail") ||
                   lower.contains("thrift") || lower.contains("vintage")) {
            category = "HAN";
            categoryName = "Hangout Spot";
        }

        String locationGuess = "Kuala Lumpur";
        if (lower.contains("chinatown") || lower.contains("petaling")) locationGuess = "Chinatown, Petaling Street, KL";
        else if (lower.contains("bangsar")) locationGuess = "Bangsar, KL";
        else if (lower.contains("bukit bintang")) locationGuess = "Bukit Bintang, KL";
        else if (lower.contains("um") || lower.contains("universiti malaya")) locationGuess = "Universiti Malaya Campus Area";
        else if (lower.contains("pj") || lower.contains("petaling jaya")) locationGuess = "Petaling Jaya";

        String[] lines = rawText.split("\n");
        String name = (lines.length > 0 && lines[0].trim().length() > 3) ? lines[0].trim() : "Discovered Spot";
        if (name.length() > 40) name = name.substring(0, 40) + "...";

        return "{"
                + "\"success\":true,"
                + "\"suggestedName\":\"" + escapeForJson(name) + "\","
                + "\"categoryCode\":\"" + category + "\","
                + "\"categoryName\":\"" + categoryName + "\","
                + "\"locationHint\":\"" + escapeForJson(locationGuess) + "\","
                + "\"extractedVibe\":\"Extracted from social recommendation\""
                + "}";
    }

    private static String escapeForJson(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "");
    }
}
