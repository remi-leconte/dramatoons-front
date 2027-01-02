#!/bin/sh
set -eu

: "${API_URL:?API_URL manquante}"

# Vides sans suivi des erreurs, ou sans mesure de la fréquentation
export SENTRY_DSN="${SENTRY_DSN:-}" DEPLOY_ENV="${DEPLOY_ENV:-}" MESURE_URL="${MESURE_URL:-}"

# Les valeurs sont placées entre apostrophes dans du JavaScript : elles ne doivent contenir ni ' ni \
envsubst '${API_URL} ${SENTRY_DSN} ${DEPLOY_ENV} ${MESURE_URL}' < /etc/dramatoons/config.js.template > /usr/share/nginx/html/config.js
