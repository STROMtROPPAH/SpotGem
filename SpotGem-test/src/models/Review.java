package models;

/**
 * Represents a community review or an imported social media link review.
 */
public class Review {
    private String reviewId;
    private String placeId;
    private String reviewerName;
    private double rating;
    private String comment;
    private String date;
    private String sourcePlatform; // "Community", "TikTok", "Reddit"
    private String sourceUrl;
    private boolean isHypeFlagged;

    public Review(String reviewId, String placeId, String reviewerName, double rating,
                  String comment, String date, String sourcePlatform, String sourceUrl, boolean isHypeFlagged) {
        this.reviewId = reviewId;
        this.placeId = placeId;
        this.reviewerName = reviewerName;
        this.rating = rating;
        this.comment = comment;
        this.date = date;
        this.sourcePlatform = sourcePlatform;
        this.sourceUrl = sourceUrl;
        this.isHypeFlagged = isHypeFlagged;
    }

    public String toFileString() {
        // Format: reviewId|placeId|reviewerName|rating|comment|date|sourcePlatform|sourceUrl|isHypeFlagged
        return reviewId + "|" + placeId + "|" + reviewerName + "|" + rating + "|"
                + comment.replace("\n", " ").replace("|", "/") + "|" + date + "|"
                + sourcePlatform + "|" + (sourceUrl == null || sourceUrl.isEmpty() ? "N/A" : sourceUrl) + "|"
                + isHypeFlagged;
    }

    public String toJson() {
        return "{"
                + "\"reviewId\":\"" + escapeJson(reviewId) + "\","
                + "\"placeId\":\"" + escapeJson(placeId) + "\","
                + "\"reviewerName\":\"" + escapeJson(reviewerName) + "\","
                + "\"rating\":" + rating + ","
                + "\"comment\":\"" + escapeJson(comment) + "\","
                + "\"date\":\"" + escapeJson(date) + "\","
                + "\"sourcePlatform\":\"" + escapeJson(sourcePlatform) + "\","
                + "\"sourceUrl\":\"" + escapeJson(sourceUrl) + "\","
                + "\"isHypeFlagged\":" + isHypeFlagged
                + "}";
    }

    private String escapeJson(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "");
    }

    public String getReviewId() { return reviewId; }
    public String getPlaceId() { return placeId; }
    public String getReviewerName() { return reviewerName; }
    public double getRating() { return rating; }
    public String getComment() { return comment; }
    public String getDate() { return date; }
    public String getSourcePlatform() { return sourcePlatform; }
    public String getSourceUrl() { return sourceUrl; }
    public boolean isHypeFlagged() { return isHypeFlagged; }
    public void setHypeFlagged(boolean hypeFlagged) { isHypeFlagged = hypeFlagged; }
}
