FROM eclipse-temurin:21-jdk AS build
WORKDIR /app
COPY src ./src
RUN mkdir -p bin && find src -type f -name '*.java' -print0 | xargs -0 javac --add-modules jdk.httpserver -d bin

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/bin ./bin
COPY data/places.txt data/reviews.txt ./data/
COPY web ./web
RUN mkdir -p /app/reports
CMD ["sh", "-c", "java --add-modules jdk.httpserver -Dspotgem.port=${PORT:-8080} -cp bin Main"]
