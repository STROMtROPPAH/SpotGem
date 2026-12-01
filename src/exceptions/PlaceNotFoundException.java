package exceptions;

/**
 * Thrown when a place with the specified ID or criteria is not found in the array.
 */
public class PlaceNotFoundException extends Exception {
    public PlaceNotFoundException(String message) {
        super(message);
    }
}
