# Dramatoons : front

Vue 3.5 (Composition API, `<script setup lang="ts">`), TypeScript, Vite, Pinia, Vue Router, axios. Pas de framework CSS : styles `scoped` et variables dans `src/assets/base.css`. Interface en français, au vouvoiement.

CI, relecture IA, publication, recette, livraison et configuration des serveurs : skill `ci-livraison` (workspace).

## Commandes
Les dépendances ne sont installées que dans le conteneur. Depuis `front/` :

```sh
docker compose up -d                          # dev sur http://dramatoons.local:5173
docker compose exec front npm run type-check
docker compose exec front npm run build       # type-check + build
docker compose exec front npm run lint        # applique --fix
docker compose exec front npm run format
docker compose exec front npm run ci          # vérifications de la CI, sans rien corriger
docker compose exec front npm test            # tests Vitest, un seul passage
docker compose exec front npm run test:unit   # tests Vitest en mode watch
```

`compose.override.yaml` (dev) se superpose à `compose.yaml` ; en recette et en prod, c'est `compose.prod.yaml` avec l'image publiée.

## Configuration
- L'adresse de l'API est lue au démarrage, pas à la construction : la même image sert la recette et la prod. Elle doit être sur le même site que le front (même domaine, en dev le même nom d'hôte), sinon le navigateur n'envoie pas le cookie de session. `public/config.js` (versionné, valeurs du dev : l'API sur le port 8081 du nom d'hôte du site) définit `window.APP_CONFIG` (`apiUrl` ; `erreursDsn` et `environnement`, facultatifs, pour le suivi des erreurs ; `mesureUrl`, facultatif, pour la mesure de la fréquentation), chargé par `index.html` avant l'application et lu par `src/services/api.ts`, `src/services/suiviErreurs.ts` et `src/services/mesure.ts` ; en recette et en prod, nginx le réécrit au démarrage (`docker/40-config-js.sh`, `docker/config.js.template`).
- Politique de contenu (`Content-Security-Policy`, `docker/nginx.conf.template`, rempli au démarrage avec l'adresse de l'API et, si elle est réglée, celle qui reçoit les erreurs) : le navigateur bloque tout ce que la page charge hors du site, de l'API et des couvertures, ainsi que les scripts et styles écrits dans le HTML (`:style` de Vue reste permis ; pour un style fixe, une classe CSS plutôt qu'un attribut `style`, que Vue peut insérer comme du HTML). Une nouvelle source (service, police, image d'un autre site) s'y ajoute. Le serveur de dev ne l'envoie pas : un blocage ne se voit qu'avec l'image de production (`docker build --target prod`, lancée avec `API_URL`) ou en recette.
- Pas de variable `VITE_*` : une nouvelle valeur s'ajoute dans `public/config.js`, `docker/config.js.template`, `docker/40-config-js.sh` et l'`environment` de `compose.prod.yaml` (une valeur facultative, absente en dev, ne va pas dans `public/config.js`).
- Seule exception, la version du site (pied de page, erreurs envoyées) est inscrite à la construction : `vite.config.ts` la met dans `__APP_VERSION__`, `dev` en local.

## Organisation
- `src/services/` :
  - `api.ts` : instance axios unique ; pose le `Content-Type` de chaque méthode (`application/ld+json` pour `POST` et `PUT`, `application/merge-patch+json` pour `PATCH`) et envoie le cookie de session (`withCredentials`). Tout 401 appelle `clear()` du store `auth`, sans redirection : c'est ainsi qu'un onglet dont la session a fini (expirée, déconnectée dans un autre onglet, coupée par l'API après un nouveau mot de passe, compte désactivé) se retrouve déconnecté. Exporte `COVER_BASE_URL` ;
  - `cover.ts` : `coverUrl(image, updated)`, l'adresse d'une couverture, ou `null` sans couverture ;
  - `motDePasse.ts` : `erreurDeLongueur()`, la longueur d'un mot de passe choisi vérifiée avant l'envoi (règle « compte » 9, l'API l'applique de toute façon) ;
  - `tentatives.ts` : le message d'un refus 429, avec l'attente lue dans `Retry-After` : `tropDeTentativesDeConnexion()` (connexion), `tropDeTentatives()` (mot de passe actuel de la suppression du compte), `profilRefuse()` (enregistrement du profil : changements du compte pour le `type` `trop-de-modifications`, sinon mot de passe actuel), `changementImposeRefuse()` (nouveau mot de passe imposé à la connexion : même `type`, sinon tentatives de connexion), `tropDeDemandes()` (limite de tout le site : mot de passe oublié, page dédiée et administration), `tropDInscriptions()` (inscription), `lienRefuse()` (lien de validation redemandé depuis le profil : limite de l'adresse, ou de tout le site pour le `type` `trop-de-liens`) ;
  - `validation.ts` : `messageDuChamp()`, le message d'un refus 422 de l'API pour un champ, affiché sous ce champ ; exceptions : dans l'administration, avec les autres échecs, au-dessus des boutons de la fiche, et pour la couverture, dans la fenêtre d'un webtoon, avec les autres échecs de la fenêtre ; `refusHorsDesChamps()`, vrai si cette réponse refuse aussi autre chose que les champs donnés (message général) ;
  - `email.ts` : `adresseOuNull()`, un champ email vide envoyé `null` (inscription, retrait dans le profil ou l'administration) ; `AVERTISSEMENT_EMAIL`, affiché sous le champ à l'inscription, et dans le profil dès que le champ diffère de l'adresse enregistrée. Un compte sans adresse n'a pas d'`email` dans les réponses de l'API ;
  - `nomUtilisateur.ts` : `REGLE_NOM_UTILISATEUR`, la règle du nom d'utilisateur affichée sous le champ (inscription, profil, administration), et `LONGUEUR_MAX_NOM_UTILISATEUR` (`maxlength`) ; la règle elle-même n'est vérifiée que par l'API ;
  - `etatLecture.ts` : `LIBELLES_ETAT`, le nom affiché de chaque état de lecture, dans l'ordre des choix proposés, et `libelleEtat()`, celui d'un suivi (vide sans état) ; chaque composant garde l'apparence des états (classes, couleurs, minuscules) et ce qu'il affiche pour un suivi sans état ;
  - `date.ts` : `formaterDateHeure()`, une date avec l'heure, ou « - » sans date (administration) ;
  - `suiviErreurs.ts` : envoi des erreurs imprévues à l'outil de suivi, par `@sentry/vue` ; sans `erreursDsn` (dev), rien ne part. Tout `catch` qui peut recevoir autre chose qu'un échec attendu commence par `signalerErreur(error)`, avant tout `return` et hors de tout test sur l'erreur, avec les codes de `DEMANDE_MAL_CONSTRUITE` que la page sait expliquer ; seules exceptions, un stockage du navigateur indisponible ou illisible, et un échec de la mesure de la fréquentation. ESLint l'impose dans les blocs `try … catch` (`no-restricted-syntax`), pas dans les `.catch()` d'une promesse. Les demandes refusées sont regroupées par code, méthode et adresse, numéros exceptés (`fingerprint`). Les échecs attendus sont écartés à un seul endroit, `estAttendue()`, par où passe aussi la capture automatique. Une donnée de plus dans un envoi se dit aussi dans `PrivacyPolicyView` ;
  - `mesure.ts` : mesure de la fréquentation (détail : règle `mesure.md`) ;
  - `confirmation.ts` : `confirmer({ question, bouton })`, la demande de confirmation du site, à la place de `window.confirm` ; rend vrai si la personne confirme ;
  - `scrollLock.ts` : `lockScroll()`, `unlockScroll()`, pour figer la page derrière la fenêtre d'un webtoon ;
  - `reloadOnUpdate.ts` : recharge l'application quand un onglet resté ouvert réclame des fichiers d'une version retirée.
- `src/stores/auth.ts` : la session est un cookie `httpOnly` de l'API, que la page ne lit pas ; le store ne garde en mémoire que le compte connecté (`user` : `id`, `login`, `roles`, `verified`), demandé une fois à `GET /me` par `loadSession()` (garde du routeur, au premier affichage ; seul un 401 vaut « pas connecté » : sur une panne, la garde prévient, n'ouvre pas une page réservée et redemande à la navigation suivante), redemandé par `reloadSession()` après une validation de l'email, donné par `POST /session/login` (`setUser()`), oublié par `clear()`. `logout()` passe par `POST /session/logout` (seule l'API efface le cookie) et laisse remonter toute erreur (panne ou réponse en erreur) sans déconnecter. Aucun jeton dans `localStorage` : `loadSession()` efface ceux de l'ancienne session. `isAuthenticated`, `isAdmin`, `isModo` (modérateur ou administrateur), `emailValide` (lu aussi par le profil, qui le met à jour).
- `src/router/index.ts` : routes et leurs `meta` (`requiresAuth`, `guestOnly`, `roles`, `lienDeMail`, `sansMesure`). Toute page s'ouvre en haut, même avec Précédent, sauf un lien vers une section (`#retrait`) ; avec `lienDeMail`, le « # » porte les paramètres d'un lien reçu par mail, pas une section.
- `src/types/` : `Webtoon`, `WebtoonTitle`, `Progress` (= WebtoonUser), `User`, `HydraCollection`.
- `src/stores/webtoons.ts` : un seul exemplaire de chaque webtoon reçu, par id. `DashboardView`, `HeaderSearch` et `App.vue` ne gardent que des ids et lisent les webtoons dans ce store, pour qu'un changement s'affiche partout ; l'administration a ses propres données. Tout échange avec l'API qui y écrit commence par `commencerEchange()`, avant l'envoi : les fonctions qu'il rend gardent un suivi enregistré depuis la demande, et n'écrivent plus rien une fois la session finie. Seule exception, la création, sans ces protections : `DashboardView` range le nouveau webtoon par `ajouter()` à la réception de l'événement `created`. La fenêtre et la vignette écrivent elles-mêmes ce que l'API a accepté, car Vue ne transmet plus les événements d'une fenêtre fermée. Vidé à la fin de la session.
- `src/composables/useEmailValide.ts` : `exigerEmailValide()`, qui envoie vers le profil (`PROFIL_EMAIL_A_VALIDER`, avec la raison, que le profil affiche) un compte sans email validé : création d'un webtoon, commandes de modification et de suppression de `WebtoonModal` (affichées quand même), administration (garde du routeur).
- `src/composables/useFragmentDuLien.ts` : paramètres d'un lien reçu par mail écrits après « # » (`/verify`, `/reset-password`), la forme des mails ; ces pages lisent aussi `?…`, la forme des mails avant la v2.15.0.
- `src/composables/dashboard/` :
  - `useWebtoonSearch` : onglet (toujours `bibliotheque` à l'ouverture), texte, filtres et tri ; seuls les filtres, leur affichage et le tri sont mémorisés dans `localStorage` (`dramatoons_search_prefs`). Le premier tri garde la clé `added` dans les deux onglets : « Modification » de la bibliothèque envoie `sortBy=user_updated`, « Dernier ajout » du catalogue `added`. La liste n'est pas retriée après une modification de suivi ;
  - `useWebtoonProgress` : `saveProgress()` (aussi utilisée par `WebtoonModal`) : `POST` si le suivi n'existe pas, sinon `PATCH`, et `DELETE` s'il devient vide (`isEmptyProgress()`), car l'API refuse un suivi vide ; `changeProgress()` (vignettes) n'envoie qu'un enregistrement à la fois par webtoon : un changement fait pendant un enregistrement attend sa fin, puis part avec l'`id` reçu ; après un échec, la vignette revient au dernier état accepté par l'API et affiche « Changement non enregistré. » (`changementRefuse()` du store `webtoons`) jusqu'au prochain changement de ce suivi.
- `src/components/` :
  - `dashboard/` : `DashboardHeader`, `DashboardFilterBar`, `WebtoonCard`, `WebtoonModal` (création, modification, suppression, titres, couverture, suivi ; pour un modérateur, bouton vers la fiche du webtoon dans l'administration). Pendant et après un enregistrement, la fenêtre garde ce que le lecteur saisit : du webtoon déjà affiché, elle ne reprend de l'API que les champs calculés (`takeComputedFields()`) et les identifiants. Un seul enregistrement automatique à la fois : un changement fait pendant ce temps part après, avec le dernier état, sauf si la création a échoué ou si l'arrêt du suivi a fait perdre l'accès au webtoon. Ce que la fenêtre propose de modifier dépend du champ `canEdit` renvoyé par l'API, jamais recalculé ici ; exception, une couverture bloquée (`coverBlockedAt`) : pas d'envoi d'image, et suppression proposée à un administrateur seulement. `WebtoonCard` et `WebtoonModal` ont un mode `demo` et une couverture `cover` d'exemple, pour la page d'accueil ;
  - `modal/` : formulaire de suivi, envoi de couverture (JPEG ≤ 1 Mo, contrôlé avant l'envoi), que `WebtoonCoverUploader` remplace par un message quand la couverture est bloquée (`coverBlockedAt`) ; `oublierFichier()` efface l'aperçu d'une image refusée ou abandonnée ;
  - `ChampMotDePasse.vue` : champ mot de passe des pages de compte, avec le bouton afficher / masquer, l'`autocomplete` des gestionnaires de mots de passe (`new-password` ou `current-password`) et le message d'erreur sous le champ ;
  - `ChampChapitre.vue` : champ du chapitre lu, commun à la vignette et à la fenêtre d'un webtoon. Il n'accepte que des chiffres (une saisie ou un collage qui contient autre chose est refusé en entier) et vaut `null` une fois vidé ;
  - `BoutonsAdministration.vue` : les boutons vers l'administration, selon le rôle, sur la page d'accueil (`DashboardHeader`) et sur toute page de l'administration, route enfant de `/admin` (`AdministrationView`) ;
  - `HeaderSearch.vue` : recherche du bandeau (`mode=search`). La fenêtre d'un résultat est affichée par `App.vue`, hors de la page : c'est lui qui fige la page derrière elle, et qui la ferme à un changement de page ;
  - `FenetreConfirmation.vue` : la fenêtre des questions de `confirmer()`, un `<dialog>` affiché une seule fois, par `App.vue`. Elle montre une question à la fois ; un changement de page ou la fin de la session vaut un renoncement ;
  - `landing/` : la page d'accueil d'un visiteur (`LandingView`). Elle n'appelle jamais l'API : un visiteur ne voit aucun webtoon, ceux de la page sont inventés (`demo.ts`, une bibliothèque par page via `provide`/`inject` ; couvertures SVG dessinées dans `src/assets/landing/`). `LandingCartes` : aperçu fait des vrais `WebtoonCard` et `WebtoonModal` en mode `demo`, sans rien enregistrer ; `LandingSites` : extraits de sites surlignés selon ce suivi d'exemple ; `LandingRuban` et `ruban.ts` : le ruban marque-page, qui part du mot marqué `data-fil-depart` et longe les éléments marqués `data-fil` (`d` à droite, `g` à gauche) ; `faq.ts`.
- Polices : Inter pour tout le site, Caveat pour quelques phrases de l'accueil, auto-hébergées (`@fontsource`).

## Routes
| Route | Vue |
| --- | --- |
| `/` | `DashboardView` si connecté (onglets `bibliotheque` et `catalogue`), sinon `LandingView` |
| `/login`, `/register`, `/forgot-password`, `/reset-password` | Invités seulement. `/login?status=registered\|registeredWithoutEmail\|verified\|modifiedLogin\|modifiedPassword\|resetPassword` affiche un message ; `/login?redirect=<chemin>` : page réservée demandée sans session (garde du routeur), ouverte après la connexion si c'est un chemin du site (sinon l'accueil) ; le lien « Gérer mon compte » des mails mène ainsi au profil |
| `/verify`, `/profile` | Validation de l'email ; profil (connexion requise ; `?raison=email-a-valider` affiche pourquoi on y arrive) |
| `/admin` | Cadre commun des pages de l'administration (`AdministrationView`) ; seule, cette adresse mène à la liste des webtoons |
| `/admin/users[/:id]` | `ROLE_ADMIN`, avec email validé (sinon le profil) |
| `/admin/webtoons[/:id]` | `ROLE_MODO` ou `ROLE_ADMIN`, avec email validé (sinon le profil ; le lien vers la fiche d'un lecteur n'est affiché qu'à l'admin) |
| `/privacy`, `/mentions-legales`, `/install-tutorial` | Pages statiques, liées depuis le pied de page (et la FAQ de l'accueil pour `#retrait`) |

## Conventions d'appel à l'API
- Les relations s'envoient en IRI : `webtoon: '/webtoons/12'`.
- Les collections sont en JSON-LD, sans préfixe `hydra:` (défaut d'API Platform depuis la version 4) : `member`, `totalItems`, `view`.
- `GET /webtoons` exige `mode`, sinon la réponse est vide ; son tri se demande par `sortBy` et `sortOrder` (pas `order[…]`). `GET /users` utilise `order[…]`.
- Quand le choix change (onglet, filtre, tri, texte…), la demande de liste en cours est annulée (`AbortController`, `signal` passé à axios), et ne modifie plus rien, ni la liste ni l'indicateur de chargement, même par son échec. Changer de page ou charger la suite attend au contraire la fin du chargement, car la page demandée dépend de la liste reçue.
- Dans `DashboardView`, après un échec du chargement de la liste, le défilement ne relance rien : seul « Réessayer » ou un nouveau choix le fait. « Réessayer » redemande la page qui a échoué ; si c'est la première, la liste est d'abord vidée.
- Une couverture s'affiche via `coverUrl()`, qui ajoute `?t=<updated>` contre le cache. Un webtoon sans couverture a `image` à `null` ou absent (l'API omet les champs `null`, sauf dans `/webtoon_users`) : chaque endroit affiche alors son visuel de remplacement, sans requête, et aussi si l'image ne se charge pas (`@error`).

## Tests
Vitest (`vitest.config.ts` reprend la configuration de Vite, donc l'alias `@/`), dans un faux navigateur (`jsdom`).
- Un fichier `*.spec.ts` dans un dossier `__tests__/` à côté du code testé. Seuls ces dossiers sont lus par `tsconfig.vitest.json` et les règles Vitest d'ESLint ; `tsconfig.app.json` les exclut. Descriptions (`describe`, `it`) en français. Une aide commune à plusieurs tests va dans `src/__tests__/` (par exemple `demandesEnAttente()`, pour rendre les réponses de l'API dans l'ordre choisi par le test).
- Les tests ne contactent jamais l'API : hors de `services/__tests__/api.spec.ts` et `api.session.spec.ts` (session refusée), qui passent un faux `adapter` à axios, `vi.mock('@/services/api', …)` la remplace par des `vi.fn<…>()` typées (exigé par oxlint), dont on vérifie les appels. Les droits et la visibilité restent testés côté API.
- Un store Pinia s'utilise après `setActivePinia(createPinia())` dans `beforeEach` ; `confirmer()` se remplace par `vi.mock('@/services/confirmation', …)`, et un test qui garde la vraie fenêtre appelle `simulerDialog()`, car jsdom n'ouvre pas les `<dialog>`.

## Git
Workflow : skill `workflow-github`.
