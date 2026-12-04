package services;

import models.Place;
import models.Review;
import java.io.*;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/**
 * Universiti Malaya - FOP Hackathon
 * Report Generator Class.
 *
 * Generates formatted text reports and saves them to reports/ folder.
 * Uses plain loops and plain arrays (no Java Collections).
 */
public class ReportGenerator {

    private final PlaceManager placeManager;
    private final ReviewManager reviewManager;
    private final String reportsDir;

    public ReportGenerator(PlaceManager placeManager, ReviewManager reviewManager) {
        this.placeManager = placeManager;
        this.reviewManager = reviewManager;
        this.reportsDir = "reports";
        
        File dir = new File(reportsDir);
        if (!dir.exists()) {
            dir.mkdirs();
        }
    }

    /**
     * Generates a community audit summary report and saves it to reports/summary_report.txt.
     */
    public String generateSummaryReport() throws IOException {
        Place[] places = placeManager.getAllPlaces();
        int totalPlaces = places.length;
        int hiddenGemCount = 0;
        int eateryCount = 0;
        int hangoutCount = 0;
        double sumRating = 0;

        for (int i = 0; i < totalPlaces; i++) {
            sumRating += places[i].getRating();
            String type = places[i].getPlaceType();
            if ("Hidden Gem".equalsIgnoreCase(type)) {
                hiddenGemCount++;
            } else if ("Food & Cafe".equalsIgnoreCase(type)) {
                eateryCount++;
            } else if ("Hangout Spot".equalsIgnoreCase(type)) {
                hangoutCount++;
            }
        }

        double avgRating = (totalPlaces > 0) ? (sumRating / totalPlaces) : 0.0;
        int totalReviews = reviewManager.getReviewCount();

        StringBuilder sb = new StringBuilder();
        String timestamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));

        sb.append("========================================================================\n");
        sb.append("           SPOTGEM / LEPAKLAH - COMMUNITY ANALYTICS REPORT              \n");
        sb.append("                 Track 7: Community & Social Impact                     \n");
        sb.append("========================================================================\n");
        sb.append("Generated on: ").append(timestamp).append("\n\n");

        sb.append("--- 1. OVERALL METRICS ---\n");
        sb.append("Total Verified Spots Cataloged: ").append(totalPlaces).append("\n");
        sb.append("  - Hidden Gems:                ").append(hiddenGemCount).append("\n");
        sb.append("  - Food & Cafes:               ").append(eateryCount).append("\n");
        sb.append("  - Hangout / Study Spots:      ").append(hangoutCount).append("\n");
        sb.append("Total Community Reviews:        ").append(totalReviews).append("\n");
        sb.append("Average Platform Rating:        ").append(String.format("%.2f", avgRating)).append(" / 5.0\n\n");

        sb.append("--- 2. CATALOGED PLACES SUMMARY ---\n");
        for (int i = 0; i < totalPlaces; i++) {
            Place p = places[i];
            sb.append(String.format("[%d] %-35s | %-12s | Rating: %.1f | %s\n", 
                    (i + 1), p.getName(), p.getPlaceType(), p.getRating(), p.getAddress()));
        }

        sb.append("\n========================================================================\n");
        sb.append("End of Automated Report.\n");
        sb.append("========================================================================\n");

        String reportContent = sb.toString();

        // Write report to reports/summary_report.txt
        File reportFile = new File(reportsDir + File.separator + "summary_report.txt");
        try (PrintWriter writer = new PrintWriter(new BufferedWriter(new FileWriter(reportFile)))) {
            writer.print(reportContent);
        }

        return reportContent;
    }
}
