# Journal de validation

Date : 3 novembre 2026. Les essais ci-dessous ont été faits localement dans le workspace; ils n’établissent pas une validation de production.

## Hermes Web Gateway 0.2.0 — tests du routeur local

- Ajout d’un serveur Node OpenAI-compatible sur `127.0.0.1:20128`, d’un profil de session Playwright isolé et d’un dashboard localhost pour ouvrir les pages de login.
- `npm test` valide le build des fournisseurs, les 11 IDs, les builders/adapters déjà testés, l’authentification bearer locale, les routes models/health, la liste de fournisseurs et le refus d’une origine web étrangère sur `/api/login`. Les tests gateway utilisent un `$HERMES_HOME` temporaire et ne lancent pas de navigateur.
- Les 11 handlers/providers sont inclus dans le bundle Node/browser-context. Cela ne valide pas que la fonction injectée démarre sous la CSP actuelle d’un site ou que les protocoles privés acceptent les requêtes.
- **Aucun lancement Playwright réel, aucune connexion fournisseur, aucune génération réelle, aucun appel Hermes Desktop ni outil Hermes complet n’a été exécuté.** Le système demeure expérimental et les fournisseurs ne sont pas validés.
- Le profil peut utiliser `HERMEXTENT_BRIDGE_TOKEN` comme mot de passe local API; sa valeur n’est jamais affichée par l’installateur ni le serveur.

## Historique de l’architecture Chrome-extension

Les essais Chrome/Chromium et l’intégration Native Messaging ci-dessous concernent l’ancienne architecture conservée comme chemin legacy. Ils ne valident pas le nouveau routeur Playwright.

## Hermes Agent — découverte du plugin

- Source officielle : `NousResearch/hermes-agent`, commit `c314285f077e91937c995d419b9fa40af9eb4981`.
- Le checkout de recherche était en sparse-checkout sans `pm/` et `hermes_platform/`; ces chemins ont été restaurés dans le checkout ignoré `.research/hermes-agent`.
- `ruamel.yaml==0.18.16` a été installé dans un venv temporaire de validation (pas dans les dépendances du produit).
- `companion/install.py` a installé le plugin dans un `$HERMES_HOME` temporaire; `providers.get_provider_profile()` du vrai code Hermes a découvert `hermes-browser` et son alias `hermes-web`.
- Profil obtenu : `ProviderProfile(name='hermes-browser', api_mode='chat_completions', base_url='http://127.0.0.1:8765/v1', auth_type='api_key', supports_streaming=True, supports_model_listing=False, supports_health_check=False, env_vars=('HERMEXTENT_BRIDGE_TOKEN',))`.
- Le profil temporaire et la registration Native Messaging de test ont été désinstallés après l’essai. Ceci valide la découverte du plugin, pas le démarrage du runtime/API Hermes ni une génération réelle.

## Chrome/Chromium

- `@sparticuz/chromium@153.0.0` et `playwright-core@1.64.1` ont été installés sous `/tmp` uniquement. Le binaire serveur est headless; `al2023.tar.br` contient les bibliothèques NSS/NSPR nécessaires, ajoutées temporairement via `LD_LIBRARY_PATH`.
- Le headless shell démarre (Chromium 153), mais `chrome://extensions` est inaccessible, aucun service worker d’extension n’apparaît et le chargement de l’extension MV3 n’est pas disponible dans ce shell. Native Messaging et le vrai side panel ne peuvent donc pas être exercés.
- Un smoke test UI séparé a chargé le HTML/CSS/JS du panneau dans Chromium avec une API `chrome.*` simulée : rendu d’un delta SSE, mémorisation des en-têtes de session et envoi du message d’annulation réussis. Ce test vérifie le code UI/DOM seulement; ce n’est pas un essai d’extension Chrome installée.

## Fournisseurs

- Les 11 builders sont testés avec des cookies/jetons factices et construisent des requêtes HTTPS.
- Aucun cookie/session réel, défi antibot, endpoint en direct, flux de tokens ou appel d’outil n’a été testé auprès d’un fournisseur. La compatibilité est **non vérifiée**.

## Suite requise

1. Environnement Chrome supporté avec `libnspr4`/`libnss3` et chargement MV3 activé.
2. Hermes Agent réellement installé/démarré avec son API locale, authentification et session persistante.
3. Essais de streaming, tool calls, refus/approbations, annulation et reprise de session.
4. Matrice par fournisseur et par OS, avec compte autorisé et protocole réel daté.

## Hermes Web Gateway 0.4.0 — jeton d’interface local

- Cause identifiée d’après un rapport utilisateur Windows : l’en-tête `Origin` n’arrivait pas au gateway (extension, proxy ou suite de sécurité), donc l’ouverture de session était refusée par un 403 trompeur.
- Correctif : l’interface locale porte un jeton aléatoire par processus, exposé dans une balise meta et envoyé en en-tête `X-Hermes-UI-Token`; un cookie `HttpOnly; SameSite=Strict` est également posé. Le contrôle d’origine ne s’applique plus que si l’en-tête est réellement présent.
- Vérifié automatiquement : jeton absent → 403 explicite; jeton valide sans `Origin` → la requête atteint la validation du fournisseur; `Origin` externe avec jeton valide → 403 et aucune fenêtre lancée; le jeton de passerelle n’apparaît jamais dans le HTML.
- Non vérifié : ouverture réelle du navigateur et connexion aux 11 fournisseurs (aucun Chrome/Edge dans l’environnement de test).

## Hermes Web Gateway 0.5.0 — réutilisation du profil réel

- Demande utilisateur : ouvrir les sites fournisseurs dans ses vraies sessions Chrome plutôt que dans un profil neuf.
- Implémentation : `--profile chrome|edge` (ou `HERMES_BROWSER_PROFILE`), nom de profil validé (`Default`/`Profile N`), copie de `Local State` + dossier de profil vers `.hermes/browser-sessions/profile-backup/<mode>`, lancement avec `--profile-directory`. Le profil réel n’est jamais modifié ni supprimé.
- Messages d’erreur ajoutés : verrou de profil en cours d’utilisation, chemin de profil invalide, binaire navigateur introuvable.
- Vérifié automatiquement : résolution des trois modes, refus d’un nom de profil piégeux, copie réelle d’un faux profil Chrome (cookies présents dans la copie, source intacte), refus d’écrire dans le dossier navigateur d’origine, `/health` expose le profil effectif, dashboard et jeton anti-CSRF inchangés.
- Non vérifié : ouverture effective de Chrome/Edge avec un vrai profil (aucun navigateur dans l’environnement), comportement d’un profil verrouillé par une instance réellement active, validité des cookies copiés sur les sites fournisseurs.
- Limite documentée : Chrome lancé sans indicateur d’automatisation n’expose aucun canal de contrôle; le gateway ne peut pas s’attacher à une fenêtre déjà ouverte.

## Hermes Web Gateway 0.6.0 — pilotage d’une fenêtre existante (attach)

- Objectif utilisateur : que le site fournisseur s’ouvre dans la fenêtre Chrome où l’interface du gateway est affichée, et non dans un profil neuf.
- Contrainte établie par la documentation Chrome : depuis Chrome 136, les interrupteurs de débogage distant sont ignorés pour le répertoire de données par défaut; il faut un `--user-data-dir` non standard. S’attacher à un Chrome lancé normalement est donc impossible.
- Solution livrée : `npm run chrome:debug` démarre une fenêtre Chrome persistante et pilotable (profil `.hermes/browser-sessions/debug-profile`, port 9222); `npm run gateway` s’y attache via CDP (`--profile attach`, `chromium.connectOverCDP`). Les clics « Ouvrir la session web » réutilisent l’onglet déjà ouvert sur le domaine du fournisseur.
- Détachement propre : le gateway ne ferme jamais la fenêtre de l’utilisateur.
- Vérifié automatiquement : sonde `/json/version` (disponible/indisponible), message d’erreur actionnable quand rien n’écoute, réutilisation de l’onglet existant sans création d’onglet, profil `attach` exposé par `/health`, version 0.6.0.
- Non vérifié : connexion CDP réelle à un Chrome Windows, ouverture effective d’onglets dans sa fenêtre, connexion aux 11 fournisseurs (aucun navigateur dans l’environnement de test).

## Hermes Web Gateway 0.7.0 — connexion Google refusée

- Symptôme rapporté (capture utilisateur) : page `accounts.google.com/v3/signin/rejected` — « Ce navigateur ou cette application ne sont peut-être pas sûrs ».
- Cause : Playwright ajoute `--enable-automation` et laisse `navigator.webdriver = true`; les fournisseurs d’identité refusent alors la connexion.
- Correctif : `ignoreDefaultArgs: ['--enable-automation']`, `--disable-blink-features=AutomationControlled` et neutralisation de `navigator.webdriver` au lancement du navigateur du gateway. Les options sont centralisées dans `STEALTH_LAUNCH_OPTIONS`.
- Vérifié automatiquement : présence des options, absence de `--enable-automation`, version 0.7.0.
- Non vérifié : réussite réelle d’une connexion Google (aucun navigateur ni compte dans l’environnement de test). Le contournement de détection n’est pas garanti dans la durée; connexion par mot de passe ou profil déjà connecté reste la voie fiable.

## Hermes Web Gateway 0.8.0 — parcours de vérification guidé

- Besoin utilisateur : après une connexion réussie au fournisseur, savoir quoi faire ensuite sans lire le README.
- Ajout : `npm run gateway:check` — lit le jeton local dans le `.env` Hermes sans l’afficher, vérifie `/health`, liste les 11 modèles, contrôle le jeton, puis envoie un vrai tour non-streaming et affiche le texte obtenu ou la cause exacte de l’échec.
- Ajout : section README « Guided first run » avec la configuration `config.yaml` et la correspondance site ↔ identifiant de modèle (`chat.z.ai` → `glm-web`).
- Ajout : les mêmes options anti-détection d’automatisation dans `chrome:debug` que dans les navigateurs lancés par le gateway.
- Référence mesurée : `glm-web:glm-4.6` est le modèle par défaut du fournisseur; `glm-intl-web:glm-4.6` couvre l’interface internationale.
- Non vérifié : réponse réelle d’un fournisseur (aucun navigateur ni compte dans l’environnement de test).

## Hermes Web Gateway 0.9.0 — origine du fournisseur et confusion GLM

- Symptôme rapporté : une requête `glm-intl-web` n’utilisait pas `chat.z.ai`; l’utilisateur se demandait pourquoi la « mauvaise plateforme » était ouverte.
- Cause identifiée dans le code : `glm-intl-web` pointe bien sur `https://chat.z.ai` et `glm-web` sur `https://chatglm.cn`, mais l’interface n’affichait pas les domaines, et un onglet déjà présent sur un autre domaine pouvait être réutilisé comme page d’exécution. La navigation n’avait lieu que si la page était `about:blank`.
- Correctifs : chaque agent fournisseur navigate toujours sur l’origine de son `loginUrl` avant d’exécuter le handler (aucune contamination croisée possible); réutilisation d’onglet limitée au bon hôte; le dashboard affiche l’hôte de chaque fournisseur en lien cliquable; README corrigé (`chat.z.ai` = `glm-intl-web`); script anti-détection appliqué aussi en mode attach.
- Vérifié automatiquement : un onglet DeepSeek ne reçoit jamais une requête `glm-intl-web` (navigation forcée vers `chat.z.ai`), absence de rechargement quand l’origine est déjà correcte, réutilisation d’onglet conservée, 16 tests Node et 18 tests Python au vert.
- Non vérifié : réponse réelle de `chat.z.ai` (aucun navigateur ni compte dans l’environnement).

## Hermes Web Gateway 0.10.0 — client-agnostique

- Demande utilisateur : ne pas dépendre de Hermes Agent seul, utiliser le gateway depuis d’autres harness (IDE, CLI, SDK).
- Correctifs de compatibilité : résolution des identifiants `provider:model`, `provider/model` et identifiant nu listé par `/v1/models`; catalogue doublé avec alias nus et champs `hermes_provider` / `hermes_upstream`; en-têtes CORS et réponse au preflight `OPTIONS` pour les clients navigateur; bloc `usage` estimé (les sites ne rapportent pas de tokens) au lieu de zéros, y compris en streaming; en-tête `X-Hermes-Upstream`; messages d’erreur renvoyant vers `/v1/models`.
- Documentation : tableau des harness (Cline/Roo, Continue.dev, Codex CLI/SDK, LangChain/LiteLLM, Aider, tout client « OpenAI compatible »), règles de compatibilité et non-objectifs explicites (pas d’embeddings/images/audio/`responses`, pas de fallback automatique, loopback mono-utilisateur).
- Vérifié automatiquement : 16 tests Node (dont alias nus, preflight CORS, en-tête CORS sur `/v1/models`, erreur explicite sans `model`) et 18 tests Python.
- Non vérifié : appel réel depuis Cline/Continue/Aider (aucun de ces clients installé ici), donc aucune garantie d’intégration testée de bout en bout.

## Hermes Web Gateway 0.11.0 — endpoint /v1/responses

- Besoin identifié d’après la documentation publique : OpenBot (CopilotKit) et l’application desktop Qoder 0.1.8+ acceptent un « OpenAI Compatible » avec choix entre **Chat Completions** et **Responses**; Qoder IDE 1.x et Qoder CLI n’exposent en revanche que des fournisseurs prédéfinis, sans champ Base URL.
- Ajout : `gateway/responses-bridge.mjs` traduit `POST /v1/responses` vers le routeur existant — `instructions` → message système, `input` chaîne ou tableau, `function_call` / `function_call_output`, `tools` au format Responses, et export SSE `response.created`, `response.output_text.delta/done`, `response.completed`, `response.failed`.
- Sécurité : même authentification bearer, mêmes limites de corps, boucle de fournisseur inchangée (les deux protocoles partagent un « sink » de sortie).
- Vérifié automatiquement : 21 tests Node, dont traduction d’entrée, rejet des entrées non représentables, aller-retour d’appel d’outil, conversion non-streaming, séquence SSE complète, et 401/400 sur `/v1/responses` sans jeton ou sans `model`.
- Non vérifié : appel réel depuis OpenBot ou Qoder (logiciels non installés ici); le mode `Responses API` de Qoder n’a pas été testé, seul celui de Chat Completions est recommandé.
