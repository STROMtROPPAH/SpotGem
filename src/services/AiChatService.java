package services;

import exceptions.AIServiceException;
import models.Place;
import models.Review;

/**
 * AI chat for SpotGem, grounded ONLY in app data:
 * - the saved place catalog (Place[]),
 * - saved community notes (Review[]),
 * - optionally an imported link summary the user just scanned.
 *
 * Every live call goes through the mandated AIHelper.ask(prompt). If ILMU is
 * unavailable (no key / offline), a rule-based offline fallback answers from the
 * same grounded data so the chat never fabricates web content. It never claims
 * to read Google reviews, TikTok comments, or private content.
 *
 * Rubric rules: plain arrays and String methods only; no Java Collections, no regex.
 */
public class AiChatService {

    public static class ChatResult {
        public boolean success = false;
        public String engine = "";
        public String answer = "";
        public String errorMessage = "";

        public String toJson() {
            return "{\"success\":" + success
                    + ",\"engine\":\"" + escape(engine) + "\""
                    + ",\"answer\":\"" + escape(answer) + "\""
                    + ",\"errorMessage\":\"" + escape(errorMessage) + "\"}";
        }

        private static String escape(String s) {
            if (s == null) return "";
            return s.replace("\\", "\\\\").replace("\"", "\\\"")
                    .replace("\n", "\\n").replace("\r", "").replace("\t", " ");
        }
    }

    /**
     * @param question       the user's chat message
     * @param places         current place catalog
     * @param placeCount     number of valid entries in places
     * @param reviews        saved community notes
     * @param reviewCount    number of valid entries in reviews
     * @param importedContext nullable short summary of an imported link (title/description/attribution)
     */
    public ChatResult answerQuestion(String question, Place[] places, int placeCount,
                                     Review[] reviews, int reviewCount, String importedContext) {
        ChatResult result = new ChatResult();
        if (question == null || question.trim().isEmpty()) {
            result.errorMessage = "Please type a question first.";
            return result;
        }

        String context = buildGroundingContext(places, placeCount, reviews, reviewCount, importedContext);

        // 1. Live ILMU attempt via the mandated single entry point.
        try {
            String prompt = "You are the SpotGem assistant for a Kuala Lumpur hidden-gem guide. "
                    + "Use the app data below as the only source for claims about saved SpotGem places and community notes. "
                    + "Never invent places, dishes, reviews, or details, and never say you searched the internet. "
                    + "If an exact place or food is missing, say so briefly and offer up to three relevant saved alternatives; "
                    + "do not list the whole catalog unless the user asks for it. Suggest using SpotGem's category filters "
                    + "and saved community notes to explore local discoveries. If the user wants more live options, say they "
                    + "can open the Google Maps search link shown below your answer. That link opens Google Maps; SpotGem "
                    + "does not fetch or verify those external results. Do not claim SpotGem has broader coverage or more current data. "
                    + "Use plain text only: no Markdown markers such as **, *, or #. "
                    + "Use short paragraphs and bullet points beginning with the • character.\n\n"
                    + "APP DATA:\n" + context + "\n\nUSER QUESTION: " + question.trim();
            String answer = AIHelper.ask(prompt);
            result.success = true;
            result.engine = "ILMU AI (live)";
            result.answer = answer;
            return result;
        } catch (AIServiceException e) {
            result.errorMessage = e.getMessage();
        }

        // 2. Offline rule-based fallback, still grounded in the same app data.
        result.engine = "Offline guide (ILMU unavailable)";
        result.answer = buildOfflineAnswer(question, places, placeCount, reviews, reviewCount);
        result.success = true;
        return result;
    }

    private static String buildGroundingContext(Place[] places, int placeCount,
                                                Review[] reviews, int reviewCount, String importedContext) {
        StringBuilder sb = new StringBuilder();
        sb.append("PLACES (").append(placeCount).append("):\n");
        int listed = 0;
        for (int i = 0; i < places.length && listed < placeCount && i < 20; i++) {
            Place p = places[i];
            sb.append("- ").append(p.getName())
              .append(" [").append(p.getPlaceType()).append("]")
              .append(" @ ").append(p.getAddress())
              .append(" rating ").append(p.getRating())
              .append(" (").append(p.getTotalReviews()).append(" notes)")
              .append(" description: ").append(p.getDescription()).append("\n");
            listed++;
        }
        if (placeCount == 0) sb.append("- (no places saved yet)\n");

        sb.append("COMMUNITY NOTES (").append(reviewCount).append("):\n");
        int noteListed = 0;
        for (int i = 0; i < reviews.length && noteListed < reviewCount && i < 15; i++) {
            Review rv = reviews[i];
            String comment = rv.getComment();
            if (comment.length() > 120) comment = comment.substring(0, 120) + "...";
            sb.append("- ").append(rv.getReviewerName()).append(": ").append(comment).append("\n");
            noteListed++;
        }
        if (reviewCount == 0) sb.append("- (no community notes saved yet)\n");

        if (importedContext != null && !importedContext.trim().isEmpty()) {
            String trimmed = importedContext.trim();
            if (trimmed.length() > 400) trimmed = trimmed.substring(0, 400) + "...";
            sb.append("IMPORTED LINK SUMMARY (public metadata only):\n").append(trimmed).append("\n");
        }
        return sb.toString();
    }

    private static String buildOfflineAnswer(String question, Place[] places, int placeCount,
                                             Review[] reviews, int reviewCount) {
        String lower = question.toLowerCase();
        StringBuilder sb = new StringBuilder();

        boolean wantsFood = lower.contains("eat") || lower.contains("food") || lower.contains("cafe")
                || lower.contains("makan") || lower.contains("coffee") || lower.contains("matcha");
        boolean wantsStudy = lower.contains("study") || lower.contains("wifi") || lower.contains("assignment");
        boolean wantsHangout = lower.contains("hangout") || lower.contains("lepak") || lower.contains("park")
                || lower.contains("walk") || lower.contains("chill");

        Place[] matches = new Place[10];
        int matchCount = 0;
        for (int i = 0; i < places.length && i < placeCount && matchCount < matches.length; i++) {
            Place p = places[i];
            String type = p.getPlaceType();
            boolean match =
                (wantsFood && "Food & Cafe".equals(type))
                || (wantsStudy && ("Hangout Spot".equals(type) || "Hidden Gem".equals(type))
                    && (p.getName().toLowerCase().contains("study") || p.getDescription().toLowerCase().contains("study")
                        || p.getDescription().toLowerCase().contains("wifi")))
                || (wantsHangout && "Hangout Spot".equals(type))
                || (!wantsFood && !wantsStudy && !wantsHangout
                    && (p.getName().toLowerCase().contains(lower) || p.getDescription().toLowerCase().contains(lower)));
            if (match) {
                matches[matchCount++] = p;
            }
        }

        if (matchCount == 0) {
            sb.append("(Offline mode - ILMU AI is unavailable, so this is a simple catalog search.)\n");
            sb.append("I could not find a saved place matching that. ");
            sb.append("Saved catalog right now: ").append(placeCount).append(" places, ").append(reviewCount).append(" community notes. ");
            sb.append("Try asking about a place by name, or ask for food, study, or hangout spots.");
        } else {
            sb.append("(Offline mode - ILMU AI is unavailable, so this is a simple catalog search.)\n");
            sb.append("From the ").append(placeCount).append(" saved places, these match your question:\n");
            for (int i = 0; i < matchCount; i++) {
                Place p = matches[i];
                sb.append(i + 1).append(". ").append(p.getName())
                  .append(" (").append(p.getPlaceType()).append(")")
                  .append(" - ").append(p.getAddress())
                  .append(", rating ").append(p.getRating()).append("\n");
            }
            sb.append("Open one on the map for its community notes and details.");
        }

        sb.append("\n\nSuggestion: Use SpotGem's category filters and saved community notes to browse local finds. ");
        sb.append("SpotGem is the better fit for community-listed hidden gems; Google Maps can help with broader live listings and directions.");

        // Surface any matched community notes for extra grounding.
        int shown = 0;
        for (int i = 0; i < reviews.length && i < reviewCount && shown < 3; i++) {
            Review rv = reviews[i];
            String c = rv.getComment();
            if (c != null && !c.isEmpty()) {
                if (c.length() > 100) c = c.substring(0, 100) + "...";
                if (shown == 0) sb.append("\nRecent community notes:\n");
                sb.append("- ").append(c).append("\n");
                shown++;
            }
        }
        sb.append("\nNote: this chat only uses SpotGem's saved data. It does not read Google reviews, TikTok comments, or any private content.");
        return sb.toString();
    }
}

