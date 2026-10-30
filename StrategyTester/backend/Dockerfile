# Backend Node : 3 etapes. Contexte = StrategyTester/ (voir docker-compose.yml).
#
#   native ── cmake ──► libstrategytester.so ─┐
#   build  ── tsc   ──► dist/                 ├──► runtime (node + .so + dist + deps prod)
#   deps   ── npm ci --omit=dev ──► node_modules ┘
#
# Toutes les etapes partent de la MEME base Debian (glibc) : une .so compilee sur
# une autre libc (musl/alpine) ne se chargerait pas dans l'image finale.

#1 la lib C++
FROM node:22-bookworm-slim AS native
RUN apt-get update && apt-get install -y --no-install-recommends cmake g++ make \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /src/engine
COPY engine/ .
RUN cmake -S . -B build -DCMAKE_BUILD_TYPE=Release && cmake --build build --target strategytester

#2 le TypeScript -> JavaScript
FROM node:22-bookworm-slim AS build
WORKDIR /src/backend
COPY backend/package.json backend/package-lock.json ./
# lock rejoue a l'identique, scripts d'installation desactives (koffi livre son binaire
# via une dependance optionnelle par plateforme : aucun script n'est necessaire)
RUN npm ci --ignore-scripts
COPY backend/ .
RUN npm run build

#3 les dependances de production seulement
FROM node:22-bookworm-slim AS deps
WORKDIR /src/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

#4 l'image finale
FROM node:22-bookworm-slim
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
