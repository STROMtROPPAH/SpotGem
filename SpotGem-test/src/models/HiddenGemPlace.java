package models;

/**
 * Subclass representing a hidden gem discovered and shared by community members.
 * Extends the abstract Place class and overrides polymorphic methods.
 */
public class HiddenGemPlace extends Place {
    private String discoveredBy;
    private int obscurityLevel; // 1 to 10 (10 = rarest, completely hidden from commercial tourists)
    private String secretVibe;

    public HiddenGemPlace(String id, String name, String address, double latitude, double longitude,
                          double rating, int totalReviews, String description, String dateAdded, String imageUrl,
                          String discoveredBy, int obscurityLevel, String secretVibe) {
        super(id, name, address, latitude, longitude, rating, totalReviews, description, dateAdded, imageUrl);
        this.discoveredBy = discoveredBy;
        this.obscurityLevel = obscurityLevel;
        this.secretVibe = secretVibe;
    }

    @Override
    public String getPlaceType() {
        return "Hidden Gem";
    }

    /**
     * Calculates authenticity score out of 100%.
     * Hidden gems score higher if their obscurity is high and rating is organic.
     */
    @Override
    public double calculateAuthenticityScore() {
        double base = (this.rating / 5.0) * 60.0;
        double obscurityBonus = (this.obscurityLevel / 10.0) * 40.0;
        return Math.min(100.0, Math.round((base + obscurityBonus) * 10.0) / 10.0);
    }

    @Override
    public String getSpecificAttributeSummary() {
        return "Discovered by: " + discoveredBy + " | Obscurity: " + obscurityLevel + "/10 | Vibe: " + secretVibe;
    }

    @Override
    public String toFileString() {
        // Format: GEM|id|name|address|lat|lng|rating|reviews|desc|date|imageUrl|discoveredBy|obscurityLevel|secretVibe
        return "GEM|" + id + "|" + name + "|" + address + "|" + latitude + "|" + longitude + "|"
                + rating + "|" + totalReviews + "|" + description + "|" + dateAdded + "|" + imageUrl + "|"
                + discoveredBy + "|" + obscurityLevel + "|" + secretVibe;
    }

    @Override
    public String toJson() {
        return "{"
                + "\"id\":\"" + escapeJson(id) + "\","
                + "\"type\":\"" + getPlaceType() + "\","
                + "\"categoryCode\":\"GEM\","
                + "\"name\":\"" + escapeJson(name) + "\","
                + "\"address\":\"" + escapeJson(address) + "\","
                + "\"latitude\":" + latitude + ","
                + "\"longitude\":" + longitude + ","
                + "\"rating\":" + rating + ","
                + "\"totalReviews\":" + totalReviews + ","
                + "\"description\":\"" + escapeJson(description) + "\","
                + "\"dateAdded\":\"" + escapeJson(dateAdded) + "\","
                + "\"imageUrl\":\"" + escapeJson(imageUrl) + "\","
                + "\"discoveredBy\":\"" + escapeJson(discoveredBy) + "\","
                + "\"obscurityLevel\":" + obscurityLevel + ","
                + "\"secretVibe\":\"" + escapeJson(secretVibe) + "\","
                + "\"authenticityScore\":" + calculateAuthenticityScore()
                + "}";
    }

    private String escapeJson(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "");
    }

    public String getDiscoveredBy() { return discoveredBy; }
    public int getObscurityLevel() { return obscurityLevel; }
    public String getSecretVibe() { return secretVibe; }
}
