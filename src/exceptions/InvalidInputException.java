package exceptions;

/**
 * Custom Exception thrown when a user provides blank or invalid input fields
 * (e.g., empty place name, missing address, or invalid coordinates).
 */
public class InvalidInputException extends Exception {
    public InvalidInputException(String message) {
        super(message);
    }
}
