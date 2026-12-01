package services;

import exceptions.DuplicatePlaceException;
import exceptions.InvalidInputException;
import exceptions.PlaceNotFoundException;
import exceptions.StorageCapacityException;
import models.Place;

/**
 * Manages all places using PLAIN JAVA ARRAYS ONLY.
 * Strictly avoids java.util Collections (no ArrayList, no HashMap).
 */
public class PlaceManager {
    private static final int INITIAL_CAPACITY = 50;
    private static final int MAX_CAPACITY = 1000;

    private Place[] places;
    private int placeCount;

    public PlaceManager() {
        this.places = new Place[INITIAL_CAPACITY];
        this.placeCount = 0;
    }

    /**
     * Generates the next unique ID for a category prefix (e.g. GEM-003) by scanning the plain array.
     */
    public synchronized String generateNextId(String categoryCode) {
        String prefix = (categoryCode == null || categoryCode.trim().isEmpty())
                ? "GEM" : categoryCode.trim().toUpperCase();
        int maxNum = 0;
        for (int i = 0; i < placeCount; i++) {
            String id = places[i].getId();
            if (id != null && id.toUpperCase().startsWith(prefix + "-")) {
                try {
                    int num = Integer.parseInt(id.substring(prefix.length() + 1));
                    if (num > maxNum) maxNum = num;
                } catch (NumberFormatException ignored) {}
            }
        }
        return prefix + "-" + String.format("%03d", maxNum + 1);
    }

    /**
     * Adds a new place to the plain array.
     * Enforces business rules against blank inputs, duplicates, and array capacity.
     */
    public synchronized void addPlace(Place place) throws DuplicatePlaceException, StorageCapacityException, InvalidInputException {
        if (place == null) {
            throw new InvalidInputException("Place object cannot be null.");
        }
        if (place.getName() == null || place.getName().trim().isEmpty()) {
            throw new InvalidInputException("Place name cannot be blank.");
        }
        if (place.getAddress() == null || place.getAddress().trim().isEmpty()) {
            throw new InvalidInputException("Place address cannot be blank.");
        }

        // Check for duplicate ID or duplicate Name
        for (int i = 0; i < placeCount; i++) {
            if (places[i].getId().equalsIgnoreCase(place.getId())) {
                throw new DuplicatePlaceException("Place ID already exists: " + place.getId());
            }
            if (places[i].getName().equalsIgnoreCase(place.getName()) &&
                places[i].getAddress().equalsIgnoreCase(place.getAddress())) {
                throw new DuplicatePlaceException("A place named '" + place.getName() + "' at this address already exists.");
            }
        }

        // Check capacity and expand plain array if needed
        if (placeCount >= places.length) {
            if (places.length >= MAX_CAPACITY) {
                throw new StorageCapacityException("Maximum storage limit of " + MAX_CAPACITY + " places reached.");
            }
            int newCapacity = Math.min(places.length * 2, MAX_CAPACITY);
            Place[] expanded = new Place[newCapacity];
            System.arraycopy(places, 0, expanded, 0, placeCount);
            places = expanded;
        }

        places[placeCount] = place;
        placeCount++;
    }

    /**
     * Finds a place by its ID.
     */
    public Place getPlaceById(String id) throws PlaceNotFoundException {
        for (int i = 0; i < placeCount; i++) {
            if (places[i].getId().equalsIgnoreCase(id)) {
                return places[i];
            }
        }
        throw new PlaceNotFoundException("Place with ID '" + id + "' was not found in the system.");
    }

    /**
     * Removes a place by ID, shifting array elements to maintain order.
     */
    public synchronized boolean removePlace(String id) throws PlaceNotFoundException {
        int targetIndex = -1;
        for (int i = 0; i < placeCount; i++) {
            if (places[i].getId().equalsIgnoreCase(id)) {
                targetIndex = i;
                break;
            }
        }

        if (targetIndex == -1) {
            throw new PlaceNotFoundException("Cannot remove: Place ID '" + id + "' does not exist.");
        }

        // Shift elements to the left
        for (int i = targetIndex; i < placeCount - 1; i++) {
            places[i] = places[i + 1];
        }
        places[placeCount - 1] = null;
        placeCount--;
        return true;
    }

    /**
     * Returns a copy of all current places as a plain array.
     */
    public Place[] getAllPlaces() {
        Place[] copy = new Place[placeCount];
        System.arraycopy(places, 0, copy, 0, placeCount);
        return copy;
    }

    /**
     * Filters places by keyword, category code ("ALL", "GEM", "EAT", "HAN"), and minimum rating.
     */
    public Place[] filterPlaces(String categoryCode, String keyword, double minRating) {
        return searchAndFilter(keyword, categoryCode, minRating);
    }

    public Place[] searchAndFilter(String keyword, String categoryCode, double minRating) {
        Place[] tempMatches = new Place[placeCount];
        int matchCount = 0;

        String lowerKey = (keyword == null) ? "" : keyword.trim().toLowerCase();
        String cat = (categoryCode == null) ? "ALL" : categoryCode.trim().toUpperCase();

        for (int i = 0; i < placeCount; i++) {
            Place p = places[i];
            boolean matchesKey = lowerKey.isEmpty() ||
                    p.getName().toLowerCase().contains(lowerKey) ||
                    p.getAddress().toLowerCase().contains(lowerKey) ||
                    p.getDescription().toLowerCase().contains(lowerKey);

            boolean matchesCategory = cat.equals("ALL") ||
                    (cat.equals("GEM") && "Hidden Gem".equals(p.getPlaceType())) ||
                    (cat.equals("EAT") && "Food & Cafe".equals(p.getPlaceType())) ||
                    (cat.equals("HAN") && "Hangout Spot".equals(p.getPlaceType()));

            boolean matchesRating = p.getRating() >= minRating;

            if (matchesKey && matchesCategory && matchesRating) {
                tempMatches[matchCount++] = p;
            }
        }

        Place[] results = new Place[matchCount];
        System.arraycopy(tempMatches, 0, results, 0, matchCount);
        return results;
    }

    /**
     * Converts the array of places into JSON format for the web GUI.
     */
    public String toJsonArray() {
        StringBuilder sb = new StringBuilder();
        sb.append("[");
        for (int i = 0; i < placeCount; i++) {
            sb.append(places[i].toJson());
            if (i < placeCount - 1) {
                sb.append(",");
            }
        }
        sb.append("]");
        return sb.toString();
    }

    public int getPlaceCount() {
        return placeCount;
    }

    public void clear() {
        for (int i = 0; i < placeCount; i++) {
            places[i] = null;
        }
        placeCount = 0;
    }
}
