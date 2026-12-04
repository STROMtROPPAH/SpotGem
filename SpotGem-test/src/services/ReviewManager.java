package services;

import exceptions.EmptyReviewException;
import exceptions.InvalidRatingException;
import exceptions.PlaceNotFoundException;
import exceptions.StorageCapacityException;
import models.Place;
import models.Review;

/**
 * Manages community and social media reviews using PLAIN JAVA ARRAYS ONLY.
 * Strictly avoids java.util Collections.
 */
public class ReviewManager {
    private static final int INITIAL_CAPACITY = 100;
    private static final int MAX_CAPACITY = 2000;

    private Review[] reviews;
    private int reviewCount;
    private final PlaceManager placeManager;

    public ReviewManager(PlaceManager placeManager) {
        this.reviews = new Review[INITIAL_CAPACITY];
        this.reviewCount = 0;
        this.placeManager = placeManager;
    }

    /**
     * Generates the next unique review ID (e.g. REV-009) by scanning the plain array.
     */
    public synchronized String generateNextId() {
        int maxNum = 0;
        for (int i = 0; i < reviewCount; i++) {
            String id = reviews[i].getReviewId();
            if (id != null && id.toUpperCase().startsWith("REV-")) {
                try {
                    int num = Integer.parseInt(id.substring(4));
                    if (num > maxNum) maxNum = num;
                } catch (NumberFormatException ignored) {}
            }
        }
        return "REV-" + String.format("%03d", maxNum + 1);
    }

    /**
     * Removes a review by ID using manual array element shifting.
     */
    public synchronized boolean removeReview(String reviewId) throws PlaceNotFoundException {
        int targetIndex = -1;
        for (int i = 0; i < reviewCount; i++) {
            if (reviews[i].getReviewId().equalsIgnoreCase(reviewId)) {
                targetIndex = i;
                break;
            }
        }
        if (targetIndex == -1) {
            throw new PlaceNotFoundException("Review ID not found: " + reviewId);
        }
        for (int i = targetIndex; i < reviewCount - 1; i++) {
            reviews[i] = reviews[i + 1];
        }
        reviews[reviewCount - 1] = null;
        reviewCount--;
        return true;
    }

    /**
     * Adds an honest review to the system, enforces validation rules,
     * and automatically updates the place's average rating.
     */
    public synchronized void addReview(Review review)
            throws EmptyReviewException, InvalidRatingException, StorageCapacityException, PlaceNotFoundException {
        if (review == null) {
            throw new IllegalArgumentException("Review cannot be null.");
        }

        // Rule 1: Rating must be strictly between 1.0 and 5.0
        if (review.getRating() < 1.0 || review.getRating() > 5.0) {
            throw new InvalidRatingException(review.getRating());
        }

        // Rule 2: Reviewer name and comment cannot be empty
        if (review.getReviewerName() == null || review.getReviewerName().trim().isEmpty()) {
            throw new EmptyReviewException("Reviewer name cannot be blank.");
        }
        if (review.getComment() == null || review.getComment().trim().isEmpty()) {
            throw new EmptyReviewException("Review comment cannot be blank.");
        }

        // Rule 3: Associated Place must exist
        Place place = placeManager.getPlaceById(review.getPlaceId());

        // Capacity check
        if (reviewCount >= reviews.length) {
            if (reviews.length >= MAX_CAPACITY) {
                throw new StorageCapacityException("Maximum storage limit of " + MAX_CAPACITY + " reviews reached.");
            }
            int newCapacity = Math.min(reviews.length * 2, MAX_CAPACITY);
            Review[] expanded = new Review[newCapacity];
            System.arraycopy(reviews, 0, expanded, 0, reviewCount);
            reviews = expanded;
        }

        reviews[reviewCount++] = review;

        // Update the place rating
        place.addReviewRating(review.getRating());
    }

    /**
     * Directly inserts review during file load without double-calculating rating if already stored.
     */
    public synchronized void loadReviewDirectly(Review review) {
        if (reviewCount >= reviews.length) {
            int newCapacity = reviews.length * 2;
            Review[] expanded = new Review[newCapacity];
            System.arraycopy(reviews, 0, expanded, 0, reviewCount);
            reviews = expanded;
        }
        reviews[reviewCount++] = review;
    }

    /**
     * Returns an array of reviews matching a specific place ID.
     */
    public Review[] getReviewsForPlace(String placeId) {
        Review[] temp = new Review[reviewCount];
        int count = 0;

        for (int i = 0; i < reviewCount; i++) {
            if (reviews[i].getPlaceId().equalsIgnoreCase(placeId)) {
                temp[count++] = reviews[i];
            }
        }

        Review[] result = new Review[count];
        System.arraycopy(temp, 0, result, 0, count);
        return result;
    }

    public Review[] getAllReviews() {
        Review[] copy = new Review[reviewCount];
        System.arraycopy(reviews, 0, copy, 0, reviewCount);
        return copy;
    }

    public String toJsonArrayForPlace(String placeId) {
        Review[] placeReviews = getReviewsForPlace(placeId);
        StringBuilder sb = new StringBuilder();
        sb.append("[");
        for (int i = 0; i < placeReviews.length; i++) {
            sb.append(placeReviews[i].toJson());
            if (i < placeReviews.length - 1) {
                sb.append(",");
            }
        }
        sb.append("]");
        return sb.toString();
    }

    public int getReviewCount() {
        return reviewCount;
    }

    public void clear() {
        for (int i = 0; i < reviewCount; i++) {
            reviews[i] = null;
        }
        reviewCount = 0;
    }
}
