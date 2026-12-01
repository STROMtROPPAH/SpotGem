package models;

/**
 * Subclass representing food stalls, kopitiams, cafes, and restaurants.
 * Extends Place and overrides polymorphic methods.
 */
public class EateryPlace extends Place {
    private String cuisineType;
    private String priceRange; // "$", "$$", "$$$"
    private boolean isHalal;
    private String signatureDish;

    public EateryPlace(String id, String name, String address, double latitude, double longitude,
                       double rating, int totalReviews, String description, String dateAdded, String imageUrl,
                       String cuisineType, String priceRange, boolean isHalal, String signatureDish) {
        super(id, name, address, latitude, longitude, rating, totalReviews, description, dateAdded, imageUrl);
        this.cuisineType = cuisineType;
        this.priceRange = priceRange;
        this.isHalal = isHalal;
        this.signatureDish = signatureDish;
    }

    @Override
    public String getPlaceType() {
        return "Food & Cafe";
    }

    /**
     * Calculates authenticity score out of 100%.
     * Eateries with budget-friendly pricing ($ or $$) and consistent rating score higher.
     */
    @Override
    public double calculateAuthenticityScore() {
        double ratingFactor = (this.rating / 5.0) * 70.0;
        double valueFactor = "$".equals(priceRange) ? 30.0 : ("$$".equals(priceRange) ? 20.0 : 10.0);
        return Math.min(100.0, Math.round((ratingFactor + valueFactor) * 10.0) / 10.0);
    }

    @Override
    public String getSpecificAttributeSummary() {
        return "Cuisine: " + cuisineType + " | Price: " + priceRange + " | Halal: " + (isHalal ? "Yes" : "No") + " | Must-Try: " + signatureDish;
    }

    @Override
    public String toFileString() {
        // Format: EAT|id|name|address|lat|lng|rating|reviews|desc|date|imageUrl|cuisineType|priceRange|isHalal|signatureDish
        return "EAT|" + id + "|" + name + "|" + address + "|" + latitude + "|" + longitude + "|"
                + rating + "|" + totalReviews + "|" + description + "|" + dateAdded + "|" + imageUrl + "|"
                + cuisineType + "|" + priceRange + "|" + isHalal + "|" + signatureDish;
    }

    @Override
    public String toJson() {
        return "{"
                + "\"id\":\"" + escapeJson(id) + "\","
                + "\"type\":\"" + getPlaceType() + "\","
                + "\"categoryCode\":\"EAT\","
                + "\"name\":\"" + escapeJson(name) + "\","
                + "\"address\":\"" + escapeJson(address) + "\","
                + "\"latitude\":" + latitude + ","
                + "\"longitude\":" + longitude + ","
                + "\"rating\":" + rating + ","
                + "\"totalReviews\":" + totalReviews + ","
                + "\"description\":\"" + escapeJson(description) + "\","
                + "\"dateAdded\":\"" + escapeJson(dateAdded) + "\","
                + "\"imageUrl\":\"" + escapeJson(imageUrl) + "\","
                + "\"cuisineType\":\"" + escapeJson(cuisineType) + "\","
                + "\"priceRange\":\"" + escapeJson(priceRange) + "\","
                + "\"isHalal\":" + isHalal + ","
                + "\"signatureDish\":\"" + escapeJson(signatureDish) + "\","
                + "\"authenticityScore\":" + calculateAuthenticityScore()
                + "}";
    }

    private String escapeJson(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "");
    }

    public String getCuisineType() { return cuisineType; }
    public String getPriceRange() { return priceRange; }
    public boolean isHalal() { return isHalal; }
    public String getSignatureDish() { return signatureDish; }
}
