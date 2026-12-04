package exceptions;

/**
 * Thrown when attempting to register a place that already exists (duplicate ID or exact duplicate name/location).
 */
public class DuplicatePlaceException extends Exception {
    public DuplicatePlaceException(String message) {
        super(message);
    }
}
