package models;

/**
 * Administrator role with permissions to verify hidden gems and moderate flagged reviews.
 */
public class GemSpotterAdmin extends User {
    private String adminBadgeId;

    public GemSpotterAdmin(String username, String password, String fullName, String email, String joinedDate, String adminBadgeId) {
        super(username, password, fullName, email, joinedDate);
        this.adminBadgeId = adminBadgeId;
    }

    @Override
    public String getRoleTitle() {
        return "SpotGem Admin / Moderator";
    }

    @Override
    public boolean canVerifyHiddenGems() {
        return true;
    }

    @Override
    public boolean canModerateReviews() {
        return true;
    }

    @Override
    public String toFileString() {
        return "ADMIN|" + username + "|" + password + "|" + fullName + "|" + email + "|" + joinedDate + "|" + adminBadgeId;
    }

    @Override
    public String toJson() {
        return "{"
                + "\"role\":\"ADMIN\","
                + "\"roleTitle\":\"" + escapeJson(getRoleTitle()) + "\","
                + "\"username\":\"" + escapeJson(username) + "\","
                + "\"fullName\":\"" + escapeJson(fullName) + "\","
                + "\"email\":\"" + escapeJson(email) + "\","
                + "\"joinedDate\":\"" + escapeJson(joinedDate) + "\","
                + "\"adminBadgeId\":\"" + escapeJson(adminBadgeId) + "\","
                + "\"canVerifyHiddenGems\":" + canVerifyHiddenGems() + ","
                + "\"canModerateReviews\":" + canModerateReviews()
                + "}";
    }

    public String getAdminBadgeId() { return adminBadgeId; }
}
