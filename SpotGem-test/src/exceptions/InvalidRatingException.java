package exceptions;

/**
 * Thrown when a review rating is outside the valid range [1.0, 5.0].
 */
public class InvalidRatingException extends Exception {
    private final double attemptedRating;

    public InvalidRatingException(double attemptedRating) {
        super("Invalid rating: " + attemptedRating + ". Ratings must be between 1.0 and 5.0.");
        this.attemptedRating = attemptedRating;
    }

    public double getAttemptedRating() {
        return attemptedRating;
    }
}
