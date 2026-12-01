package models;

/**
 * Abstract parent class representing a physical location.
 * Demonstrates inheritance and polymorphism in the SpotGem system.
 */
public abstract class Place {
    protected String id;
    protected String name;
    protected String address;
    protected double latitude;
    protected double longitude;
    protected double rating;
    protected int totalReviews;
    protected String description;
    protected String dateAdded;
    protected String imageUrl;

    public Place(String id, String name, String address, double latitude, double longitude,
                 double rating, int totalReviews, String description, String dateAdded, String imageUrl) {
        this.id = id;
        this.name = name;
        this.address = address;
        this.latitude = latitude;
        this.longitude = longitude;
        this.rating = rating;
        this.totalReviews = totalReviews;
        this.description = description;
        this.dateAdded = dateAdded;
        this.imageUrl = imageUrl;
    }

    // Abstract methods to be overridden by subclasses (Polymorphism)
    public abstract String getPlaceType();
    public abstract double calculateAuthenticityScore();
    public abstract String getSpecificAttributeSummary();
    public abstract String toFileString();
    public abstract String toJson();

    // Concrete shared methods
    public void addReviewRating(double newRating) {
        double currentTotal = this.rating * this.totalReviews;
        this.totalReviews++;
        this.rating = Math.round(((currentTotal + newRating) / this.totalReviews) * 10.0) / 10.0;
    }

    public String getId() { return id; }
    public String getName() { return name; }
    public String getAddress() { return address; }
    public double getLatitude() { return latitude; }
    public double getLongitude() { return longitude; }
    public double getRating() { return rating; }
    public int getTotalReviews() { return totalReviews; }
    public String getDescription() { return description; }
    public String getDateAdded() { return dateAdded; }
    public String getImageUrl() { return imageUrl; }

    public void setRating(double rating) { this.rating = rating; }
    public void setTotalReviews(int totalReviews) { this.totalReviews = totalReviews; }

    @Override
    public String toString() {
        return "[" + getPlaceType() + "] " + name + " (" + address + ") - Rating: " + rating + "/5 (" + totalReviews + " reviews)";
    }
}
