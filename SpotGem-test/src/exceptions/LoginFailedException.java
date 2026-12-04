package exceptions;

/**
 * Custom Exception thrown when login credentials do not match any registered user
 * in UserManager / data/users.txt.
 */
public class LoginFailedException extends Exception {
    public LoginFailedException(String message) {
        super(message);
    }
}
