import exceptions.InvalidDataFormatException;
import server.SpotGemServer;
import services.AIHelper;
import services.AiHypeAnalyzerService;
import services.FileStorageService;
import services.PlaceManager;
import services.ReportGenerator;
import services.ReviewManager;
import services.UserManager;
import services.WeatherService;

import java.awt.Desktop;
import java.io.File;    
import java.io.IOException;
import java.net.URI;

/**
 * Universiti Malaya - Faculty of Computer Science & Information Technology
 * Fundamentals of Programming (FOP) Project (Sem 1 2026/2027)
 * Track 7: Community & Social Impact | SDG 11 & SDG 8
 *
 * Project: SpotGem - Interactive Hidden Gem & Anti-Hype Discovery Platform
 *
 * Demonstrates:
 * 1. Object-Oriented Programming (Week 1-10 Java Fundamentals through Classes)
 * 2. Inheritance & Polymorphism (Abstract Place -> HiddenGemPlace, EateryPlace, HangoutSpot; Abstract User -> CommunityMember, GemSpotterAdmin)
 * 3. Plain Java Arrays with counters (Zero Collections Framework: no ArrayList, no HashMap)
 * 4. Custom Exceptions (AIServiceException, PlaceNotFoundException, DuplicatePlaceException, InvalidRatingException, StorageCapacityException, EmptyReviewException, InvalidInputException, LoginFailedException)
 * 5. Persistent File I/O (places.txt, reviews.txt, users.txt, ai_log.txt, summary_report.txt)
 * 6. Single AI Helper class (AIHelper.ask(prompt)) with live ILMU API & offline fallback
 */
public class Main {
    private static final int PORT = resolvePort();

    private static int resolvePort() {
        String environmentPort = System.getenv("PORT");
        if (environmentPort != null && !environmentPort.trim().isEmpty()) {
            try {
                int port = Integer.parseInt(environmentPort.trim());
                if (port > 0 && port <= 65535) return port;
            } catch (NumberFormatException ignored) {
                System.err.println("[Config] Ignoring invalid PORT environment value.");
            }
        }
        return Integer.getInteger("spotgem.port", 8080);
    }

    public static void main(String[] args) {
        System.out.println("==================================================================");
        System.out.println("    UNIVERSITI MALAYA - FACULTY OF COMPUTER SCIENCE & IT");
        System.out.println("          FUNDAMENTALS OF PROGRAMMING (FOP) HACKATHON");
        System.out.println("          Track 7: Community & Social Impact (SDG 11 & 8)");
        System.out.println("  SpotGem: Interactive Hidden Gem Discovery & Anti-Hype Platform");
        System.out.println("==================================================================");

        // 1. Locate working directories
        String projectRoot = System.getProperty("user.dir");
        String dataDir = projectRoot + File.separator + "data";
        String webDir = projectRoot + File.separator + "web";

        System.out.println("[Init] Project Directory: " + projectRoot);
        System.out.println("[Init] Data Directory:    " + dataDir);
        System.out.println("[Init] Web UI Directory:  " + webDir);

        // 2. Initialize Managers & Services (Plain Arrays Only, No Java Collections)
        PlaceManager placeManager = new PlaceManager();
        ReviewManager reviewManager = new ReviewManager(placeManager);
        UserManager userManager = new UserManager();
        FileStorageService storageService = new FileStorageService(dataDir);
        AiHypeAnalyzerService aiService = new AiHypeAnalyzerService(dataDir);
        ReportGenerator reportGenerator = new ReportGenerator(placeManager, reviewManager);
        WeatherService weatherService = new WeatherService();

        // 3. Load Persistent Data from .txt files into Plain Arrays
        try {
            System.out.println("\n[File I/O] Loading places from data/places.txt...");
            storageService.loadPlaces(placeManager);
            System.out.println(" -> Successfully loaded " + placeManager.getPlaceCount() + " places into Place[] array.");

            System.out.println("[File I/O] Loading reviews from data/reviews.txt...");
            storageService.loadReviews(reviewManager);
            System.out.println(" -> Successfully loaded " + reviewManager.getReviewCount() + " reviews into Review[] array.");

            System.out.println("[File I/O] Loading users from data/users.txt...");
            storageService.loadUsers(userManager);
            System.out.println(" -> Successfully loaded " + userManager.getUserCount() + " users into User[] array.");
        } catch (IOException e) {
            System.err.println("[Error] File I/O Error during initialization: " + e.getMessage());
        } catch (InvalidDataFormatException e) {
            System.err.println("[Error] Data format corrupted: " + e.getMessage());
        }

        // 4. Check AI Status
        String apiKey = AIHelper.getApiKey();
        if (apiKey != null && !apiKey.isEmpty()) {
            System.out.println("[AI Integration] ILMU API key configured from config.txt. Live AI enabled!");
        } else {
            System.out.println("[AI Integration] No API key in config.txt. AIServiceException fallback engine active.");
        }

        // 5. Generate initial summary report to reports/summary_report.txt
        try {
            reportGenerator.generateSummaryReport();
            System.out.println("[Report] Initial summary report saved to reports/summary_report.txt.");
        } catch (IOException e) {
            System.err.println("[Report Warning] Could not save summary report: " + e.getMessage());
        }

        // 6. Start Embedded HTTP Server connecting Frontend GUI to Java Backend
        SpotGemServer server = new SpotGemServer(PORT, placeManager, reviewManager, userManager, storageService, aiService, reportGenerator, weatherService, webDir);
        try {
            server.start();
            String appUrl = "http://localhost:" + PORT;
            System.out.println("\n------------------------------------------------------------------");
            System.out.println(" >> GUI & Interactive Map is ready at: " + appUrl);
            System.out.println(" >> Press Enter or Ctrl+C in this console to stop the server.");
            System.out.println("------------------------------------------------------------------\n");

            // Automatically launch user's default web browser
            if (Desktop.isDesktopSupported() && Desktop.getDesktop().isSupported(Desktop.Action.BROWSE)) {
                try {
                    Desktop.getDesktop().browse(new URI(appUrl));
                } catch (Exception ignored) {}
            }

        } catch (IOException e) {
            System.err.println("[Error] Could not start server on port " + PORT + ": " + e.getMessage());
            System.err.println("Ensure port " + PORT + " is not already in use by another program.");
        }
    }
}

