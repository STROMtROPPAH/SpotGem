# AI Coding Instructions — SpotGem (UM WIX1002 FOP Hackathon)

You are editing **SpotGem**, a Universiti Malaya (UM) Fundamentals of Programming (FOP) group project (**Track 7: Community & Social Impact · SDG 11 & SDG 8**).

**Before modifying ANY Java file in `src/`, you MUST follow every rule below. Breaking these rules causes automatic rubric mark deductions.**

---

## 1. Mandatory Coding Restrictions (Java Backend)
- **NO Java Collections Framework:** Do **NOT** import or use `ArrayList`, `LinkedList`, `HashMap`, `HashSet`, `List`, `Map`, `Set`, `Vector`, `Collections`, or `java.util.regex` anywhere in `src/`.
- **Plain Arrays Only:** Store all objects in plain 1D Java arrays with a separate `int` counter variable:
  - `Place[] places` + `int placeCount` (`PlaceManager.java`)
  - `Review[] reviews` + `int reviewCount` (`ReviewManager.java`)
  - `User[] users` + `int userCount` (`UserManager.java`)
  - Use manual `for` loops for searching, adding, resizing (`System.arraycopy`), and deleting (element shifting).
- **Beginner-Friendly Java (Week 1–10):** Use standard Java fundamentals (variables, loops, conditionals, methods, classes, inheritance, polymorphism, custom exceptions, `BufferedReader`/`PrintWriter` file I/O). Avoid streams, lambdas, or third-party Java libraries.
- **No External Libraries:** Zero Maven/Gradle dependencies, zero external JARs, zero external JSON libraries (parse JSON with `String.indexOf()` and `substring()`).

---

## 2. Architecture & Inheritance Rules
- **Backend = Java Only (`src/`):** All business logic, validation, file I/O, and AI calls live in Java.
- **Frontend = HTML/CSS/JS (`web/`):** Connected to Java via `com.sun.net.httpserver.HttpServer` (`SpotGemServer.java`).
- **Inheritance & Polymorphism:** Keep and extend the two abstract parent hierarchies:
  - `Place` (abstract) → `HiddenGemPlace`, `EateryPlace`, `HangoutSpot`
  - `User` (abstract) → `CommunityMember`, `GemSpotterAdmin`

---

## 3. Custom Exceptions (Must Be Thrown & Caught)
Use the custom exception classes in `src/exceptions/` for invalid states—never silently ignore errors:
- `InvalidRatingException` (ratings outside `1.0` – `5.0`)
- `DuplicatePlaceException` (duplicate place ID or name + address)
- `PlaceNotFoundException` (missing place or review ID)
- `EmptyReviewException` (blank reviewer name or comment)
- `InvalidInputException` (blank place name/address or invalid user registration)
- `LoginFailedException` (invalid username/password)
- `AIServiceException` (missing API key or network failure)
- `StorageCapacityException` (plain array max capacity reached)
- `InvalidDataFormatException` (corrupted `.txt` line during file load)

---

## 4. AI Integration Rules (`AIHelper`)
- **Single AI Entry Point:** Route **every** AI call through `AIHelper.ask(String prompt)` in `src/services/AIHelper.java`.
- **HTTP & JSON:** Use `java.net.HttpURLConnection` and build/parse JSON with plain `String` methods (`indexOf`, `substring`).
- **API Key Safety:** Read the Gemini API key from `data/config.txt`. **NEVER** hardcode an API key in `.java` files or commit `data/config.txt` to GitHub/submission ZIPs.
- **Fallback Required:** If the key or internet is unavailable, `AIHelper` throws `AIServiceException`. Catch it and fall back cleanly (e.g. offline NLP in `AiHypeAnalyzerService`) so the app never crashes.
- **Logging:** Log every AI reply to `data/ai_log.txt`.

---

## 5. File I/O Persistence Rules
- All application data must be saved to `.txt` files and reloaded on restart via `FileStorageService.java`:
  - `data/places.txt`
  - `data/reviews.txt`
  - `data/users.txt`
  - `data/ai_log.txt`
  - `reports/summary_report.txt` (via `ReportGenerator.java`)

---

## 6. How to Compile & Verify After Any Edit
Run the rubric verification suite before finishing:
```powershell
javac -d bin src\Main.java src\exceptions\*.java src\models\*.java src\services\*.java src\server\*.java src\test\*.java
java -cp bin test.ExceptionAndArrayDemo
```
Or double-click `test.bat` (tests) and `run.bat` (full web GUI at `http://localhost:8080`).
