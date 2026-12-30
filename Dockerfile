FROM node:24.24.0-alpine3.24 AS base

WORKDIR /app

FROM base AS dev

RUN apk add --no-cache git openssh-client

COPY package*.json ./
RUN npm install

COPY . .

EXPOSE 5173

CMD ["npm", "run", "dev", "--", "--host"]

FROM base AS builder

COPY package*.json ./
RUN npm ci

COPY . .

ARG APP_VERSION=dev
RUN npm run build

FROM nginx:1.31.11-alpine3.24 AS prod

COPY --from=builder /app/dist /usr/share/nginx/html

# L'image nginx ne remplace dans son modèle que les variables définies : facultative, celle-ci l'est toujours, vide
ENV SENTRY_ORIGIN=
# Rempli au démarrage par l'image nginx, avec API_URL et SENTRY_ORIGIN
COPY ./docker/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY ./docker/config.js.template /etc/dramatoons/config.js.template
COPY --chmod=755 ./docker/40-config-js.sh /docker-entrypoint.d/40-config-js.sh

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]