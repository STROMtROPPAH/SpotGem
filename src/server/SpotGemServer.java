package server;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;
import exceptions.*;
import models.*;
import services.AiHypeAnalyzerService;
import services.FileStorageService;
import services.PlaceManager;
import services.ReportGenerator;
import services.ReviewManager;
import services.UserManager;
import services.WeatherService;

import java.io.*;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;

/**
 * Universiti Malaya - FOP Hackathon
 * Embedded HTTP Server connecting the web GUI directly to the Java backend.
 * Uses standard JDK HttpServer with zero external libraries and zero java.util Collections/Regex.
 */
public class SpotGemServer {
    private final int port;
    private final PlaceManager placeManager;
    private final ReviewManager reviewManager;
    private final UserManager userManager;
    private final FileStorageService storageService;
    private final AiHypeAnalyzerService aiService;
    private final ReportGenerator reportGenerator;
    private final WeatherService weatherService;
    private final services.LinkImportService linkImportService;
    private final services.AiChatService chatService;
    private final services.CommunityService communityService;
    private final services.PlaceDiscoveryService discoveryService;
    private final String webDir;
    private HttpServer server;

    public SpotGemServer(int port, PlaceManager placeManager, ReviewManager reviewManager,
                         UserManager userManager, FileStorageService storageService,
                         AiHypeAnalyzerService aiService, ReportGenerator reportGenerator,
                         WeatherService weatherService, String webDir) {
        this.port = port;
        this.placeManager = placeManager;
        this.reviewManager = reviewManager;
        this.userManager = userManager;
        this.storageService = storageService;
        this.aiService = aiService;
        this.reportGenerator = reportGenerator;
        this.weatherService = weatherService;
        this.linkImportService = new services.LinkImportService();
        this.chatService = new services.AiChatService();
        this.communityService = new services.CommunityService();
        this.discoveryService = new services.PlaceDiscoveryService();
        this.webDir = webDir;
        try {
            this.communityService.loadFromFile();
        } catch (Exception e) {
            System.err.println("[Community] Load warning: " + e.getMessage());
        }
    }

    public void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(port), 0);

        // Static files handler
        server.createContext("/", new StaticFileHandler());

        // API handlers
        server.createContext("/api/places", new PlacesApiHandler());
        server.createContext("/api/reviews", new ReviewsApiHandler());
        server.createContext("/api/users", new UsersApiHandler());
        server.createContext("/api/ai/analyze", new AiAnalyzeApiHandler());
        server.createContext("/api/ai/map-guide", new AiMapGuideApiHandler());
        server.createContext("/api/ai/review-insights", new AiReviewInsightsApiHandler());
        server.createContext("/api/ai/extract", new AiExtractApiHandler());
        server.createContext("/api/social/scan-link", new SocialScanApiHandler());
        server.createContext("/api/import/pin", new ImportPinApiHandler());
        server.createContext("/api/ai/chat", new AiChatApiHandler());
        server.createContext("/api/ai/ask-maps", new AskMapsApiHandler());
        server.createContext("/api/ai/status", new AiStatusApiHandler());
        server.createContext("/api/config/keys", new ApiKeysConfigHandler());
        server.createContext("/api/community", new CommunityApiHandler());
        server.createContext("/api/community/reply", new CommunityReplyApiHandler());
        server.createContext("/api/community/like", new CommunityLikeApiHandler());
        server.createContext("/api/discover", new DiscoverApiHandler());
        server.createContext("/api/geocode/search", new GeocodeSearchApiHandler());
        server.createContext("/api/geocode/reverse", new GeocodeReverseApiHandler());
        server.createContext("/api/locate-ip", new LocateIpApiHandler());
        server.createContext("/api/stats", new StatsApiHandler());
        server.createContext("/api/weather", new WeatherApiHandler());
        server.createContext("/api/report", new ReportApiHandler());
        server.createContext("/api/demo-exception", new DemoExceptionApiHandler());

        server.setExecutor(null);
        server.start();
        System.out.println(">>> SpotGem Server running at http://localhost:" + port + "/");
    }

    public void stop() {
        if (server != null) {
            server.stop(0);
        }
    }

    // --- Helper Utilities (Plain String indexOf/substring only, no external JSON or regex libraries) ---

    private static String readBody(HttpExchange exchange) throws IOException {
        try (InputStream is = exchange.getRequestBody();
             ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[1024];
            int len;
            while ((len = is.read(buf)) != -1) {
                bos.write(buf, 0, len);
            }
            return bos.toString(StandardCharsets.UTF_8);
        }
    }

    private static void sendJsonResponse(HttpExchange exchange, int statusCode, String json) throws IOException {
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json; charset=UTF-8");
        exchange.getResponseHeaders().set("Access-Control-Allow-Origin", "*");
        exchange.getResponseHeaders().set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
        exchange.getResponseHeaders().set("Access-Control-Allow-Headers", "Content-Type");
        exchange.sendResponseHeaders(statusCode, bytes.length);
        try (OutputStream os = exchange.getResponseBody()) {
            os.write(bytes);
        }
    }

    private static String extractParam(String query, String key) {
        if (query == null || query.isEmpty()) return null;
        String[] pairs = query.split("&");
        for (int i = 0; i < pairs.length; i++) {
            String[] kv = pairs[i].split("=");
            if (kv.length >= 1 && kv[0].equalsIgnoreCase(key)) {
                try {
                    return kv.length >= 2 ? URLDecoder.decode(kv[1], StandardCharsets.UTF_8.name()) : "";
                } catch (UnsupportedEncodingException e) {
                    return "";
                }
            }
        }
        return null;
    }

    private static int findJsonValueStart(String json, String key) {
        if (json == null || key == null) return -1;
        String needle = "\"" + key + "\"";
        int keyIdx = json.indexOf(needle);
        if (keyIdx == -1) return -1;
        int colonIdx = json.indexOf(':', keyIdx + needle.length());
        if (colonIdx == -1) return -1;
        int pos = colonIdx + 1;
        while (pos < json.length() && Character.isWhitespace(json.charAt(pos))) {
            pos++;
        }
        return (pos < json.length()) ? pos : -1;
    }

    private static String extractJsonString(String json, String key) {
        int pos = findJsonValueStart(json, key);
        if (pos == -1 || json.charAt(pos) != '\"') return "";
        StringBuilder sb = new StringBuilder();
        boolean escaped = false;
        for (int i = pos + 1; i < json.length(); i++) {
            char c = json.charAt(i);
            if (escaped) {
                if (c == 'n') sb.append('\n');
                else if (c == 'r') sb.append('\r');
                else if (c == 't') sb.append('\t');
                else sb.append(c);
                escaped = false;
            } else if (c == '\\') {
                escaped = true;
            } else if (c == '\"') {
                return sb.toString();
            } else {
                sb.append(c);
            }
        }
        return "";
    }

    private static double extractJsonDouble(String json, String key, double defaultVal) {
        int pos = findJsonValueStart(json, key);
        if (pos == -1) return defaultVal;
        int end = pos;
        while (end < json.length()) {
            char c = json.charAt(end);
            if ((c >= '0' && c <= '9') || c == '-' || c == '.') {
                end++;
            } else {
                break;
            }
        }
        if (end > pos) {
            try {
                return Double.parseDouble(json.substring(pos, end));
            } catch (NumberFormatException ignored) {}
        }
        return defaultVal;
    }

    private static int extractJsonInt(String json, String key, int defaultVal) {
        return (int) extractJsonDouble(json, key, defaultVal);
    }

    private static boolean extractJsonBool(String json, String key, boolean defaultVal) {
        int pos = findJsonValueStart(json, key);
        if (pos == -1) return defaultVal;
        if (json.startsWith("true", pos)) return true;
        if (json.startsWith("false", pos)) return false;
        return defaultVal;
    }

    // --- HTTP Handlers ---

    private class StaticFileHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            String path = exchange.getRequestURI().getPath();
            if ("/".equals(path) || path.isEmpty()) {
                path = "/index.html";
            }

            File file = new File(webDir, path.replace('/', File.separatorChar));
            if (!file.exists() || file.isDirectory()) {
                String notFound = "404 Not Found: " + path;
                exchange.sendResponseHeaders(404, notFound.length());
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(notFound.getBytes(StandardCharsets.UTF_8));
                }
                return;
            }

            String mime = "text/plain";
            if (path.endsWith(".html")) mime = "text/html; charset=UTF-8";
            else if (path.endsWith(".css")) mime = "text/css; charset=UTF-8";
            else if (path.endsWith(".js")) mime = "application/javascript; charset=UTF-8";
            else if (path.endsWith(".json")) mime = "application/json; charset=UTF-8";
            else if (path.endsWith(".png")) mime = "image/png";
            else if (path.endsWith(".jpg") || path.endsWith(".jpeg")) mime = "image/jpeg";
            else if (path.endsWith(".svg")) mime = "image/svg+xml";

            exchange.getResponseHeaders().set("Content-Type", mime);
            exchange.sendResponseHeaders(200, file.length());
            try (InputStream fis = new FileInputStream(file);
                 OutputStream os = exchange.getResponseBody()) {
                byte[] buf = new byte[4096];
                int read;
                while ((read = fis.read(buf)) != -1) {
                    os.write(buf, 0, read);
                }
            }
        }
    }

    private class PlacesApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            String method = exchange.getRequestMethod();

            if ("GET".equalsIgnoreCase(method)) {
                String query = exchange.getRequestURI().getQuery();
                String category = extractParam(query, "category");
                String search = extractParam(query, "search");
                String minRatingStr = extractParam(query, "minRating");
                double minRating = 0.0;
                if (minRatingStr != null) {
                    try { minRating = Double.parseDouble(minRatingStr); } catch (Exception ignored) {}
                }

                Place[] filtered = placeManager.filterPlaces(category, search, minRating);
                StringBuilder sb = new StringBuilder();
                sb.append("[");
                for (int i = 0; i < filtered.length; i++) {
                    sb.append(filtered[i].toJson());
                    if (i < filtered.length - 1) sb.append(",");
                }
                sb.append("]");

                sendJsonResponse(exchange, 200, sb.toString());

            } else if ("POST".equalsIgnoreCase(method)) {
                String body = readBody(exchange);
                String catCode = extractJsonString(body, "categoryCode");
                String name = extractJsonString(body, "name");
                String address = extractJsonString(body, "address");
                double lat = extractJsonDouble(body, "latitude", 3.1390);
                double lng = extractJsonDouble(body, "longitude", 101.6869);
                double rating = extractJsonDouble(body, "rating", 5.0);
                String desc = extractJsonString(body, "description");
                String photo = extractJsonString(body, "imageUrl");
                if (photo.isEmpty()) photo = extractJsonString(body, "photoUrl");
                if (photo.isEmpty()) {
                    if ("EAT".equalsIgnoreCase(catCode)) {
                        photo = "/src/assets/images/kl_nasi_lemak_padang_1796874251666.jpg";
                    } else if ("HAN".equalsIgnoreCase(catCode)) {
                        photo = "/src/assets/images/kl_taman_tugu_trail_1796874255660.jpg";
                    } else {
                        photo = "/src/assets/images/kl_rexkl_bookshop_1796874255949.jpg";
                    }
                }

                String id = placeManager.generateNextId(catCode);
                String date = java.time.LocalDate.now().toString();

                Place place;
                if ("EAT".equalsIgnoreCase(catCode)) {
                    String cuisine = extractJsonString(body, "cuisineType");
                    String price = extractJsonString(body, "priceRange");
                    boolean halal = extractJsonBool(body, "isHalal", true);
                    String sig = extractJsonString(body, "signatureDish");
                    place = new EateryPlace(id, name, address, lat, lng, rating, 1, desc, date, photo,
                            cuisine.isEmpty() ? "Local Food" : cuisine,
                            price.isEmpty() ? "$" : price,
                            halal,
                            sig.isEmpty() ? "Specialty dish" : sig);
                } else if ("HAN".equalsIgnoreCase(catCode)) {
                    String vibe = extractJsonString(body, "activityType");
                    boolean wifi = extractJsonBool(body, "hasFreeWifi", true);
                    boolean plug = extractJsonBool(body, "hasPowerSockets", true);
                    String bestTime = extractJsonString(body, "bestTimeToVisit");
                    place = new HangoutSpot(id, name, address, lat, lng, rating, 1, desc, date, photo,
                            vibe.isEmpty() ? "Study & Social" : vibe,
                            wifi, plug,
                            bestTime.isEmpty() ? "Afternoon" : bestTime);
                } else {
                    String discBy = extractJsonString(body, "discoveredBy");
                    int obscurity = extractJsonInt(body, "obscurityLevel", 8);
                    String vibe = extractJsonString(body, "secretVibe");
                    place = new HiddenGemPlace(id, name, address, lat, lng, rating, 1, desc, date, photo,
                            discBy.isEmpty() ? "student_explorer" : discBy,
                            obscurity,
                            vibe.isEmpty() ? "Quiet & Authentic" : vibe);
                }

                try {
                    placeManager.addPlace(place);
                    storageService.savePlaces(placeManager);
                    sendJsonResponse(exchange, 201, "{\"success\":true,\"message\":\"Place added successfully!\",\"id\":\"" + id + "\"}");
                } catch (InvalidInputException e) {
                    sendJsonResponse(exchange, 400, "{\"error\":\"InvalidInputException\",\"message\":\"" + e.getMessage() + "\"}");
                } catch (DuplicatePlaceException e) {
                    sendJsonResponse(exchange, 400, "{\"error\":\"DuplicatePlaceException\",\"message\":\"" + e.getMessage() + "\"}");
                } catch (StorageCapacityException e) {
                    sendJsonResponse(exchange, 507, "{\"error\":\"StorageCapacityException\",\"message\":\"" + e.getMessage() + "\"}");
                } catch (Exception e) {
                    sendJsonResponse(exchange, 500, "{\"error\":\"ServerError\",\"message\":\"" + e.getMessage() + "\"}");
                }

            } else if ("DELETE".equalsIgnoreCase(method)) {
                String query = exchange.getRequestURI().getQuery();
                String placeId = extractParam(query, "id");
                String username = extractParam(query, "username");

                User actor = userManager.findByUsername(username != null ? username : "admin");
                if (actor != null && !actor.canModerateReviews()) {
                    sendJsonResponse(exchange, 403, "{\"error\":\"Unauthorized\",\"message\":\"Only Admin users can remove places.\"}");
                    return;
                }

                try {
                    placeManager.removePlace(placeId);
                    storageService.savePlaces(placeManager);
                    sendJsonResponse(exchange, 200, "{\"success\":true,\"message\":\"Place removed from plain array and places.txt updated.\"}");
                } catch (PlaceNotFoundException e) {
                    sendJsonResponse(exchange, 404, "{\"error\":\"PlaceNotFoundException\",\"message\":\"" + e.getMessage() + "\"}");
                }
            } else {
                sendJsonResponse(exchange, 405, "{\"error\":\"Method not allowed\"}");
            }
        }
    }

    private class ReviewsApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            String method = exchange.getRequestMethod();

            if ("GET".equalsIgnoreCase(method)) {
                String query = exchange.getRequestURI().getQuery();
                String placeId = extractParam(query, "placeId");

                Review[] revs;
                if (placeId != null && !placeId.isEmpty()) {
                    revs = reviewManager.getReviewsForPlace(placeId);
                } else {
                    revs = reviewManager.getAllReviews();
                }

                StringBuilder sb = new StringBuilder();
                sb.append("[");
                for (int i = 0; i < revs.length; i++) {
                    sb.append(revs[i].toJson());
                    if (i < revs.length - 1) sb.append(",");
                }
                sb.append("]");

                sendJsonResponse(exchange, 200, sb.toString());

            } else if ("POST".equalsIgnoreCase(method)) {
                String body = readBody(exchange);
                String placeId = extractJsonString(body, "placeId");
                String author = extractJsonString(body, "author");
                if (author.isEmpty()) author = extractJsonString(body, "reviewerName");
                double rating = extractJsonDouble(body, "rating", 0.0);
                String comment = extractJsonString(body, "comment");
                String platform = extractJsonString(body, "sourcePlatform");
                String link = extractJsonString(body, "sourceLink");
                if (link.isEmpty()) link = extractJsonString(body, "sourceUrl");
                boolean hypeFlagged = extractJsonBool(body, "isHypeFlagged", false);

                if (platform.isEmpty()) platform = "Community";
                if (link.isEmpty()) link = "N/A";

                String id = reviewManager.generateNextId();
                String date = "2026-12-01";

                Review rev = new Review(id, placeId, author, rating, comment, date, platform, link, hypeFlagged);

                try {
                    reviewManager.addReview(rev);
                    storageService.saveReviews(reviewManager);
                    storageService.savePlaces(placeManager);
                    sendJsonResponse(exchange, 201, "{\"success\":true,\"message\":\"Review added successfully!\"}");
                } catch (InvalidRatingException e) {
                    sendJsonResponse(exchange, 400, "{\"error\":\"InvalidRatingException\",\"message\":\"" + e.getMessage() + "\"}");
                } catch (EmptyReviewException e) {
                    sendJsonResponse(exchange, 400, "{\"error\":\"EmptyReviewException\",\"message\":\"" + e.getMessage() + "\"}");
                } catch (PlaceNotFoundException e) {
                    sendJsonResponse(exchange, 404, "{\"error\":\"PlaceNotFoundException\",\"message\":\"" + e.getMessage() + "\"}");
                } catch (Exception e) {
                    sendJsonResponse(exchange, 500, "{\"error\":\"ServerError\",\"message\":\"" + e.getMessage() + "\"}");
                }

            } else if ("DELETE".equalsIgnoreCase(method)) {
                String query = exchange.getRequestURI().getQuery();
                String reviewId = extractParam(query, "id");
                String username = extractParam(query, "username");

                User actor = userManager.findByUsername(username != null ? username : "admin");
                if (actor != null && !actor.canModerateReviews()) {
                    sendJsonResponse(exchange, 403, "{\"error\":\"Unauthorized\",\"message\":\"Only Admin users can moderate reviews.\"}");
                    return;
                }

                try {
                    reviewManager.removeReview(reviewId);
                    storageService.saveReviews(reviewManager);
                    sendJsonResponse(exchange, 200, "{\"success\":true,\"message\":\"Review removed from plain array and reviews.txt updated.\"}");
                } catch (PlaceNotFoundException e) {
                    sendJsonResponse(exchange, 404, "{\"error\":\"PlaceNotFoundException\",\"message\":\"" + e.getMessage() + "\"}");
                }
            } else {
                sendJsonResponse(exchange, 405, "{\"error\":\"Method not allowed\"}");
            }
        }
    }

    private class UsersApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            String method = exchange.getRequestMethod();
            String path = exchange.getRequestURI().getPath();

            if ("GET".equalsIgnoreCase(method)) {
                User[] allUsers = userManager.getAllUsers();
                StringBuilder sb = new StringBuilder("[");
                for (int i = 0; i < allUsers.length; i++) {
                    sb.append(allUsers[i].toJson());
                    if (i < allUsers.length - 1) sb.append(",");
                }
                sb.append("]");
                sendJsonResponse(exchange, 200, sb.toString());

            } else if ("POST".equalsIgnoreCase(method) && path.endsWith("/login")) {
                String body = readBody(exchange);
                String username = extractJsonString(body, "username");
                String password = extractJsonString(body, "password");
                try {
                    User user = userManager.authenticate(username, password);
                    sendJsonResponse(exchange, 200, "{\"success\":true,\"user\":" + user.toJson() + "}");
                } catch (LoginFailedException e) {
                    sendJsonResponse(exchange, 401, "{\"error\":\"LoginFailedException\",\"message\":\"" + e.getMessage() + "\"}");
                }

            } else if ("POST".equalsIgnoreCase(method) && path.endsWith("/register")) {
                String body = readBody(exchange);
                String username = extractJsonString(body, "username");
                String password = extractJsonString(body, "password");
                String fullName = extractJsonString(body, "fullName");
                String email = extractJsonString(body, "email");
                if (fullName.isEmpty()) fullName = username;
                if (email.isEmpty()) email = username + "@siswa.um.edu.my";

                User newUser = new CommunityMember(username, password, fullName, email, "2026-12-01", 0);
                try {
                    userManager.addUser(newUser);
                    storageService.saveUsers(userManager);
                    sendJsonResponse(exchange, 201, "{\"success\":true,\"user\":" + newUser.toJson() + "}");
                } catch (InvalidInputException e) {
                    sendJsonResponse(exchange, 400, "{\"error\":\"InvalidInputException\",\"message\":\"" + e.getMessage() + "\"}");
                } catch (StorageCapacityException e) {
                    sendJsonResponse(exchange, 507, "{\"error\":\"StorageCapacityException\",\"message\":\"" + e.getMessage() + "\"}");
                }
            } else {
                sendJsonResponse(exchange, 405, "{\"error\":\"Method not allowed\"}");
            }
        }
    }

    private class AiAnalyzeApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if ("POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                String body = readBody(exchange);
                String text = extractJsonString(body, "text");
                String url = extractJsonString(body, "url");
                AiHypeAnalyzerService.AnalysisResult result = aiService.analyzeSocialPost(text, url);
                sendJsonResponse(exchange, 200, result.toJson());
            } else {
                sendJsonResponse(exchange, 405, "{\"error\":\"Method not allowed\"}");
            }
        }
    }

    private class AiReviewInsightsApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                sendJsonResponse(exchange, 405, "{\"error\":\"Method not allowed\"}");
                return;
            }
            String body = readBody(exchange);
            String placeId = extractJsonString(body, "placeId");
            try {
                Place place = placeManager.getPlaceById(placeId);
                Review[] reviews = reviewManager.getReviewsForPlace(placeId);
                sendJsonResponse(exchange, 200, aiService.summarizeCommunityReviews(place, reviews));
            } catch (PlaceNotFoundException e) {
                sendJsonResponse(exchange, 404, "{\"error\":\"PlaceNotFoundException\",\"message\":\""
                        + e.getMessage().replace("\"", "\\\"") + "\"}");
            }
        }
    }

    private class AiMapGuideApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                sendJsonResponse(exchange, 405, "{\"success\":false,\"message\":\"Method not allowed\"}");
                return;
            }
            String question = extractJsonString(readBody(exchange), "question");
            if (question.trim().isEmpty()) {
                sendJsonResponse(exchange, 400, "{\"success\":false,\"message\":\"Enter a question first.\"}");
                return;
            }
            String result = aiService.answerMapQuestion(question, placeManager.getAllPlaces(), reviewManager.getAllReviews());
            sendJsonResponse(exchange, 200, result);
        }
    }

    private class WeatherApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (!"GET".equalsIgnoreCase(exchange.getRequestMethod())) {
                sendJsonResponse(exchange, 405, "{\"error\":\"Method not allowed\"}");
                return;
            }
            String query = exchange.getRequestURI().getQuery();
            String latValue = extractParam(query, "lat");
            String lonValue = extractParam(query, "lon");
            try {
                if (latValue == null || lonValue == null) throw new NumberFormatException();
                double latitude = Double.parseDouble(latValue);
                double longitude = Double.parseDouble(lonValue);
                sendJsonResponse(exchange, 200, weatherService.getTripWeatherJson(latitude, longitude));
            } catch (NumberFormatException e) {
                sendJsonResponse(exchange, 400, "{\"available\":false,\"message\":\"Provide valid lat and lon coordinates.\"}");
            }
        }
    }

    private class AiExtractApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if ("POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                String body = readBody(exchange);
                String text = extractJsonString(body, "text").trim();
                String url = extractJsonString(body, "url").trim();
                String thumbnailUrl = "";
                if (text.isEmpty() && !url.isEmpty()) {
                    services.SocialMediaFetcherService.ScrapedPostData scanned = aiService.scanLink(url);
                    if (scanned.success) {
                        text = (scanned.title + "\n" + scanned.captionAndContent).trim();
                        thumbnailUrl = scanned.thumbnailUrl != null ? scanned.thumbnailUrl : "";
                    }
                }
                String resultJson = aiService.extractSpotDetailsJson(text, url);
                String suggestedName = extractJsonString(resultJson, "suggestedName");
                String locationHint = extractJsonString(resultJson, "locationHint");
                String geoQuery = (suggestedName + " " + locationHint).trim();
                if (resultJson.contains("\"success\":true")) {
                    services.PlaceDiscoveryService.DiscoveredPlace geo = !geoQuery.isEmpty()
                            ? discoveryService.geocodeBestMatch(geoQuery) : null;
                    if (geo == null && !suggestedName.trim().isEmpty()) {
                        geo = discoveryService.geocodeBestMatch(suggestedName.trim());
                    }
                    int lastBrace = resultJson.lastIndexOf("}");
                    if (lastBrace > 0) {
                        StringBuilder extra = new StringBuilder();
                        extra.append(",\"rawText\":\"").append(text.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "")).append("\"");
                        extra.append(",\"thumbnailUrl\":\"").append(thumbnailUrl.replace("\"", "")).append("\"");
                        if (geo != null) {
                            extra.append(",\"latitude\":").append(geo.latitude)
                                 .append(",\"longitude\":").append(geo.longitude)
                                 .append(",\"resolvedAddress\":\"").append(geo.address.replace("\"", "")).append("\"");
                        }
                        extra.append("}");
                        resultJson = resultJson.substring(0, lastBrace) + extra.toString();
                    }
                }
                sendJsonResponse(exchange, 200, resultJson);
            } else {
                sendJsonResponse(exchange, 405, "{\"error\":\"Method not allowed\"}");
            }
        }
    }

    private class SocialScanApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if ("POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                String body = readBody(exchange);
                String url = extractJsonString(body, "url");
                services.SocialMediaFetcherService.ScrapedPostData scraped = aiService.scanLink(url);
                sendJsonResponse(exchange, 200, scraped.toJson());
            } else {
                sendJsonResponse(exchange, 405, "{\"error\":\"Method not allowed\"}");
            }
        }
    }

    private class ImportPinApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                sendJsonResponse(exchange, 405, "{\"success\":false,\"errorMessage\":\"Method not allowed\"}");
                return;
            }
            String body = readBody(exchange);
            String url = extractJsonString(body, "url");

            services.LinkImportService.ImportResult imported = linkImportService.importLink(url);

            // Without reliable coordinates, attach extractedSpot (+ geocoded coords) so the frontend opens Add Place prefilled.
            if (!imported.success || !imported.hasReliableCoords) {
                String combinedText = (imported.title + "\n" + imported.description).trim();
                String extJson = aiService.extractSpotDetailsJson(combinedText, imported.canonicalUrl.isEmpty() ? url : imported.canonicalUrl);
                if (extJson.contains("\"success\":true")) {
                    String suggestedName = extractJsonString(extJson, "suggestedName");
                    String locationHint = extractJsonString(extJson, "locationHint");
                    String geoQuery = (suggestedName + " " + locationHint).trim();
                    services.PlaceDiscoveryService.DiscoveredPlace geo = !geoQuery.isEmpty()
                            ? discoveryService.geocodeBestMatch(geoQuery) : null;
                    if (geo == null && !suggestedName.trim().isEmpty()) {
                        geo = discoveryService.geocodeBestMatch(suggestedName.trim());
                    }
                    if (geo != null) {
                        int eb = extJson.lastIndexOf("}");
                        if (eb > 0) {
                            extJson = extJson.substring(0, eb)
                                    + ",\"latitude\":" + geo.latitude
                                    + ",\"longitude\":" + geo.longitude
                                    + ",\"resolvedAddress\":\"" + geo.address.replace("\"", "") + "\"}";
                        }
                    }
                }
                String baseJson = imported.toJson();
                int lastBrace = baseJson.lastIndexOf("}");
                String extra = ",\"pinCreated\":false"
                        + (extJson.contains("\"success\":true") ? ",\"extractedSpot\":" + extJson : "")
                        + "}";
                sendJsonResponse(exchange, 200, baseJson.substring(0, lastBrace) + extra);
                return;
            }

            try {
                String newId = placeManager.generateNextId("GEM");
                String thumb = (imported.thumbnailUrl != null && !imported.thumbnailUrl.isEmpty())
                        ? imported.thumbnailUrl
                        : "/src/assets/images/kl_chinatown_lanterns_1796874254711.jpg";
                Place pin = new HiddenGemPlace(newId,
                        imported.title.isEmpty() ? "Imported link place" : imported.title,
                        imported.description.isEmpty() ? imported.attribution : imported.description,
                        imported.latitude, imported.longitude,
                        4.5, 1,
                        imported.description.isEmpty() ? imported.title : imported.description,
                        java.time.LocalDate.now().toString(),
                        thumb,
                        "Link import", 6,
                        "Imported from " + imported.platform);
                placeManager.addPlace(pin);

                // Keep the original URL and attribution as a community note (valid rating 4.5).
                String attributionNote = "Imported from " + imported.platform + " (" + imported.provider + "). "
                        + (imported.attribution.isEmpty() ? "Source: " + imported.canonicalUrl : imported.attribution);
                Review importReview = new Review(
                        reviewManager.generateNextId(), newId, "Link import (" + imported.platform + ")",
                        4.5, attributionNote, java.time.LocalDate.now().toString(),
                        imported.platform, imported.canonicalUrl, false);
                reviewManager.addReview(importReview);

                storageService.savePlaces(placeManager);
                storageService.saveReviews(reviewManager);

                StringBuilder sb = new StringBuilder(imported.toJson());
                int lastBrace = sb.lastIndexOf("}");
                String pinInfo = ",\"pinCreated\":true,\"pinId\":\"" + newId + "\""
                        + ",\"coordinateSource\":\"" + imported.coordinateSource.replace("\"", "") + "\"}";
                sendJsonResponse(exchange, 200, sb.substring(0, lastBrace) + pinInfo);
            } catch (Exception e) {
                String msg = imported.toJson();
                int lastBrace = msg.lastIndexOf("}");
                String errInfo = ",\"pinCreated\":false,\"pinError\":\"" + e.getMessage().replace("\"", "") + "\"}";
                sendJsonResponse(exchange, 200, msg.substring(0, lastBrace) + errInfo);
            }
        }
    }

    /**
     * GET  /api/config/keys        -> status of each supported key (never the value)
     * POST /api/config/keys        -> save/remove one key {"keyName":"ILMU_API_KEY","value":"..."}
     */
    /**
     * GET  /api/community            -> feed (newest first)
     * POST /api/community            -> create post {username, type, title, body, mediaUrl, placeId}
     */
    private class CommunityApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if ("GET".equalsIgnoreCase(exchange.getRequestMethod())) {
                sendJsonResponse(exchange, 200, communityService.toJsonArray());
                return;
            }
            if ("POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                String body = readBody(exchange);
                String username = extractJsonString(body, "username");
                String type = extractJsonString(body, "type");
                if (type.isEmpty()) type = "REVIEW";
                String title = extractJsonString(body, "title");
                String postBody = extractJsonString(body, "body");
                String mediaUrl = extractJsonString(body, "mediaUrl");
                String placeId = extractJsonString(body, "placeId");

                // Resolve the verified profile from the login system.
                models.User author = userManager.findByUsername(username);
                if (author == null) {
                    sendJsonResponse(exchange, 401, "{\"success\":false,\"message\":\"You must be logged in to post. Log in or create a verified profile first.\"}");
                    return;
                }
                String placeName = "";
                if (!placeId.isEmpty()) {
                    try {
                        models.Place place = placeManager.getPlaceById(placeId);
                        placeName = place.getName();
                    } catch (exceptions.PlaceNotFoundException e) {
                        placeName = "";
                    }
                }
                try {
                    services.CommunityService.Post post = communityService.createPost(
                            type, author.getUsername(), author.getFullName(), author.getRoleTitle(),
                            placeId, placeName, title, postBody, mediaUrl, "LIVE".equals(type));
                    sendJsonResponse(exchange, 201, "{\"success\":true,\"post\":" + post.toJson() + "}");
                } catch (exceptions.EmptyReviewException | exceptions.InvalidInputException e) {
                    sendJsonResponse(exchange, 400, "{\"success\":false,\"message\":\"" + e.getMessage().replace("\"", "'") + "\"}");
                } catch (exceptions.StorageCapacityException e) {
                    sendJsonResponse(exchange, 507, "{\"success\":false,\"message\":\"" + e.getMessage().replace("\"", "'") + "\"}");
                }
                return;
            }
            sendJsonResponse(exchange, 405, "{\"error\":\"Method not allowed\"}");
        }
    }

    /** POST /api/community/reply {postId, author, body} */
    private class CommunityReplyApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                sendJsonResponse(exchange, 405, "{\"error\":\"Method not allowed\"}");
                return;
            }
            String body = readBody(exchange);
            String postId = extractJsonString(body, "postId");
            String author = extractJsonString(body, "author");
            String replyBody = extractJsonString(body, "body");
            if (author.isEmpty()) author = "Guest";
            try {
                communityService.addReply(postId, author, replyBody);
                sendJsonResponse(exchange, 201, "{\"success\":true,\"message\":\"Reply posted.\"}");
            } catch (exceptions.EmptyReviewException | exceptions.PlaceNotFoundException e) {
                sendJsonResponse(exchange, 400, "{\"success\":false,\"message\":\"" + e.getMessage().replace("\"", "'") + "\"}");
            }
        }
    }

    /** POST /api/community/like {postId} */
    private class CommunityLikeApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                sendJsonResponse(exchange, 405, "{\"error\":\"Method not allowed\"}");
                return;
            }
            String postId = extractJsonString(readBody(exchange), "postId");
            boolean ok = communityService.likePost(postId);
            services.CommunityService.Post liked = ok ? communityService.findPostById(postId) : null;
            int likesCount = liked != null ? liked.likes : 0;
            sendJsonResponse(exchange, ok ? 200 : 404,
                    ok ? "{\"success\":true,\"likes\":" + likesCount + "}"
                       : "{\"success\":false,\"message\":\"Post not found.\"}");
        }
    }

    /**
     * GET /api/discover?q=...&lat=...&lng=... -> real places worldwide from Photon & OpenStreetMap
     */
    private class DiscoverApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (!"GET".equalsIgnoreCase(exchange.getRequestMethod())) {
                sendJsonResponse(exchange, 405, "{\"error\":\"Method not allowed\"}");
                return;
            }
            String rawQuery = exchange.getRequestURI().getQuery();
            String query = extractParam(rawQuery, "q");
            String latStr = extractParam(rawQuery, "lat");
            String lngStr = extractParam(rawQuery, "lng");
            double lat = 3.1390;
            double lng = 101.6869;
            boolean hasCoords = false;
            if (latStr != null && lngStr != null && !latStr.isEmpty() && !lngStr.isEmpty()) {
                try {
                    lat = Double.parseDouble(latStr);
                    lng = Double.parseDouble(lngStr);
                    hasCoords = Double.isFinite(lat) && Double.isFinite(lng);
                } catch (NumberFormatException ignored) {}
            }
            sendJsonResponse(exchange, 200, discoveryService.search(query, lat, lng, hasCoords).toJson());
        }
    }

    /** GET /api/geocode/search?q=... */
    private class GeocodeSearchApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (!"GET".equalsIgnoreCase(exchange.getRequestMethod())) {
                sendJsonResponse(exchange, 405, "{\"error\":\"Method not allowed\"}");
                return;
            }
            String q = extractParam(exchange.getRequestURI().getQuery(), "q");
            sendJsonResponse(exchange, 200, discoveryService.geocodeBestMatchJson(q));
        }
    }

    /** GET /api/geocode/reverse?lat=...&lon=... */
    private class GeocodeReverseApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (!"GET".equalsIgnoreCase(exchange.getRequestMethod())) {
                sendJsonResponse(exchange, 405, "{\"error\":\"Method not allowed\"}");
                return;
            }
            String q = exchange.getRequestURI().getQuery();
            String latStr = extractParam(q, "lat");
            String lonStr = extractParam(q, "lon");
            try {
                if (latStr == null || lonStr == null) throw new NumberFormatException();
                double lat = Double.parseDouble(latStr);
                double lon = Double.parseDouble(lonStr);
                sendJsonResponse(exchange, 200, discoveryService.reverseGeocodeCityJson(lat, lon));
            } catch (NumberFormatException e) {
                sendJsonResponse(exchange, 400, "{\"city\":\"World Atlas\",\"countryCode\":\"GLOBAL\",\"label\":\"Provide valid lat & lon\"}");
            }
        }
    }

    /** GET /api/locate-ip -> IP-based approximate coordinate fallback */
    private class LocateIpApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            String[] urls = new String[] {
                "https://ipwho.is/",
                "https://get.geojs.io/v1/ip/geo.json"
            };
            for (int i = 0; i < urls.length; i++) {
                HttpURLConnection conn = null;
                try {
                    conn = (HttpURLConnection) URI.create(urls[i]).toURL().openConnection();
                    conn.setRequestMethod("GET");
                    conn.setConnectTimeout(4000);
                    conn.setReadTimeout(4000);
                    conn.setRequestProperty("Accept", "application/json");
                    if (conn.getResponseCode() == 200) {
                        StringBuilder sb = new StringBuilder();
                        try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                            String line;
                            while ((line = br.readLine()) != null) sb.append(line);
                        }
                        String body = sb.toString();
                        double lat = extractJsonDouble(body, "latitude", Double.NaN);
                        double lon = extractJsonDouble(body, "longitude", Double.NaN);
                        if (Double.isFinite(lat) && Double.isFinite(lon)) {
                            String city = extractJsonString(body, "city");
                            if (city.isEmpty()) city = extractJsonString(body, "region");
                            if (city.isEmpty()) city = "Your area";
                            String cc = extractJsonString(body, "country_code").toUpperCase();
                            if (cc.isEmpty()) cc = "WORLD";
                            String json = "{\"found\":true,\"latitude\":" + lat
                                    + ",\"longitude\":" + lon
                                    + ",\"city\":\"" + city.replace("\"", "") + "\""
                                    + ",\"countryCode\":\"" + cc.replace("\"", "") + "\"}";
                            sendJsonResponse(exchange, 200, json);
                            return;
                        }
                    }
                } catch (Exception ignored) {
                } finally {
                    if (conn != null) conn.disconnect();
                }
            }
            sendJsonResponse(exchange, 502, "{\"found\":false,\"message\":\"Approximate IP lookup unavailable.\"}");
        }
    }

    /** POST /api/ai/ask-maps {question, lat, lng} */
    private class AskMapsApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                sendJsonResponse(exchange, 405, "{\"success\":false,\"errorMessage\":\"Method not allowed\"}");
                return;
            }
            String body = readBody(exchange);
            String question = extractJsonString(body, "question");
            double lat = extractJsonDouble(body, "lat", Double.NaN);
            double lng = extractJsonDouble(body, "lng", Double.NaN);
            boolean hasCoords = Double.isFinite(lat) && Double.isFinite(lng);
            String json = chatService.answerAskMapsJson(
                    question,
                    placeManager.getAllPlaces(), placeManager.getPlaceCount(),
                    reviewManager.getAllReviews(), reviewManager.getReviewCount(),
                    lat, lng, hasCoords, discoveryService);
            sendJsonResponse(exchange, 200, json);
        }
    }

    /** GET /api/ai/status */
    private class AiStatusApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            String gem = services.AIHelper.getGeminiApiKey();
            String ilmu = services.AIHelper.getApiKey();
            boolean gemOk = gem != null && !gem.isEmpty();
            boolean ilmuOk = ilmu != null && !ilmu.isEmpty();
            sendJsonResponse(exchange, 200,
                    "{\"geminiConfigured\":" + gemOk + ",\"ilmuConfigured\":" + ilmuOk + ",\"globalDiscoveryReady\":true}");
        }
    }

    private class ApiKeysConfigHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if ("GET".equalsIgnoreCase(exchange.getRequestMethod())) {
                sendJsonResponse(exchange, 200, services.ApiConfigService.getStatusJson());
                return;
            }
            if ("POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                String body = readBody(exchange);
                String keyName = extractJsonString(body, "keyName");
                String value = extractJsonString(body, "value");
                sendJsonResponse(exchange, 200, services.ApiConfigService.saveKeyJson(keyName, value));
                return;
            }
            sendJsonResponse(exchange, 405, "{\"error\":\"Method not allowed\"}");
        }
    }

    private class AiChatApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                sendJsonResponse(exchange, 405, "{\"success\":false,\"errorMessage\":\"Method not allowed\"}");
                return;
            }
            String body = readBody(exchange);
            String question = extractJsonString(body, "question");
            String importedContext = extractJsonString(body, "importedContext");

            Place[] places = placeManager.getAllPlaces();
            int placeCount = placeManager.getPlaceCount();
            Review[] reviews = reviewManager.getAllReviews();
            int reviewCount = reviewManager.getReviewCount();

            services.AiChatService.ChatResult chat = chatService.answerQuestion(
                    question, places, placeCount, reviews, reviewCount, importedContext);
            sendJsonResponse(exchange, 200, chat.toJson());
        }
    }

    private class StatsApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            Place[] allPlaces = placeManager.getAllPlaces();
            int gemCount = 0;
            int eatCount = 0;
            int hanCount = 0;
            for (int i = 0; i < allPlaces.length; i++) {
                String type = allPlaces[i].getPlaceType();
                if ("Hidden Gem".equals(type)) gemCount++;
                else if ("Food & Cafe".equals(type)) eatCount++;
                else if ("Hangout Spot".equals(type)) hanCount++;
            }

            Review[] allReviews = reviewManager.getAllReviews();
            int hypeAlertCount = 0;
            for (int i = 0; i < allReviews.length; i++) {
                if (allReviews[i].isHypeFlagged()) hypeAlertCount++;
            }

            String statsJson = "{"
                    + "\"totalPlaces\":" + placeManager.getPlaceCount() + ","
                    + "\"hiddenGems\":" + gemCount + ","
                    + "\"eateries\":" + eatCount + ","
                    + "\"hangouts\":" + hanCount + ","
                    + "\"totalReviews\":" + reviewManager.getReviewCount() + ","
                    + "\"totalUsers\":" + userManager.getUserCount() + ","
                    + "\"hypeAlerts\":" + hypeAlertCount
                    + "}";
            sendJsonResponse(exchange, 200, statsJson);
        }
    }

    private class ReportApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            try {
                String report = reportGenerator.generateSummaryReport();
                String json = "{\"status\":\"SUCCESS\",\"reportFile\":\"reports/summary_report.txt\",\"report\":\""
                        + report.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "")
                        + "\"}";
                sendJsonResponse(exchange, 200, json);
            } catch (Exception e) {
                sendJsonResponse(exchange, 500, "{\"error\":\"" + e.getMessage() + "\"}");
            }
        }
    }

    private class DemoExceptionApiHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            String query = exchange.getRequestURI().getQuery();
            String type = extractParam(query, "type");
            String result;

            try {
                if ("invalid_rating".equalsIgnoreCase(type)) {
                    Review badReview = new Review("R-ERR", "GEM-001", "Tester", 6.5, "Too high!", "2026-11-24", "Community", "", false);
                    reviewManager.addReview(badReview);
                    result = "{\"status\":\"FAIL\",\"message\":\"Should have thrown InvalidRatingException\"}";
                } else if ("not_found".equalsIgnoreCase(type)) {
                    placeManager.getPlaceById("NON-EXISTENT-999");
                    result = "{\"status\":\"FAIL\",\"message\":\"Should have thrown PlaceNotFoundException\"}";
                } else if ("duplicate".equalsIgnoreCase(type)) {
                    Place p = new HiddenGemPlace("GEM-001", "Duplicate Test", "KL", 3.1, 101.6, 5.0, 1, "Desc", "2026", "", "user", 5, "vibe");
                    placeManager.addPlace(p);
                    result = "{\"status\":\"FAIL\",\"message\":\"Should have thrown DuplicatePlaceException\"}";
                } else if ("empty_review".equalsIgnoreCase(type)) {
                    Review emptyReview = new Review("R-ERR2", "GEM-001", "", 4.0, "", "2026-11-24", "Community", "", false);
                    reviewManager.addReview(emptyReview);
                    result = "{\"status\":\"FAIL\",\"message\":\"Should have thrown EmptyReviewException\"}";
                } else if ("invalid_input".equalsIgnoreCase(type)) {
                    Place blankPlace = new HiddenGemPlace("GEM-ERR", "", "", 3.1, 101.6, 5.0, 1, "Desc", "2026", "", "user", 5, "vibe");
                    placeManager.addPlace(blankPlace);
                    result = "{\"status\":\"FAIL\",\"message\":\"Should have thrown InvalidInputException\"}";
                } else if ("login_failed".equalsIgnoreCase(type)) {
                    userManager.authenticate("admin", "wrong_password");
                    result = "{\"status\":\"FAIL\",\"message\":\"Should have thrown LoginFailedException\"}";
                } else if ("ai_service".equalsIgnoreCase(type)) {
                    throw new AIServiceException("ILMU API key missing or network unreachable in config.txt. Offline fallback activated.");
                } else if ("storage_capacity".equalsIgnoreCase(type)) {
                    throw new StorageCapacityException("Maximum storage limit of 1000 places reached in plain array.");
                } else if ("generate_report".equalsIgnoreCase(type)) {
                    reportGenerator.generateSummaryReport();
                    result = "{\"status\":\"REPORT_GENERATED\",\"message\":\"Summary report successfully saved to reports/summary_report.txt!\"}";
                    sendJsonResponse(exchange, 200, result);
                    return;
                } else {
                    result = "{\"status\":\"OK\",\"message\":\"Pass 'type' parameter: invalid_rating, not_found, duplicate, empty_review, invalid_input, login_failed, ai_service, storage_capacity, generate_report\"}";
                }
            } catch (InvalidRatingException e) {
                result = "{\"status\":\"CAUGHT_SUCCESSFULLY\",\"exception\":\"InvalidRatingException\",\"message\":\"" + e.getMessage() + "\"}";
            } catch (PlaceNotFoundException e) {
                result = "{\"status\":\"CAUGHT_SUCCESSFULLY\",\"exception\":\"PlaceNotFoundException\",\"message\":\"" + e.getMessage() + "\"}";
            } catch (DuplicatePlaceException e) {
                result = "{\"status\":\"CAUGHT_SUCCESSFULLY\",\"exception\":\"DuplicatePlaceException\",\"message\":\"" + e.getMessage() + "\"}";
            } catch (EmptyReviewException e) {
                result = "{\"status\":\"CAUGHT_SUCCESSFULLY\",\"exception\":\"EmptyReviewException\",\"message\":\"" + e.getMessage() + "\"}";
            } catch (InvalidInputException e) {
                result = "{\"status\":\"CAUGHT_SUCCESSFULLY\",\"exception\":\"InvalidInputException\",\"message\":\"" + e.getMessage() + "\"}";
            } catch (LoginFailedException e) {
                result = "{\"status\":\"CAUGHT_SUCCESSFULLY\",\"exception\":\"LoginFailedException\",\"message\":\"" + e.getMessage() + "\"}";
            } catch (AIServiceException e) {
                result = "{\"status\":\"CAUGHT_SUCCESSFULLY\",\"exception\":\"AIServiceException\",\"message\":\"" + e.getMessage() + "\"}";
            } catch (StorageCapacityException e) {
                result = "{\"status\":\"CAUGHT_SUCCESSFULLY\",\"exception\":\"StorageCapacityException\",\"message\":\"" + e.getMessage() + "\"}";
            } catch (Exception e) {
                result = "{\"status\":\"ERROR\",\"exception\":\"" + e.getClass().getSimpleName() + "\",\"message\":\"" + e.getMessage() + "\"}";
            }

            sendJsonResponse(exchange, 200, result);
        }
    }
}

