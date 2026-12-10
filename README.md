# SpotGem — Global Interactive Hidden Gem & Anti-Hype Atlas
**Universiti Malaya (UM) · Faculty of Computer Science & Information Technology (FCSIT)**  
**Fundamentals of Programming (FOP) Project & Hackathon**  
**Track 7: Community & Social Impact · SDG 11 (Sustainable Cities) & SDG 8 (Decent Work & Economic Growth)**

---

## 1. Project Overview
**SpotGem** is a community-driven, worldwide local discovery and anti-hype mapping platform built on a pure Java backend (`com.sun.net.httpserver.HttpServer`) and a modern HTML5/CSS3/JavaScript + Leaflet interactive web GUI.

Key Features:
1. **Worldwide Interactive Map & Discovery (`Explore World`):** Browse curated spots, click anywhere or jump to any city worldwide (e.g., Tokyo, London, Seoul, Kuala Lumpur) using live OpenStreetMap + Photon search, and detect current location via browser GPS with IP geolocation fallback.
2. **Ask Maps AI Web Assistant:** Answers location queries worldwide with structured map cards, directions links, one-click pin saving, Google/Reddit/TikTok insights (via Gemini Google Search Grounding when `GEMINI_API_KEY` is configured), and automatic worldwide OpenStreetMap + Wikipedia + Saved Catalog fallback.
3. **Community Feed (`SpotGem Community`):** File-backed social feed (`data/community.txt`) supporting Trip Reviews, Live Updates, Community Questions, Photos, 2-level nested replies, likes, and contributor account profiles.
4. **AI Anti-Hype & Social Verifier (`Analyze` / `Verify`):** Routes AI analysis through `AIHelper.ask(prompt)`, flags sponsored/influencer hype patterns, extracts structured place details from captions, and logs every AI prompt/response to `data/ai_log.txt`.
5. **Weather-Aware Trip Planner & Analytics:** Fetches real-time worldwide Open-Meteo forecasts (`WeatherService.java`) and writes structured reports to `reports/summary_report.txt` (`ReportGenerator.java`).

---

## 2. Mandatory UM FOP Rubric Compliance Checklist

| Requirement | Implementation Detail | Source File |
| :--- | :--- | :--- |
| **Backend: Java Only** | 100% pure Java backend (models, managers, File I/O, exceptions, HTTP API server). | `src/**/*.java` |
| **No Java Collections** | Zero `ArrayList`, `LinkedList`, `HashMap`, or `java.util.*` collection classes anywhere in Java code. | `PlaceManager.java`, `ReviewManager.java`, `UserManager.java`, `CommunityService.java` |
| **Plain Arrays Only** | All collections stored in plain 1D Java arrays (`Place[]`, `Review[]`, `User[]`, `Post[]`) with explicit integer counter variables and manual array shifting/resizing. | `PlaceManager.java`, `ReviewManager.java`, `UserManager.java` |
| **Inheritance & Polymorphism** | Abstract `Place` -> `HiddenGemPlace`, `EateryPlace`, `HangoutSpot`; Abstract `User` -> `CommunityMember`, `GemSpotterAdmin`. Overrides `getPlaceType()`, `calculateAuthenticityScore()`, `getSpecificAttributeSummary()`, `toFileString()`, `toJson()`, `getRoleTitle()`, `canModerateReviews()`. | `src/models/*.java` |
| **Custom Exceptions** | `AIServiceException`, `InvalidRatingException`, `DuplicatePlaceException`, `PlaceNotFoundException`, `EmptyReviewException`, `StorageCapacityException`, `InvalidInputException`, `LoginFailedException`, `InvalidDataFormatException`. | `src/exceptions/*.java` |
| **Single AIHelper Entry Point** | Mandatory `AIHelper.ask(String prompt)` using `HttpURLConnection` and String-based JSON parsing with `AIServiceException` fallback and `data/ai_log.txt` logging. | `src/services/AIHelper.java` |
| **File I/O (.txt)** | Full UTF-8 read/write persistence & restart reload for `data/places.txt`, `data/reviews.txt`, `data/users.txt`, `data/community.txt`, `data/ai_log.txt`, and `reports/summary_report.txt`. | `FileStorageService.java`, `CommunityService.java`, `ReportGenerator.java` |
| **Connected GUI** | HTML5/CSS3/JS + Leaflet interactive frontend served by and posting directly to Java `SpotGemServer` on port `8080`. | `web/*`, `src/server/SpotGemServer.java` |

---

## 3. Quick Start

1. **Windows:** Double-click `run.bat` (or run `bash run.sh` on macOS/Linux).
2. Wait for `>>> SpotGem Server running at http://localhost:8080/` and open **http://localhost:8080/**.
3. Optional AI API Keys: copy `data/config.example.txt` to `data/config.txt` and insert `GEMINI_API_KEY=...` or `ILMU_API_KEY=...` (do not commit real keys).
4. **Run Automated FOP Verification Suite:** Double-click `test.bat` (or run `bash test.sh`) to run `test.ExceptionAndArrayDemo`.
