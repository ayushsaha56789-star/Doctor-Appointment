# MediEase in one image: the Angular app is built, packed into the Spring Boot jar and served from
# the same address as the API (no cross-site cookies, no CORS). Everything used here is free.
# Build:  docker build -t mediease .
# Run:    see "Deploy" in README.md for the environment variables.

# 1. The Angular app.
FROM node:24-slim AS app
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY angular.json tsconfig.json tsconfig.app.json ./
COPY public public
COPY src src
RUN npm run build

# 2. The server, with the app as its static files. The tests run in CI, not here.
FROM eclipse-temurin:21-jdk AS server
WORKDIR /build
COPY backend/.mvn .mvn
COPY backend/mvnw backend/pom.xml ./
COPY backend/src src
COPY --from=app /app/dist/mediease/browser src/main/resources/static
RUN ./mvnw -B -q -Dmaven.test.skip=true package && cp target/mediease-backend-*.jar app.jar

# 3. What runs: a Java runtime and the jar, as a user without privileges.
FROM eclipse-temurin:21-jre
RUN useradd --system --uid 10001 --no-create-home mediease
WORKDIR /app
COPY --from=server /build/app.jar app.jar
USER mediease
# Sized for a 512 MB free instance; the platform sets PORT.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=60 -XX:+UseSerialGC -Xss512k -XX:TieredStopAtLevel=1 -XX:+ExitOnOutOfMemoryError"
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
