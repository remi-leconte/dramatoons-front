#!/bin/sh
set -eu

: "${API_URL:?API_URL manquante}"
export STAGING_AUTH="${STAGING_AUTH:-}"

# Les valeurs sont placées entre apostrophes dans du JavaScript : elles ne doivent contenir ni ' ni \
envsubst '${API_URL} ${STAGING_AUTH}' < /etc/dramatoons/config.js.template > /usr/share/nginx/html/config.js
