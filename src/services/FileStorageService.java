package services;

import exceptions.DuplicatePlaceException;
import exceptions.InvalidDataFormatException;
import exceptions.InvalidInputException;
import exceptions.StorageCapacityException;
import models.*;

import java.io.*;

/**
 * Handles persistent File I/O for text files (data/places.txt, data/reviews.txt, data/users.txt).
 * Restores state on application launch.
 */
public class FileStorageService {
    private final String dataDir;
    private final String placesFilePath;
    private final String reviewsFilePath;
    private final String usersFilePath;

    public FileStorageService(String dataDir) {
        this.dataDir = dataDir;
        this.placesFilePath = dataDir + File.separator + "places.txt";
        this.reviewsFilePath = dataDir + File.separator + "reviews.txt";
        this.usersFilePath = dataDir + File.separator + "users.txt";

        File folder = new File(dataDir);
        if (!folder.exists()) {
            folder.mkdirs();
        }
    }

    /**
     * Saves all places from PlaceManager into data/places.txt
     */
    public synchronized void savePlaces(PlaceManager placeManager) throws IOException {
        Place[] places = placeManager.getAllPlaces();
        try (PrintWriter writer = new PrintWriter(new BufferedWriter(new FileWriter(placesFilePath)))) {
            for (int i = 0; i < places.length; i++) {
                writer.println(places[i].toFileString());
            }
        }
    }

    /**
     * Loads places from data/places.txt into PlaceManager.
     * Throws or handles InvalidDataFormatException if tokens are missing.
     */
    public synchronized void loadPlaces(PlaceManager placeManager) throws IOException, InvalidDataFormatException {
        File file = new File(placesFilePath);
        if (!file.exists()) {
            createDefaultPlacesFile();
        }

        placeManager.clear();
        int lineNumber = 0;

        try (BufferedReader reader = new BufferedReader(new FileReader(file))) {
            String line;
            while ((line = reader.readLine()) != null) {
                lineNumber++;
                line = line.trim();
                if (line.isEmpty() || line.startsWith("#")) {
                    continue;
                }

                String[] parts = splitFields(line);
                if (parts.length < 12) {
                    throw new InvalidDataFormatException("Corrupted line: insufficient fields", line, lineNumber);
                }

                String typeTag = parts[0];
                String id = parts[1];
                String name = parts[2];
                String address = parts[3];
                double lat = Double.parseDouble(parts[4]);
                double lng = Double.parseDouble(parts[5]);
                double rating = Double.parseDouble(parts[6]);
                int totalReviews = Integer.parseInt(parts[7]);
                String description = parts[8];
                String dateAdded = parts[9];
                String imageUrl = parts[10];

                Place place;
                if ("GEM".equalsIgnoreCase(typeTag)) {
                    if (parts.length < 14) {
                        throw new InvalidDataFormatException("Missing Hidden Gem specific fields", line, lineNumber);
                    }
                    String discoveredBy = parts[11];
                    int obscurity = Integer.parseInt(parts[12]);
                    String secretVibe = parts[13];
                    place = new HiddenGemPlace(id, name, address, lat, lng, rating, totalReviews, description, dateAdded, imageUrl, discoveredBy, obscurity, secretVibe);
                } else if ("EAT".equalsIgnoreCase(typeTag)) {
                    if (parts.length < 15) {
                        throw new InvalidDataFormatException("Missing Eatery specific fields", line, lineNumber);
                    }
                    String cuisine = parts[11];
                    String priceRange = parts[12];
                    boolean isHalal = Boolean.parseBoolean(parts[13]);
                    String signatureDish = parts[14];
                    place = new EateryPlace(id, name, address, lat, lng, rating, totalReviews, description, dateAdded, imageUrl, cuisine, priceRange, isHalal, signatureDish);
                } else if ("HAN".equalsIgnoreCase(typeTag)) {
                    if (parts.length < 15) {
                        throw new InvalidDataFormatException("Missing Hangout specific fields", line, lineNumber);
                    }
                    String activity = parts[11];
                    boolean wifi = Boolean.parseBoolean(parts[12]);
                    boolean sockets = Boolean.parseBoolean(parts[13]);
                    String bestTime = parts[14];
                    place = new HangoutSpot(id, name, address, lat, lng, rating, totalReviews, description, dateAdded, imageUrl, activity, wifi, sockets, bestTime);
                } else {
                    throw new InvalidDataFormatException("Unknown place type tag: " + typeTag, line, lineNumber);
                }

                try {
                    placeManager.addPlace(place);
                } catch (DuplicatePlaceException | StorageCapacityException | InvalidInputException e) {
                    System.err.println("Warning loading place at line " + lineNumber + ": " + e.getMessage());
                }
            }
        }
    }

    /**
     * Saves all reviews into data/reviews.txt
     */
    public synchronized void saveReviews(ReviewManager reviewManager) throws IOException {
        Review[] reviews = reviewManager.getAllReviews();
        try (PrintWriter writer = new PrintWriter(new BufferedWriter(new FileWriter(reviewsFilePath)))) {
            for (int i = 0; i < reviews.length; i++) {
                writer.println(reviews[i].toFileString());
            }
        }
    }

    /**
     * Loads reviews from data/reviews.txt into ReviewManager
     */
    public synchronized void loadReviews(ReviewManager reviewManager) throws IOException, InvalidDataFormatException {
        File file = new File(reviewsFilePath);
        if (!file.exists()) {
            createDefaultReviewsFile();
        }

        reviewManager.clear();
        int lineNumber = 0;

        try (BufferedReader reader = new BufferedReader(new FileReader(file))) {
            String line;
            while ((line = reader.readLine()) != null) {
                lineNumber++;
                line = line.trim();
                if (line.isEmpty() || line.startsWith("#")) {
                    continue;
                }

                String[] parts = splitFields(line);
                if (parts.length < 9) {
                    throw new InvalidDataFormatException("Corrupted review record", line, lineNumber);
                }

                String reviewId = parts[0];
                String placeId = parts[1];
                String reviewerName = parts[2];
                double rating = Double.parseDouble(parts[3]);
                String comment = parts[4];
                String date = parts[5];
                String platform = parts[6];
                String url = parts[7];
                boolean isHype = Boolean.parseBoolean(parts[8]);

                Review review = new Review(reviewId, placeId, reviewerName, rating, comment, date, platform, url, isHype);
                reviewManager.loadReviewDirectly(review);
            }
        }
    }

    /**
     * Saves all users into data/users.txt
     */
    public synchronized void saveUsers(UserManager userManager) throws IOException {
        User[] users = userManager.getAllUsers();
        try (PrintWriter writer = new PrintWriter(new BufferedWriter(new FileWriter(usersFilePath)))) {
            for (int i = 0; i < users.length; i++) {
                writer.println(users[i].toFileString());
            }
        }
    }

    /**
     * Loads users from data/users.txt into UserManager
     */
    public synchronized void loadUsers(UserManager userManager) throws IOException, InvalidDataFormatException {
        File file = new File(usersFilePath);
        if (!file.exists()) {
            createDefaultUsersFile();
        }

        userManager.clear();
        int lineNumber = 0;

        try (BufferedReader reader = new BufferedReader(new FileReader(file))) {
            String line;
            while ((line = reader.readLine()) != null) {
                lineNumber++;
                line = line.trim();
                if (line.isEmpty() || line.startsWith("#")) {
                    continue;
                }

                String[] parts = splitFields(line);
                if (parts.length < 7) {
                    throw new InvalidDataFormatException("Corrupted user record", line, lineNumber);
                }

                String role = parts[0];
                String username = parts[1];
                String password = parts[2];
                String fullName = parts[3];
                String email = parts[4];
                String joinedDate = parts[5];

                User user;
                if ("ADMIN".equalsIgnoreCase(role)) {
                    user = new GemSpotterAdmin(username, password, fullName, email, joinedDate, parts[6]);
                } else {
                    int contributed = Integer.parseInt(parts[6]);
                    user = new CommunityMember(username, password, fullName, email, joinedDate, contributed);
                }

                try {
                    userManager.addUser(user);
                } catch (InvalidInputException | StorageCapacityException e) {
                    System.err.println("Warning loading user at line " + lineNumber + ": " + e.getMessage());
                }
            }
        }
    }

    /** Splits a pipe-delimited record without regular expressions and keeps empty fields. */
    private String[] splitFields(String line) {
        int fieldCount = 1;
        for (int i = 0; i < line.length(); i++) {
            if (line.charAt(i) == '|') fieldCount++;
        }

        String[] fields = new String[fieldCount];
        int fieldIndex = 0;
        int fieldStart = 0;
        for (int i = 0; i < line.length(); i++) {
            if (line.charAt(i) == '|') {
                fields[fieldIndex++] = line.substring(fieldStart, i);
                fieldStart = i + 1;
            }
        }
        fields[fieldIndex] = line.substring(fieldStart);
        return fields;
    }

    private void createDefaultUsersFile() throws IOException {
        try (PrintWriter writer = new PrintWriter(new BufferedWriter(new FileWriter(usersFilePath)))) {
            writer.println("ADMIN|admin|admin123|Dr. SpotGem Moderator|admin@spotgem.um.edu.my|2026-06-01|ADM-001");
            writer.println("MEMBER|fariz_um|fariz123|Fariz Hakim|fariz@siswa.um.edu.my|2026-09-10|3");
            writer.println("MEMBER|aisha_kl|aisha123|Aisha Rahman|aisha@siswa.um.edu.my|2026-09-15|2");
        }
    }

    private void createDefaultPlacesFile() throws IOException {
        try (PrintWriter writer = new PrintWriter(new BufferedWriter(new FileWriter(placesFilePath)))) {
            // Hidden Gems
            writer.println("GEM|GEM-001|The Zhongshan Building Vinyl Attic|Jalan Rotan, Kampung Attap, KL|3.1388|101.6962|4.9|12|An artsy indie compound with underground vinyl records, artisanal coffee, and quiet reading corners.|2026-10-12|https://images.unsplash.com/photo-1514933651103-005eec06c04b?w=600|fariz_um|9|Vintage Retro & Cozy Arts");
            writer.println("GEM|GEM-002|Kedai Kopi Kam Lun Tai Secret Loft|Petaling St, Chinatown, KL|3.1439|101.6974|4.8|8|Hidden retro tea lounge above an old pastry shop. Peaceful sanctuary away from the tourist crowd.|2026-10-28|https://images.unsplash.com/photo-1554118811-1e0d58224f24?w=600|aisha_kl|8|Nostalgic Heritage & Silent Vibes");

            // Eateries
            writer.println("EAT|EAT-001|Warung Mee Tarik Pasar Seni|Jalan Sultan, City Centre, KL|3.1425|101.6970|4.7|35|Hand-pulled fresh noodles and juicy beef dumplings at student-friendly prices.|2026-09-15|https://images.unsplash.com/photo-1569718212165-3a8278d5f624?w=600|Handmade Chinese Muslim|$|true|Braised Beef Lamian");
            writer.println("EAT|EAT-002|Niko Neko Matcha 1.5|Chinatown, Jalan Tun H.S. Lee, KL|3.1451|101.6978|4.3|54|Famous aesthetic artisanal matcha bar. Viral on TikTok; authentic matcha quality though can get crowded.|2026-08-20|https://images.unsplash.com/photo-1536256263959-770b48d82b0a?w=600|Specialty Japanese Matcha|$$|true|Yuri Matcha Latte");

            // Hangout Spots
            writer.println("HAN|HAN-001|Taman Tugu Forest Trail & Deck|Pesiaran Sultan Salahuddin, KL|3.1534|101.6841|4.9|42|Beautiful urban forest with wooden boardwalks, benches, and clean air. Perfect group unwind spot.|2026-07-04|https://images.unsplash.com/photo-1448375240586-882707db888b?w=600|Nature Walk & Unwind|false|false|Weekend Mornings (7:30 AM)");
            writer.println("HAN|HAN-002|Co-Working Commons @ UM Central|Universiti Malaya, Lembah Pantai, KL|3.1189|101.6638|4.8|68|Air-conditioned study lounge with high-speed WiFi, plenty of sockets, and whiteboard cubicles.|2026-06-10|https://images.unsplash.com/photo-1497366216548-37526070297c?w=600|Study & Final Exam Prep|true|true|Late Evenings");
        }
    }

    private void createDefaultReviewsFile() throws IOException {
        try (PrintWriter writer = new PrintWriter(new BufferedWriter(new FileWriter(reviewsFilePath)))) {
            writer.println("REV-001|GEM-001|student_dan|5.0|Super chill place. Barely anyone knows about the upstairs vinyl corner. Perfect for reading.|2026-11-01|Community|N/A|false");
            writer.println("REV-002|EAT-001|mei_ling|4.5|Huge portion for only RM12. Beef was so tender and the broth is authentic!|2026-11-04|Community|N/A|false");
            writer.println("REV-003|EAT-002|tiktok_curator|3.5|Aesthetic is 10/10 for photos, but waited 45 minutes for a cup of matcha. A bit overhyped for the price.|2026-11-10|TikTok|https://tiktok.com/@vibe_hunter/video/123456|true");
            writer.println("REV-004|HAN-002|faizal_cs|5.0|Aircond is cold, plugs everywhere, saved my CGPA during midterms!|2026-11-15|Community|N/A|false");
        }
    }
}
