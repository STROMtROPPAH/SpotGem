package models;

/**
 * Abstract parent class representing a system user.
 * Demonstrates inheritance & polymorphism alongside the Place hierarchy.
 */
public abstract class User {
    protected String username;
    protected String password;
    protected String fullName;
    protected String email;
    protected String joinedDate;

    public User(String username, String password, String fullName, String email, String joinedDate) {
        this.username = username;
        this.password = password;
        this.fullName = fullName;
        this.email = email;
        this.joinedDate = joinedDate;
    }

    // Polymorphic methods overridden by subclasses
    public abstract String getRoleTitle();
    public abstract boolean canVerifyHiddenGems();
    public abstract boolean canModerateReviews();
    public abstract String toFileString();
    public abstract String toJson();

    protected String escapeJson(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "");
    }

    public String getUsername() { return username; }
    public String getPassword() { return password; }
    public String getFullName() { return fullName; }
    public String getEmail() { return email; }
    public String getJoinedDate() { return joinedDate; }

    public boolean checkPassword(String inputPassword) {
        return this.password != null && this.password.equals(inputPassword);
    }
}
