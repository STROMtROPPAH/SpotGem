package exceptions;

/**
 * Custom Exception thrown when the AI service encounters an error
 * (e.g. missing API key in config.txt, network failure, or invalid response).
 * Fulfills the FOP Hackathon Week 1-10 Custom Exception requirement.
 */
public class AIServiceException extends Exception {
    public AIServiceException(String message) {
        super(message);
    }

    public AIServiceException(String message, Throwable cause) {
        super(message, cause);
    }
}
