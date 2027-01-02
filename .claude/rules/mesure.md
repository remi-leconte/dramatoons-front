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
- Tout envoi passe par `envoyer()`, seul endroit qui vérifie le refus et les pages exclues (`meta.sansMesure`, `meta.lienDeMail`).
- Le serveur n'accepte comme page qu'un chemin d'un seul mot, en minuscules et tirets : une route publique d'une autre forme ne serait pas comptée.
