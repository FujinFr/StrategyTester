#1 la lib C++
FROM node:22.24.0-bookworm-slim AS native
# installs the c++ toolchain and build tools
RUN apt-get update && apt-get install -y --no-install-recommends \
    cmake g++ make git curl zip unzip tar pkg-config ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# vcpkg
ENV VCPKG_ROOT=/opt/vcpkg
RUN git clone https://github.com/microsoft/vcpkg "$VCPKG_ROOT" \
    && git -C "$VCPKG_ROOT" checkout b94b6bdc326c0faea9070b4862e0e0d4e4ac5396 \
    && "$VCPKG_ROOT/bootstrap-vcpkg.sh" --disableMetrics
COPY engine/vcpkg.json .
RUN "$VCPKG_ROOT/vcpkg" install --x-install-root=/src/engine/vcpkg_installed

# The library
WORKDIR /src/engine
COPY engine/ .
RUN cmake -S . -B build -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_TOOLCHAIN_FILE="$VCPKG_ROOT/scripts/buildsystems/vcpkg.cmake" \
    -DVCPKG_INSTALLED_DIR=/src/engine/vcpkg_installed \
    && cmake --build build --target strategytester

#2 le TypeScript -> JavaScript
FROM node:22.24.0-bookworm-slim AS build
WORKDIR /src/backend
# Bun installe, Node execute
COPY --from=oven/bun:1.4.0-slim /usr/local/bin/bun /usr/local/bin/bun
COPY backend/package.json backend/bun.lock backend/bunfig.toml ./
# lock rejoue a l'identique, scripts d'installation desactives (koffi livre son binaire
# via une dependance optionnelle par plateforme : aucun script n'est necessaire)
RUN bun install --frozen-lockfile --ignore-scripts
COPY backend/ .
RUN bun run build

#3 les dependances de production seulement
FROM node:22.24.0-bookworm-slim AS deps
WORKDIR /src/backend
COPY --from=oven/bun:1.4.0-slim /usr/local/bin/bun /usr/local/bin/bun
COPY backend/package.json backend/bun.lock backend/bunfig.toml ./
RUN bun install --frozen-lockfile --production --ignore-scripts

#4 l'image finale
FROM node:22.24.0-bookworm-slim
ENV NODE_ENV=production \
    PORT=8080 \
    ENGINE_LIB_PATH=/app/libstrategytester.so
WORKDIR /app
COPY --from=native /src/engine/build/libstrategytester.so ./
COPY --from=deps /src/backend/node_modules ./node_modules
COPY --from=build /src/backend/dist ./dist
COPY backend/package.json ./
# jamais root dans le conteneur
USER node
EXPOSE 8080
CMD ["node", "dist/main.js"]
