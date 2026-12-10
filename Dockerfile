FROM eclipse-temurin:21-jdk AS build
WORKDIR /app
COPY src ./src
RUN mkdir -p bin && find src -name "*.java" -print0 | xargs -0 javac -encoding UTF-8 -d bin
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/bin ./bin
COPY data ./data
COPY web ./web
RUN mkdir -p reports
ENV PORT=8080
EXPOSE 8080
CMD ["sh", "-c", "java -Dfile.encoding=UTF-8 -Dspotgem.port=${PORT:-8080} -cp bin Main"]
