package exceptions;

/**
 * Thrown when a review is submitted with blank content or empty author.
 */
public class EmptyReviewException extends Exception {
    public EmptyReviewException(String message) {
        super(message);
    }
}
