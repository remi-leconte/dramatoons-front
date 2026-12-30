---
paths:
  - "package.json"
  - "package-lock.json"
---

# Dépendances

`overrides` de `package.json` impose à `js-beautify` (amené par `@vue/test-utils`) des versions de `glob` et d'`editorconfig` sans faille connue, qu'il ne demande pas encore. À retirer dès qu'une version de `js-beautify` les demande elle-même ; vérifier par `npm audit`.
