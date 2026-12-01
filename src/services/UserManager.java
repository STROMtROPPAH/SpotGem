package services;

import exceptions.InvalidInputException;
import exceptions.LoginFailedException;
import exceptions.StorageCapacityException;
import models.User;

/**
 * Manages registered users using PLAIN JAVA ARRAYS ONLY.
 * Strictly avoids java.util Collections (no ArrayList, no HashMap).
 */
public class UserManager {
    private static final int INITIAL_CAPACITY = 30;
    private static final int MAX_CAPACITY = 500;

    private User[] users;
    private int userCount;

    public UserManager() {
        this.users = new User[INITIAL_CAPACITY];
        this.userCount = 0;
    }

    /**
     * Registers a new user into the plain array.
     * Enforces unique username and non-empty password/name rules.
     */
    public synchronized void addUser(User user) throws InvalidInputException, StorageCapacityException {
        if (user == null || user.getUsername() == null || user.getUsername().trim().isEmpty()) {
            throw new InvalidInputException("Username cannot be blank.");
        }
        if (user.getPassword() == null || user.getPassword().trim().isEmpty()) {
            throw new InvalidInputException("Password cannot be blank.");
        }

        // Loop to prevent duplicate usernames
        for (int i = 0; i < userCount; i++) {
            if (users[i].getUsername().equalsIgnoreCase(user.getUsername().trim())) {
                throw new InvalidInputException("Username already exists: " + user.getUsername());
            }
        }

        // Expand plain array if full
        if (userCount >= users.length) {
            if (users.length >= MAX_CAPACITY) {
                throw new StorageCapacityException("Maximum capacity of " + MAX_CAPACITY + " users reached.");
            }
            int newCap = Math.min(users.length * 2, MAX_CAPACITY);
            User[] expanded = new User[newCap];
            System.arraycopy(users, 0, expanded, 0, userCount);
            users = expanded;
        }

        users[userCount++] = user;
    }

    /**
     * Authenticates a user by scanning the plain array.
     * Throws LoginFailedException if username/password does not match.
     */
    public User authenticate(String username, String password) throws LoginFailedException {
        if (username == null || username.trim().isEmpty() || password == null || password.isEmpty()) {
            throw new LoginFailedException("Username and password are required.");
        }

        for (int i = 0; i < userCount; i++) {
            if (users[i].getUsername().equalsIgnoreCase(username.trim()) && users[i].checkPassword(password)) {
                return users[i];
            }
        }
        throw new LoginFailedException("Invalid username or password for user: " + username);
    }

    /**
     * Looks up a user by username in the plain array.
     */
    public User findByUsername(String username) {
        if (username == null) return null;
        for (int i = 0; i < userCount; i++) {
            if (users[i].getUsername().equalsIgnoreCase(username.trim())) {
                return users[i];
            }
        }
        return null;
    }

    public User[] getAllUsers() {
        User[] copy = new User[userCount];
        System.arraycopy(users, 0, copy, 0, userCount);
        return copy;
    }

    public int getUserCount() {
        return userCount;
    }

    public void clear() {
        for (int i = 0; i < userCount; i++) {
            users[i] = null;
        }
        userCount = 0;
    }
}
