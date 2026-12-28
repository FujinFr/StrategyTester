# prepare env
FROM node:22.24.0-alpine3.24 AS builder
# Set the working directory inside the container
WORKDIR /app
# installe les dependances (en haut car pas besoin de le refaire a chaque fois)
# (Bun installe, Node execute)
COPY --from=oven/bun:1.4.0-alpine /usr/local/bin/bun /usr/local/bin/bun
COPY frontend/package.json frontend/bun.lock frontend/bunfig.toml ./
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile --ignore-scripts
# copier le code (peut changer ==> plus bas dans le cache)
COPY frontend/ .
# build pour voir si ca compile bien
RUN bun run build


# run l'env
FROM nginx:1.31.11-alpine3.24 AS runner
# prends notre nginx.conf (redirige vers index.html (react) quand on va dans le backend (ici on est ds le front))
# la met en config pas principale ==> c'est un bloc server dans un bloc http de l'image
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
# Copy the static build output from the build stage to Nginx's default HTML serving directory
COPY --from=builder /app/dist /usr/share/nginx/html
# Expose port 80 to allow HTTP traffic
EXPOSE 80
