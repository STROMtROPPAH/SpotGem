package models;

/**
 * Subclass representing student hangouts, study lounges, parks, and thrift areas.
 * Extends Place and overrides polymorphic methods.
 */
public class HangoutSpot extends Place {
    private String activityType; // "Study & Work", "Thrift Shopping", "Park & Chill", "Board Games"
    private boolean hasFreeWifi;
    private boolean hasPowerSockets;
    private String bestTimeToVisit; // "Weekday Mornings", "After Sunset", "Weekends"

    public HangoutSpot(String id, String name, String address, double latitude, double longitude,
                       double rating, int totalReviews, String description, String dateAdded, String imageUrl,
                       String activityType, boolean hasFreeWifi, boolean hasPowerSockets, String bestTimeToVisit) {
        super(id, name, address, latitude, longitude, rating, totalReviews, description, dateAdded, imageUrl);
        this.activityType = activityType;
        this.hasFreeWifi = hasFreeWifi;
        this.hasPowerSockets = hasPowerSockets;
        this.bestTimeToVisit = bestTimeToVisit;
    }

    @Override
    public String getPlaceType() {
        return "Hangout Spot";
    }

    /**
     * Calculates authenticity score out of 100%.
     * Hangout spots get high scores if amenities (WiFi, Plugs) match student study needs.
     */
    @Override
    public double calculateAuthenticityScore() {
        double ratingFactor = (this.rating / 5.0) * 60.0;
        double amenityFactor = (hasFreeWifi ? 20.0 : 0.0) + (hasPowerSockets ? 20.0 : 0.0);
        return Math.min(100.0, Math.round((ratingFactor + amenityFactor) * 10.0) / 10.0);
    }

    @Override
    public String getSpecificAttributeSummary() {
        return "Activity: " + activityType + " | Free WiFi: " + (hasFreeWifi ? "Yes" : "No")
                + " | Power Sockets: " + (hasPowerSockets ? "Available" : "None")
                + " | Best Time: " + bestTimeToVisit;
    }

    @Override
    public String toFileString() {
        // Format: HAN|id|name|address|lat|lng|rating|reviews|desc|date|imageUrl|activityType|hasFreeWifi|hasPowerSockets|bestTimeToVisit
        return "HAN|" + id + "|" + name + "|" + address + "|" + latitude + "|" + longitude + "|"
                + rating + "|" + totalReviews + "|" + description + "|" + dateAdded + "|" + imageUrl + "|"
                + activityType + "|" + hasFreeWifi + "|" + hasPowerSockets + "|" + bestTimeToVisit;
    }

    @Override
    public String toJson() {
        return "{"
                + "\"id\":\"" + escapeJson(id) + "\","
                + "\"type\":\"" + getPlaceType() + "\","
                + "\"categoryCode\":\"HAN\","
                + "\"name\":\"" + escapeJson(name) + "\","
                + "\"address\":\"" + escapeJson(address) + "\","
                + "\"latitude\":" + latitude + ","
                + "\"longitude\":" + longitude + ","
                + "\"rating\":" + rating + ","
                + "\"totalReviews\":" + totalReviews + ","
                + "\"description\":\"" + escapeJson(description) + "\","
                + "\"dateAdded\":\"" + escapeJson(dateAdded) + "\","
                + "\"imageUrl\":\"" + escapeJson(imageUrl) + "\","
                + "\"activityType\":\"" + escapeJson(activityType) + "\","
                + "\"hasFreeWifi\":" + hasFreeWifi + ","
                + "\"hasPowerSockets\":" + hasPowerSockets + ","
                + "\"bestTimeToVisit\":\"" + escapeJson(bestTimeToVisit) + "\","
                + "\"authenticityScore\":" + calculateAuthenticityScore()
                + "}";
    }

    private String escapeJson(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "");
    }

    public String getActivityType() { return activityType; }
    public boolean isHasFreeWifi() { return hasFreeWifi; }
    public boolean isHasPowerSockets() { return hasPowerSockets; }
    public String getBestTimeToVisit() { return bestTimeToVisit; }
}
