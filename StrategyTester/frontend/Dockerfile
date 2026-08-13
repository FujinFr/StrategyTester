# liste toutes les étapes pour créer l'environnement isole du code
# ici c'est pour le frontend et definit comment le preparer et le build


# prepare env

FROM node:22-alpine AS builder
# Set the working directory inside the container
WORKDIR /app

# installe les dependances (en haut car pas besoin de le refaire a chaque fois)
COPY frontend/package.json frontend/package-lock.json* ./
RUN  --mount=type=cache,target=/root/.npm npm ci  --ignore-scripts

# copier le code (peut changer ==> plus bas dans le cache)
COPY frontend/ .
# build pour voir si ca compile bien
RUN npm run build


# run l'env

FROM nginx:alpine AS runner

# prends notre nginx.conf (redirige vers index.html (react) quand on va dans le backend (ici on est ds le front))
# la met en config pas principale ==> c'est un bloc server dans un bloc http de l'image
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf

# Copy the static build output from the build stage to Nginx's default HTML serving directory
COPY --from=builder /app/dist /usr/share/nginx/html

# Expose port 80 to allow HTTP traffic
EXPOSE 80
