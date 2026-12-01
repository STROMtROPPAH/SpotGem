package models;

/**
 * Standard user role (Student / Local Explorer).
 * Can discover places, submit honest reviews, and run AI Hype analysis.
 */
public class CommunityMember extends User {
    private int spotsContributed;

    public CommunityMember(String username, String password, String fullName, String email, String joinedDate, int spotsContributed) {
        super(username, password, fullName, email, joinedDate);
        this.spotsContributed = spotsContributed;
    }

    @Override
    public String getRoleTitle() {
        return "Community Member";
    }

    @Override
    public boolean canVerifyHiddenGems() {
        return false;
    }

    @Override
    public boolean canModerateReviews() {
        return false;
    }

    @Override
    public String toFileString() {
        return "MEMBER|" + username + "|" + password + "|" + fullName + "|" + email + "|" + joinedDate + "|" + spotsContributed;
    }

    @Override
    public String toJson() {
        return "{"
                + "\"role\":\"MEMBER\","
                + "\"roleTitle\":\"" + escapeJson(getRoleTitle()) + "\","
                + "\"username\":\"" + escapeJson(username) + "\","
                + "\"fullName\":\"" + escapeJson(fullName) + "\","
                + "\"email\":\"" + escapeJson(email) + "\","
                + "\"joinedDate\":\"" + escapeJson(joinedDate) + "\","
                + "\"spotsContributed\":" + spotsContributed + ","
                + "\"canVerifyHiddenGems\":" + canVerifyHiddenGems() + ","
                + "\"canModerateReviews\":" + canModerateReviews()
                + "}";
    }

    public int getSpotsContributed() { return spotsContributed; }
    public void incrementSpotsContributed() { this.spotsContributed++; }
}
