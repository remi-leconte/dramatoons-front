#!/bin/sh
set -eu

: "${API_URL:?API_URL manquante}"

# Vide sans suivi des erreurs
export SENTRY_DSN="${SENTRY_DSN:-}" DEPLOY_ENV="${DEPLOY_ENV:-}"

# Les valeurs sont placées entre apostrophes dans du JavaScript : elles ne doivent contenir ni ' ni \
envsubst '${API_URL} ${SENTRY_DSN} ${DEPLOY_ENV}' < /etc/dramatoons/config.js.template > /usr/share/nginx/html/config.js
