#!/bin/sh
set -eu

: "${API_URL:?API_URL manquante}"

# La valeur est placée entre apostrophes dans du JavaScript : elle ne doit contenir ni ' ni \
envsubst '${API_URL}' < /etc/dramatoons/config.js.template > /usr/share/nginx/html/config.js
