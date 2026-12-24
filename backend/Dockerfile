FROM eclipse-temurin:21-jre-alpine@sha256:5d7689f47d670aca766b9503a70bccc2d73b4eb9221ae8f714ae958313c4ce70
WORKDIR /app
COPY build/libs/*.jar app.jar
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --start-period=40s --interval=5s --timeout=4s --retries=4 \
    CMD wget -q -T 3 -O - http://127.0.0.1:8080/actuator/health | grep -q '"status":"UP"' || exit 1
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
