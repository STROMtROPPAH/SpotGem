package exceptions;

/**
 * Thrown when maximum allowed items in a fixed array buffer is exceeded.
 */
public class StorageCapacityException extends Exception {
    public StorageCapacityException(String message) {
        super(message);
    }
}
