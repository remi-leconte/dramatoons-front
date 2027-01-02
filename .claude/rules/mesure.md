---
paths:
  - "src/services/mesure.ts"
  - "src/vendor/goatcounter/**"
  - "src/router/index.ts"
  - "src/views/PrivacyPolicyView.vue"
  - "src/**/__tests__/mesure.spec.ts"
---

# Mesure de la fréquentation
- Ce qui est compté, ce qui ne l'est pas et le refus : skill `regles-metier`, `frequentation.md`.
- `src/vendor/goatcounter/count.js` est le fichier officiel de GoatCounter, copié tel quel, dans la version installée sur le serveur : il se remplace, il ne se modifie pas, et les outils de style l'ignorent. Il recopie dans chaque envoi les paramètres de l'adresse : une page dont l'adresse porte un code secret ne doit jamais rien envoyer (`meta.lienDeMail`).
- Sans `mesureUrl` (dev), rien n'est chargé ni envoyé.
- Tout envoi passe par `envoyer()`, qui vérifie le refus et que la page est mesurée (`estMesuree()`). `count.js` vérifie aussi le refus, dans le stockage du navigateur.
- Avant d'ajouter une page publique ou de changer la forme de ce qui est envoyé, vérifier dans la documentation d'exploitation, privée (« Statistiques »), que ce sera bien compté.
