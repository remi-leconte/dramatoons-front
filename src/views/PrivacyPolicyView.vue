<script setup lang="ts">
import { ref } from 'vue'
import { choisirMesure, mesureRefusee } from '@/services/mesure'

const refusee = ref(mesureRefusee())
const choixNonRetenu = ref(false)

const changerChoix = () => {
  refusee.value = !refusee.value
  choixNonRetenu.value = !choisirMesure(refusee.value)
}
</script>

<template>
  <div class="privacy-container">
    <div class="privacy-card">
      <h1>Politique de confidentialité</h1>
      <p class="last-updated">Dernière mise à jour : 2 janvier 2027</p>

      <p>
        <strong>Dramatoons</strong> (<a href="https://dramatoons.ovh" target="_blank" rel="noopener"
          >https://dramatoons.ovh</a
        >) est un projet personnel de suivi et de gestion de webtoons.
      </p>

      <h2>1. Données collectées</h2>
      <p>Nous collectons uniquement les informations nécessaires au fonctionnement du service :</p>
      <ul>
        <li>
          <strong>Informations de compte :</strong> nom d'utilisateur, et adresse e-mail si vous la
          donnez (elle sert à récupérer votre mot de passe).
        </li>
        <li>
          <strong>Données d'utilisation :</strong> Progression de lecture (statut de lecture,
          chapitres sauvegardés, notes personnelles).
        </li>
        <li>
          <strong>Journaux du serveur :</strong> traces techniques des visites et des erreurs,
          décrites à la section 4.
        </li>
        <li>
          <strong>Erreurs du site :</strong> détails techniques d'une erreur imprévue, décrits à la
          section 5.
        </li>
        <li>
          <strong>Fréquentation du site :</strong> statistiques anonymes des visites, décrites à la
          section 6.
        </li>
      </ul>

      <h2>2. Utilisation des données</h2>
      <p>Les données collectées sont strictement utilisées pour :</p>
      <ul>
        <li>Permettre la création et la gestion de votre compte utilisateur.</li>
        <li>
          Enregistrer vos notes et votre avancement de lecture, consultables sur le site et dans
          l'extension navigateur.
        </li>
        <li>Protéger le site et comprendre ses pannes, grâce aux journaux du serveur.</li>
        <li>Prévenir l'administrateur d'une erreur du site, pour qu'il la corrige.</li>
        <li>Connaître la fréquentation du site, pour savoir quoi améliorer.</li>
      </ul>

      <h2>3. Partage des données</h2>
      <p>
        Aucune donnée personnelle n'est vendue, louée ou transmise à des tiers à des fins
        commerciales ou publicitaires.
      </p>

      <h2>4. Journaux du serveur</h2>
      <p>
        Comme tout site, Dramatoons garde une trace technique de son activité, sur son propre
        serveur. Elle sert uniquement à la sécurité du site (repérer et bloquer une attaque) et à
        comprendre ses pannes, jamais à suivre vos lectures ni à mesurer la fréquentation.
      </p>
      <ul>
        <li>
          <strong>Journal des accès :</strong> pour chaque visite, votre adresse IP, la date et
          l'heure, la page demandée, la réponse du site et le type de navigateur. Les échanges de
          l'extension avec Dramatoons sont notés de la même façon.
        </li>
        <li>
          <strong>Journal des erreurs :</strong> quand un problème survient, les détails techniques
          utiles pour le comprendre, qui peuvent contenir votre adresse IP, votre nom d'utilisateur,
          votre adresse e-mail et l'adresse complète de la page demandée et de celle d'où vous
          venez, recherche comprise.
        </li>
        <li>
          <strong>Durée :</strong> ces journaux sont gardés 6 mois au plus, puis effacés
          automatiquement.
        </li>
      </ul>

      <h2>5. Suivi des erreurs</h2>
      <p>
        Quand le site rencontre une erreur imprévue, sur le serveur ou dans votre navigateur, ou
        quand il repère une possible copie de votre session de l'extension, les détails techniques
        sont transmis à un outil de suivi des erreurs installé sur le serveur de Dramatoons. Ils
        servent uniquement à prévenir l'administrateur et à corriger le problème.
      </p>
      <ul>
        <li>
          <strong>Ce qui est gardé :</strong> la date, le message technique de l'erreur, l'endroit
          du site où elle s'est produite, la version du site et, selon le cas, le type de navigateur
          ; si vous étiez connecté, le numéro de votre compte et votre nom d'utilisateur.
        </li>
        <li>
          <strong>Ce que le site n'y joint pas :</strong> votre adresse e-mail, votre adresse IP,
          votre mot de passe et ce que vous saisissez. Le message technique d'une erreur peut
          cependant contenir une donnée qui vous concerne. L'e-mail qui prévient l'administrateur ne
          contient ni ce message, ni votre nom d'utilisateur, ni le numéro de votre compte.
        </li>
        <li>
          <strong>Durée :</strong> le détail d'une erreur, message technique et nom d'utilisateur
          compris, est gardé 90 jours au plus. Le numéro du compte, sans nom, peut être gardé plus
          longtemps.
        </li>
      </ul>

      <h2>6. Mesure de la fréquentation</h2>
      <p>
        Dramatoons compte ses visites avec un outil installé sur son propre serveur. Les
        statistiques sont anonymes, ne servent qu'à ce site, ne sont transmises à personne et ne
        sont reliées ni à votre compte ni à d'autres données. L'outil ne dépose aucun cookie.
      </p>
      <ul>
        <li>
          <strong>Ce qui est compté :</strong> d'un côté, les visites, avec le nom du site d'où
          elles viennent, le navigateur, le système, la taille d'écran, le pays et la langue ; de
          l'autre, les pages vues et les webtoons publiés ouverts. Les deux sont séparés : rien ne
          dit quel visiteur a ouvert une page ou un webtoon. L'administration n'est pas comptée, ni
          une page dont le lien, reçu par e-mail, contient un code secret (validation de votre
          adresse, nouveau mot de passe).
        </li>
        <li>
          <strong>Ce qui sert à reconnaître une visite :</strong> votre adresse IP, raccourcie avant
          d'arriver à l'outil, et votre type de navigateur, pour ne pas compter deux fois la même
          page. L'outil les garde en mémoire le temps de la visite, qui se termine après 8 heures
          sans rien de nouveau. S'il s'arrête pendant ce temps, il les enregistre avec les pages et
          les webtoons déjà vus, puis les efface à son redémarrage.
        </li>
        <li>
          <strong>Robots :</strong> pour un robot, ou un visiteur pris pour un robot, le type de
          navigateur, la page ou le webtoon ouvert et l'heure sont gardés environ 30 jours, sans
          adresse IP.
        </li>
        <li><strong>Durée :</strong> les statistiques sont gardées environ 750 jours.</li>
        <li>
          <strong>Votre choix :</strong> vous pouvez refuser d'être compté, avec ou sans compte.
          Votre navigateur retient ce choix jusqu'à ce que les données du site soient effacées, par
          vous ou par lui. Il est à refaire sur chaque navigateur que vous utilisez.
        </li>
      </ul>
      <p v-if="refusee">Vos visites ne sont pas comptées avec ce navigateur.</p>
      <button type="button" class="btn btn-secondary" @click="changerChoix">
        {{ refusee ? 'Compter de nouveau mes visites' : 'Ne plus compter mes visites' }}
      </button>
      <p v-if="choixNonRetenu" class="error-alert choix-non-retenu" role="alert">
        Votre navigateur n'a pas pu retenir ce choix : il ne vaut que jusqu'au prochain chargement
        du site.
      </p>

      <h2>7. Extension navigateur Dramatoons Highlighter</h2>
      <p>
        L'extension fonctionne sur Firefox, Chrome et les autres navigateurs basés sur Chromium.
        Elle ne communique qu'avec l'API de Dramatoons (<code>api.dramatoons.ovh</code>).
      </p>
      <ul>
        <li>
          <strong>Ce qu'elle transmet :</strong> à l'API de Dramatoons seulement, votre login et
          votre mot de passe au moment de la connexion, puis ses jetons de session à chaque échange,
          uniquement pour vous authentifier.
        </li>
        <li>
          <strong>Ce qu'elle garde dans votre navigateur :</strong> les jetons de session, jusqu'à
          votre déconnexion ; pour chaque onglet où vous l'activez, la liste des webtoons de votre
          bibliothèque, oubliée quand vous la désactivez, fermez l'onglet ou vous déconnectez.
        </li>
        <li>
          <strong>Ce qu'elle ne fait pas :</strong> elle lit le texte des pages des onglets où vous
          l'activez, pour y surligner vos webtoons, mais n'en envoie rien, ni à Dramatoons ni à un
          tiers. Elle ne collecte ni historique de navigation ni donnée d'autres sites. Dans un
          onglet où elle n'est pas activée, elle ne fait rien.
        </li>
      </ul>

      <h2>8. Vos droits et contact</h2>
      <p>
        Conformément à la réglementation sur la protection des données (RGPD), vous disposez d'un
        droit d'accès, de modification et de suppression de vos données. Pour toute demande, vous
        pouvez contacter l'administrateur du site à l'adresse suivante :
        <strong>dramatoons@mailo.com</strong>.
      </p>

      <div class="privacy-back">
        <router-link to="/" class="btn-secondary">Retour à l'accueil</router-link>
      </div>
    </div>
  </div>
</template>

<style scoped>
.privacy-container {
  display: flex;
  justify-content: center;
  padding: 40px 20px;
  min-height: 80vh;
}

.privacy-card {
  background: #1a1a1a;
  padding: 40px;
  border-radius: 8px;
  max-width: 800px;
  width: 100%;
  box-shadow: 0 15px 35px rgba(0, 0, 0, 0.5);
  line-height: 1.6;
}

.privacy-card h1 {
  font-size: 2rem;
  margin-bottom: 0.5rem;
  color: #ffffff;
}

.last-updated {
  font-size: 0.85rem;
  color: #888;
  margin-bottom: 2rem;
}

.privacy-card h2 {
  font-size: 1.25rem;
  margin-top: 1.8rem;
  margin-bottom: 0.8rem;
  color: #e50914;
}

.privacy-card p,
.privacy-card li {
  color: #ccc;
  font-size: 0.95rem;
}

.privacy-card ul {
  padding-left: 20px;
  margin-bottom: 1rem;
}

.privacy-card code {
  background: #252525;
  padding: 2px 6px;
  border-radius: 4px;
  color: #e50914;
}

.privacy-card a {
  color: #e50914;
  text-decoration: none;
}

.privacy-card a:hover {
  text-decoration: underline;
}

.privacy-card .choix-non-retenu {
  margin-top: 1rem;
  color: #ffffff;
}

.privacy-back {
  margin-top: 2.5rem;
  padding-top: 1.5rem;
  border-top: 1px solid #333;
}
</style>
