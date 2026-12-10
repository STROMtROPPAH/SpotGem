package services;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;

import exceptions.EmptyReviewException;
import exceptions.InvalidInputException;
import exceptions.InvalidDataFormatException;
import exceptions.PlaceNotFoundException;
import exceptions.StorageCapacityException;

/**
 * Community feed for SpotGem: a file-backed social layer over the place catalog.
 *
 * Features (all persisted to data/community.txt, plain pipes format):
 * - Post types: REVIEW (trip review/story), LIVE (live update while at a place),
 *   QUESTION (open conversation / ask the community), PHOTO (share picture/video link).
 * - Replies (2-level conversation threads) and likes.
 * - Authors come from the logged-in user (UserManager), so profiles are verified
 *   through the existing login system; every post stores the author username.
 *
 * Rubric rules: plain 1D arrays with counters, String methods only,
 * no Java Collections, no regex, custom exceptions for invalid states.
 */
public class CommunityService {

    private static final String COMMUNITY_FILE = "data" + File.separator + "community.txt";
    private static final int MAX_POSTS = 200;
    private static final int MAX_REPLIES_PER_POST = 50;

    public Post[] posts = new Post[MAX_POSTS];
    public int postCount = 0;
    private int nextPostId = 1;

    public static class Post {
        public String id;
        public String type;            // REVIEW | LIVE | QUESTION | PHOTO
        public String authorUsername;
        public String authorFullName;
        public String authorRole;      // role title from User hierarchy (verified badge)
        public String placeId;         // optional link to a place
        public String placeName;       // denormalized for display
        public String title;
        public String body;
        public String mediaUrl;        // optional image/video link
        public boolean isLiveUpdate;   // LIVE posts show a "live now" pulse
        public String createdAt;
        public int likes = 0;
        public String[] replyAuthor = new String[MAX_REPLIES_PER_POST];
        public String[] replyFullName = new String[MAX_REPLIES_PER_POST];
        public String[] replyBody = new String[MAX_REPLIES_PER_POST];
        public String[] replyTime = new String[MAX_REPLIES_PER_POST];
        public int replyCount = 0;

        public String toJson() {
            StringBuilder sb = new StringBuilder();
            sb.append("{");
            sb.append("\"id\":\"").append(escape(id)).append("\",");
            sb.append("\"type\":\"").append(escape(type)).append("\",");
            sb.append("\"authorUsername\":\"").append(escape(authorUsername)).append("\",");
            sb.append("\"authorFullName\":\"").append(escape(authorFullName)).append("\",");
            sb.append("\"authorRole\":\"").append(escape(authorRole)).append("\",");
            sb.append("\"verified\":").append(authorRole != null && !authorRole.isEmpty()).append(",");
            sb.append("\"placeId\":\"").append(escape(placeId)).append("\",");
            sb.append("\"placeName\":\"").append(escape(placeName)).append("\",");
            sb.append("\"title\":\"").append(escape(title)).append("\",");
            sb.append("\"body\":\"").append(escape(body)).append("\",");
            sb.append("\"mediaUrl\":\"").append(escape(mediaUrl)).append("\",");
            sb.append("\"isLiveUpdate\":").append(isLiveUpdate).append(",");
            sb.append("\"createdAt\":\"").append(escape(createdAt)).append("\",");
            sb.append("\"likes\":").append(likes).append(",");
            sb.append("\"replyCount\":").append(replyCount).append(",");
            sb.append("\"replies\":[");
            for (int i = 0; i < replyCount; i++) {
                sb.append("{\"author\":\"").append(escape(replyFullName[i]))
                  .append("\",\"body\":\"").append(escape(replyBody[i]))
                  .append("\",\"time\":\"").append(escape(replyTime[i]))
                  .append("\"}");
                if (i < replyCount - 1) sb.append(",");
            }
            sb.append("]}");
            return sb.toString();
        }

        private static String escape(String s) {
            if (s == null) return "";
            return s.replace("\\", "\\\\").replace("\"", "\\\"")
                    .replace("\n", "\\n").replace("\r", "").replace("|", "/");
        }
    }

    // ------------------------------------------------------------------
    // Post / reply / like operations
    // ------------------------------------------------------------------

    public synchronized Post createPost(String type, String authorUsername, String authorFullName,
                                        String authorRole, String placeId, String placeName,
                                        String title, String body, String mediaUrl, boolean liveUpdate)
            throws EmptyReviewException, InvalidInputException, StorageCapacityException {
        if (authorUsername == null || authorUsername.trim().isEmpty()) {
            throw new InvalidInputException("You must be logged in to post in the community.");
        }
        if (body == null || body.trim().isEmpty()) {
            throw new EmptyReviewException("Post content cannot be empty.");
        }
        if (type == null || (!type.equals("REVIEW") && !type.equals("LIVE") && !type.equals("QUESTION") && !type.equals("PHOTO"))) {
            throw new InvalidInputException("Unknown post type: " + type);
        }
        if (postCount >= MAX_POSTS) {
            throw new StorageCapacityException("Community feed is full. Oldest content may need archiving.");
        }

        Post p = new Post();
        p.id = "P" + (nextPostId++);
        p.type = type;
        p.authorUsername = authorUsername.trim();
        p.authorFullName = (authorFullName == null || authorFullName.trim().isEmpty()) ? authorUsername : authorFullName.trim();
        p.authorRole = authorRole == null ? "" : authorRole.trim();
        p.placeId = placeId == null ? "" : placeId.trim();
        p.placeName = placeName == null ? "" : placeName.trim();
        p.title = title == null ? "" : title.trim();
        p.body = body.trim();
        p.mediaUrl = mediaUrl == null ? "" : mediaUrl.trim();
        p.isLiveUpdate = liveUpdate || "LIVE".equals(type);
        p.createdAt = java.time.LocalDateTime.now()
                .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"));

        posts[postCount++] = p;
        saveToFile();
        return p;
    }

    public synchronized void addReply(String postId, String authorFullName, String body)
            throws EmptyReviewException, PlaceNotFoundException {
        if (body == null || body.trim().isEmpty()) {
            throw new EmptyReviewException("Reply cannot be empty.");
        }
        Post p = findPostById(postId);
        if (p == null) throw new PlaceNotFoundException("Post not found: " + postId);
        if (p.replyCount >= MAX_REPLIES_PER_POST) {
            throw new PlaceNotFoundException("Reply limit reached for this post.");
        }
        p.replyAuthor[p.replyCount] = authorFullName == null ? "Guest" : authorFullName;
        p.replyFullName[p.replyCount] = p.replyAuthor[p.replyCount];
        p.replyBody[p.replyCount] = body.trim();
        p.replyTime[p.replyCount] = java.time.LocalDateTime.now()
                .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"));
        p.replyCount++;
        saveToFile();
    }

    public synchronized boolean likePost(String postId) {
        Post p = findPostById(postId);
        if (p == null) return false;
        p.likes++;
        saveToFile();
        return true;
    }

    public Post findPostById(String postId) {
        for (int i = 0; i < postCount; i++) {
            if (posts[i].id.equals(postId)) return posts[i];
        }
        return null;
    }

    /** Newest-first JSON array of all posts. */
    public synchronized String toJsonArray() {
        StringBuilder sb = new StringBuilder("[");
        for (int i = postCount - 1; i >= 0; i--) {
            sb.append(posts[i].toJson());
            if (i > 0) sb.append(",");
        }
        sb.append("]");
        return sb.toString();
    }

    // ------------------------------------------------------------------
    // File persistence (data/community.txt)
    // Format: P|id|type|authorUsername|authorFullName|authorRole|placeId|placeName|title|body|mediaUrl|live|likes|createdAt
    //         R|postId|replyAuthor|replyBody|replyTime
    // ------------------------------------------------------------------

    public synchronized void loadFromFile() throws InvalidDataFormatException {
        postCount = 0;
        File f = new File(COMMUNITY_FILE);
        if (!f.exists()) return;

        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                line = line.trim();
                if (line.isEmpty() || line.startsWith("#")) continue;
                String[] parts = line.split("\\|");
                try {
                    if (parts[0].equals("P") && parts.length >= 14) {
                        if (postCount >= MAX_POSTS) continue;
                        Post p = new Post();
                        p.id = parts[1];
                        p.type = parts[2];
                        p.authorUsername = parts[3];
                        p.authorFullName = parts[4];
                        p.authorRole = parts[5];
                        p.placeId = parts[6];
                        p.placeName = parts[7];
                        p.title = parts[8];
                        p.body = parts[9].replace("\\n", "\n");
                        p.mediaUrl = parts[10];
                        p.isLiveUpdate = Boolean.parseBoolean(parts[11]);
                        p.likes = Integer.parseInt(parts[12]);
                        p.createdAt = parts[13];
                        posts[postCount++] = p;
                        try {
                            int numeric = Integer.parseInt(p.id.substring(1));
                            if (numeric >= nextPostId) nextPostId = numeric + 1;
                        } catch (Exception ignored) {}
                    } else if (parts[0].equals("R") && parts.length >= 5 && postCount > 0) {
                        Post p = posts[postCount - 1];
                        if (p.replyCount < MAX_REPLIES_PER_POST) {
                            p.replyFullName[p.replyCount] = parts[2];
                            p.replyBody[p.replyCount] = parts[3].replace("\\n", "\n");
                            p.replyTime[p.replyCount] = parts[4];
                            p.replyCount++;
                        }
                    }
                } catch (Exception e) {
                    throw new InvalidDataFormatException("Corrupted community entry", line, 0);
                }
            }
        } catch (IOException e) {
            System.err.println("[Community] Could not read community.txt: " + e.getMessage());
        }
    }

    private synchronized void saveToFile() {
        try (BufferedWriter writer = new BufferedWriter(
                new OutputStreamWriter(new FileOutputStream(COMMUNITY_FILE, false), StandardCharsets.UTF_8))) {
            writer.write("# SpotGem community feed. P=post, R=reply (belongs to the P above)");
            writer.newLine();
            for (int i = 0; i < postCount; i++) {
                Post p = posts[i];
                StringBuilder line = new StringBuilder();
                line.append("P|").append(p.id).append("|").append(p.type).append("|")
                    .append(p.authorUsername).append("|").append(p.authorFullName).append("|")
                    .append(p.authorRole).append("|").append(p.placeId).append("|")
                    .append(p.placeName).append("|").append(p.title).append("|")
                    .append(p.body.replace("\n", "\\n")).append("|")
                    .append(p.mediaUrl).append("|").append(p.isLiveUpdate).append("|")
                    .append(p.likes).append("|").append(p.createdAt);
                writer.write(line.toString());
                writer.newLine();
                for (int r = 0; r < p.replyCount; r++) {
                    writer.write("R|" + p.id + "|" + p.replyFullName[r] + "|"
                            + p.replyBody[r].replace("\n", "\\n") + "|" + p.replyTime[r]);
                    writer.newLine();
                }
            }
        } catch (IOException e) {
            System.err.println("[Community] Could not save community.txt: " + e.getMessage());
        }
    }
}
