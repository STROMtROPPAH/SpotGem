# SpotGem / LepakLah: Community Hidden Gem Discovery & Anti-Hype Platform
**Universiti Malaya (UM) · Faculty of Computer Science & Information Technology (FCSIT)**  
**Fundamentals of Programming (FOP) Project & Hackathon (Sem 1 2026/2027)**  
**Track 7: Community & Social Impact · SDG 11 (Sustainable Cities) & SDG 8 (Decent Work & Economic Growth)**

---

## 1. Project Overview & Pitch
**SpotGem** is a community-driven, anti-hype interactive mapping platform designed to solve a modern digital dilemma:
Whenever students and everyday people look for hangout spots, cafes, restaurants, or study places, mainstream maps (like Google Maps) are cluttered with commercial ads, while social platforms (TikTok/Reddit) are flooded with sponsored influencer hype and fake reviews.

SpotGem empowers the local community to:
1. **Discover & Pin Genuine Hidden Gems:** Independent, low-key spots (cafes, study lofts, nature spots) with high authenticity.
2. **AI Anti-Hype & Social Review Fact-Checker (Track 7 AI Feature):** Route all AI requests through `AIHelper.ask(prompt)`. The built-in AI analyzes hype triggers, detects marketing/sponsored language, flags potential overhyped traps, and provides a clear community verdict.
3. **AI Spot Extractor from Social Media Links:** Automatically extracts the place name, category, and location hint from free-form posts and pins them to the map with one click.
4. **Honest Community Reviews & Status:** Share un-sponsored ratings and real feedback to support local micro-businesses.
5. **Automated Analytics Reports:** Generates structured summary reports directly into `reports/summary_report.txt`.
6. **Community Review Insights:** Summarizes the notes saved in SpotGem and shows strengths and watch-outs. It does not claim to read outside review platforms.
7. **Weather-aware Trip Planner:** Compares public transport, walking, and driving directions, checks a short destination forecast, and links to live Google Maps directions.
8. **AI Map Guide:** Answers from saved places and community notes first. When a specific requested place or dish is missing, it searches OpenStreetMap listings through Photon and asks ILMU to explain the results. If ILMU is unavailable, the guide can still show clearly labeled map listings.
9. **Community-shared media links:** Contributors can attach a public post, photo, or video link to a saved community note so it appears with the place on the map.
10. **Student-friendly discovery:** Search place descriptions, price tiers, Wi-Fi, and community notes for budget and study options. Offers are community-reported and must be confirmed with the business.

The planner uses a straight-line distance as a rough reference; Google Maps supplies route geometry and current route options. SpotGem cannot independently verify a free bus fare, transit availability, fare, or travel time. It opens walking, transit, and driving options so the user can compare them. SpotGem has no verified shade-coverage dataset, so it flags weather concerns and can link to a covered-walkway search, but cannot guarantee a shaded path. Forecasts are provided by Open-Meteo and may be unavailable without an internet connection.

Ask Maps uses saved SpotGem records first. If meaningful terms in a question are not represented in the place catalog, the Java backend makes a user-triggered query to the public Photon service, which searches OpenStreetMap data. Results include a place name, map category, location, and OpenStreetMap source link. They are external map listings, not SpotGem endorsements: this source does not provide verified review text, ratings, popularity, current opening hours, or authenticity. The backend caches the last query briefly, limits request frequency, and falls back to saved data if the provider is unavailable. Photon is a public service with no availability guarantee and may throttle excessive use. The shared-media feature stores a link and does not download or host the linked photo/video.

---

## 2. Mandatory UM FOP Rubric Compliance Checklist

| Requirement | Implementation Detail | Source File |
| :--- | :--- | :--- |
| **Backend: Java Only** | 100% written in pure Java (classes, exceptions, File I/O, server). | `src/**/*.java` |
| **No Java Collections** | `ArrayList`, `LinkedList`, `HashMap` are strictly **NOT** used anywhere to store objects. | `PlaceManager.java`, `ReviewManager.java` |
| **Plain Arrays Only** | Managed via plain arrays (`Place[]`, `Review[]`) with integer counter variables and manual shifting/resizing. | `PlaceManager.java` (`places[placeCount++]`) |
| **Inheritance & Polymorphism** | Abstract parent `Place` with overridden methods in `HiddenGemPlace`, `EateryPlace`, and `HangoutSpot`. Second hierarchy: `User` -> `CommunityMember`, `GemSpotterAdmin`. | `src/models/*.java` |
| **Custom Exceptions** | Implements the six rubric exceptions (`AIServiceException`, `InvalidRatingException`, `DuplicatePlaceException`, `PlaceNotFoundException`, `EmptyReviewException`, `StorageCapacityException`), plus input, authentication, and data-format exceptions used by the application. | `src/exceptions/*.java` |
| **Mandatory AI Helper** | Exactly ONE AI helper class (`AIHelper`) with method `String ask(String prompt)`. AI requests use `HttpURLConnection` and String-based JSON parsing (no JSON libraries). Internet map lookup is separate and does not replace this path. | `src/services/AIHelper.java`, `InternetPlaceSearchService.java` |
| **API Key in config.txt** | Reads the ILMU API key from `data/config.txt`. Real key never hardcoded in source code. | `data/config.txt` |
| **AIServiceException Fallback** | When key or internet is missing, `AIHelper` throws `AIServiceException`; caught cleanly with offline fallback. | `AiHypeAnalyzerService.java` |
| **AI Logging** | Every AI request and reply is saved to `data/ai_log.txt`. | `data/ai_log.txt` |
| **File I/O (.txt)** | Reads and writes delimited records to `places.txt` and `reviews.txt`. Full state restoration on restart. | `FileStorageService.java` |
| **Report Generation** | Generates formatted analytics summary to `reports/summary_report.txt`. | `ReportGenerator.java` |
| **GUI Required** | Modern interactive map GUI (Leaflet.js + HTML5/CSS3) connected via lightweight JDK `HttpServer`. | `web/*`, `SpotGemServer.java` |

---

## 3. Team Workload Division (For 4 Members & Video Presentation)

| Member | Role | Key Classes Built | What to Explain in Video |
| :--- | :--- | :--- | :--- |
| **Leader (Member 1)** | Server & Integration | `Main.java`, `SpotGemServer.java` | System introduction, how Java built-in `HttpServer` connects the GUI frontend to the Java backend without external frameworks. |
| **Member 2** | Data Models & Arrays | `Place.java`, `HiddenGemPlace.java`, `EateryPlace.java`, `HangoutSpot.java`, `User.java`, `Review.java`, `PlaceManager.java` | Inheritance hierarchy, polymorphic method overrides (`getPlaceType()`, `calculateAuthenticityScore()`), and using plain arrays (`Place[] places`, `int placeCount`) instead of `ArrayList`. |
| **Member 3** | File I/O & Custom Exceptions | `FileStorageService.java`, `ReportGenerator.java`, all custom exception classes in `src/exceptions/` | Saving/loading `.txt` files with `BufferedReader`/`PrintWriter`, demonstrating custom exceptions thrown & caught (`InvalidRatingException`, `DuplicatePlaceException`, etc.), and report generation to `reports/`. |
| **Member 4** | AI Integration & Hype Check | `AIHelper.java`, `AiHypeAnalyzerService.java`, `SocialMediaFetcherService.java` | How `AIHelper.ask(prompt)` connects to ILMU using `HttpURLConnection`, String-based JSON parsing, `ai_log.txt` logging, and how `AIServiceException` triggers the offline fallback engine. |

---

## 4. How to Run

### Method 1: Double-click Windows Script (Recommended)
For live ILMU AI, add your API key to `data/config.txt` as `ILMU_API_KEY=...`. Create the key in the ILMU Console and keep it private. Without a configured key, the application uses its offline fallback. The selected model is `ilmu-mini-v3.3`; ILMU documents it as a pay-as-you-go model, so requests may use account credits.

The social link scanner may read basic public page metadata when a platform allows it; public Reddit details may also include comments when returned. It does not import Google Maps reviews or photos, TikTok comments, or a cross-platform review feed. Private posts, blocked pages, and inaccessible comments cannot be read. For a dependable evidence trail, contributors can paste text they have permission to share and attach its public link to a SpotGem community note. If a link contains no readable text, the verifier returns “not enough evidence” instead of inventing a review.

Simply double-click:
```
run.bat
```
This automatically compiles all Java files and starts the application. Your default web browser will open to:
`http://localhost:8080`

### Method 2: Run the Rubric Verification Test Suite (For Video Demo)
Double-click:
```
test.bat
```
Or run in terminal:
```powershell
java -cp bin test.ExceptionAndArrayDemo
```
This compiles the project and runs automated tests demonstrating:
1. Inheritance & Polymorphism
2. Plain arrays (add, search, delete & shift)
3. All custom exceptions properly thrown and caught (including `AIServiceException`)
4. AI feature execution with offline fallback
5. Report generation to `reports/summary_report.txt`

---

## 5. File Formats Specification

### `data/places.txt`
Delimited by pipe (`|`):
```
[CATEGORY_CODE]|[ID]|[NAME]|[ADDRESS]|[LATITUDE]|[LONGITUDE]|[RATING]|[REVIEW_COUNT]|[DESCRIPTION]|[DATE_ADDED]|[PHOTO_URL]|[SUBCLASS_FIELD_1]|[SUBCLASS_FIELD_2]|[SUBCLASS_FIELD_3]|[SUBCLASS_FIELD_4]
```
Example:
```
GEM|GEM-001|The Zhongshan Building Vinyl Attic|Jalan Rotan, Kampung Attap, KL|3.1388|101.6962|4.9|18|An artsy indie heritage compound.|2026-10-12|https://...|fariz_um|9|Vintage Retro & Cozy Arts
EAT|EAT-001|Warung Mee Tarik Pasar Seni|34 Jalan Sultan, KL|3.1425|101.6970|4.7|45|Hand-pulled fresh noodles.|2026-09-15|https://...|Chinese Muslim|$|true|Braised Beef Lamian
```

### `data/reviews.txt`
```
[REVIEW_ID]|[PLACE_ID]|[AUTHOR]|[RATING]|[COMMENT]|[DATE]|[SOURCE_PLATFORM]|[SOURCE_LINK]|[IS_HYPE_FLAGGED]
```
Example:
```
REV-001|GEM-001|student_dan|5.0|Super chill place. Barely anyone knows about the upstairs vinyl corner.|2026-11-01|Community|N/A|false
```

### `data/config.txt`
```
ILMU_API_KEY=YOUR_ILMU_API_KEY_HERE
```

### `data/ai_log.txt`
Logs every prompt sent to AI, timestamp, and AI reply.


