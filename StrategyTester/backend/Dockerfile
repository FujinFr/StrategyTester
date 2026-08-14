#1 faire le .so

# build
FROM eclipse-temurin:25-jdk AS native
# installer cmake et gcc ( et rm le cache des fichers)
RUN apt-get update && apt-get install -y cmake g++ && rm -rf /var/lib/apt/lists/*
# Set the working directory
WORKDIR /app/library/strategytester
# Copy the source code into the container
COPY engine/ .
# Compile the C++ library
RUN cmake -S . -B build && cmake --build build --target strategytester


#2 le Java

#build
FROM eclipse-temurin:25-jdk AS jar
WORKDIR /app/backend/java/
COPY backend/ .
# compile le java
RUN  ./gradlew bootJar


#3 Link les 2 ET executer
FROM eclipse-temurin:25-jre
WORKDIR /app/backend
# copy la lib
COPY --from=native /app/library/strategytester/build/libstrategytester.* .
# copy le .jar (java compile)
COPY --from=jar /app/backend/java/build/libs/*.jar ./application.jar
EXPOSE 8080
ENTRYPOINT ["java",\
         "--enable-native-access=ALL-UNNAMED",\
         "-Dengine.lib-path=./libstrategytester.so", \
         "-jar", \
         "application.jar"]
