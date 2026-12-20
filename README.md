# Bot WhatsApp Quiz

Bot WhatsApp modulaire qui surveille les nouveaux messages et, selon les modes activés par son propriétaire, répond à des questions de quiz, reconnaît une musique pour retrouver l'anime associé, ou identifie une image à partir de la consigne qui l'accompagne.

Le bot n'est pas un assistant général : il ignore les messages qui ne correspondent à aucun mode actif et, pour le quiz, aux formats de questions reconnus.

## Fonctionnalités

- **Mode quiz** : détection de plusieurs formats de questions, réponses locales intégrées pour certains cas connus, puis appel à Gemini pour les autres.
- **Mode BT (audio vers anime)** : téléchargement d'une note vocale ou d'un audio, reconnaissance de la piste avec ACRCloud, puis identification de l'anime, du manga, de la série ou du dessin animé avec Gemini.
- **Mode ID (image)** : téléchargement de l'image, transmission à Gemini avec la consigne écrite, réponse courte et directe.
- **Mode discret** : les réponses sont calculées et journalisées, mais ne sont pas envoyées dans la conversation.
- **Ciblage** : le traitement peut être limité à une personne, choisie en répondant à son message ou en la mentionnant.
- **MongoDB facultatif** : historique des interactions et cache des réponses de quiz. Sans base disponible, le bot continue normalement.
- **Reconnexion** : le client WhatsApp conserve sa session et tente de se reconnecter après une coupure, sans lancer plusieurs initialisations en parallèle.

## Prérequis

- Node.js **18.17 ou plus récent**.
- Un compte WhatsApp pour le bot.
- Une clé API Gemini pour les réponses de quiz non couvertes localement, le mode ID et le mode BT.
- Un compte ACRCloud pour le mode BT.
- MongoDB est optionnel.

## Installation

```bash
npm install
cp .env.example .env
```

Renseignez ensuite les variables dans `.env`. Ne committez jamais ce fichier.

## Configuration

| Variable | Rôle | Obligatoire |
| --- | --- | --- |
| `GOOGLE_API_KEY` ou `GEMINI_API_KEY` | Clé API Gemini | Pour l'IA |
| `GEMINI_MODEL` | Modèle Gemini, `gemini-2.0-flash` par défaut | Non |
| `MONGODB_URI` | URI MongoDB pour l'historique et le cache | Non |
| `ACR_HOST` | Hôte ACRCloud, par exemple `identify-eu-west-1.acrcloud.com` | Pour le mode BT |
| `ACR_ACCESS_KEY` | Clé d'accès ACRCloud | Pour le mode BT |
| `ACR_ACCESS_SECRET` | Secret ACRCloud | Pour le mode BT |
| `LOG_LEVEL` | Niveau de logs (`info` par défaut) | Non |

Aucun secret n'est écrit dans le code et les valeurs sensibles ne sont pas journalisées.

## Lancement

```bash
npm start
```

### Connexion à WhatsApp

Le bot se relie au compte WhatsApp de son propriétaire. Une validation depuis ce compte peut être demandée lors de la première utilisation. La session est ensuite conservée pour les démarrages suivants, et le client tente de se reconnecter si la connexion est interrompue.

À l'arrêt du processus (`Ctrl+C` ou `SIGTERM`), les reconnexions en attente sont annulées et MongoDB est fermé proprement.

## Commandes du propriétaire

Les commandes ne sont reconnues que lorsqu'elles proviennent du compte propriétaire du bot.

| Commande | Effet |
| --- | --- |
| `.nexton` | Active le mode quiz, répond `UwU` et ajoute la réaction ✅ |
| `.nextons` | Désactive le mode quiz et ajoute la réaction ❌ |
| `.lesgo` | Active le mode discret et ajoute la réaction ❤️ |
| `.bien` | Désactive le mode discret et ajoute la réaction ❤️ |
| `.bt` | Active le mode BT (audio vers anime) et ajoute la réaction ❤️ |
| `.rt` | Désactive le mode BT et ajoute la réaction ❤️ |
| `.id` | Active le mode ID (image) et ajoute la réaction ❤️ |
| `.rd` | Désactive le mode ID et ajoute la réaction ❤️ |
| `next` | Cible la personne du message cité ou la première personne mentionnée |
| `nx` | Désactive le ciblage |
| `.menu` | Affiche le menu des commandes |

Le ciblage essaie, dans cet ordre : la personne liée au message cité, le message cité lui-même, le premier identifiant de mention disponible, puis la liste des mentions. Si aucune personne n'est identifiée, le ciblage n'est pas activé.

## Ordre de traitement

Pour chaque message admissible, les traitements sont appliqués dans cet ordre :

1. audio si le mode BT est actif et qu'un média audio est présent ;
2. image si le mode ID est actif et qu'une image est présente ;
3. question de quiz si le mode quiz est actif et que le texte correspond à un format reconnu.

Si aucun mode de traitement n'est actif, le message est ignoré. Si une personne est ciblée, les messages des autres expéditeurs sont ignorés.

En mode discret, aucune réponse de quiz, d'audio ou d'image n'est envoyée. Les réponses de quiz sont uniquement journalisées et ne sont pas enregistrées dans MongoDB. Les résultats BT et ID sont journalisés et enregistrés même en mode discret, conformément au comportement décrit.

## Formats de quiz reconnus

Le bot reconnaît notamment :

- un en-tête d'anime comme `🔲 *Nom de l'anime*` ; le nom est extrait et transmis comme contexte ;
- un en-tête japonais comme `🎯 質問 22` ;
- des formats comme `🅀22` ou `❒ Nom #22` ;
- les numérotations `1-`, `1.`, `1)`, `Q1.`, `Question 1` et `№1` ;
- les variantes en gras, avec guillemets, emojis, accents, caractères japonais ou allemands ;
- un format générique décoré (gras, guillemets, emoji) uniquement s'il contient un signe de question ou un mot interrogatif pertinent (« qui », « quoi », « où », « comment », « pourquoi », « combien », « what », « who », « where », « how »…).

Un texte ordinaire qui ne correspond à aucun format est ignoré. Les questions reconnues via un en-tête de quiz sont classées `anime_manga` ; les autres sont classées `general_knowledge`.

## Réponses locales

Avant tout appel à Gemini, le bot vérifie une liste de cas connus, sans tenir compte de la casse ni des accents. Ces réponses sont intégrées au code (par exemple « doru doru no mi » → `Mr. 3 (Galdino)`). Si aucun cas ne correspond, le cache MongoDB est consulté, puis Gemini est appelé.

## Gemini

Le modèle est configurable avec `GEMINI_MODEL`. La consigne impose une réponse très courte, sans point final ni guillemets, et exactement `Nx` en cas d'incertitude, de question ambiguë, incomplète ou inexploitable. Aucun outil de recherche web ni Google Search Grounding n'est activé. Une réponse vide, une erreur HTTP, une exception réseau ou l'absence de clé produit `Nx`.

## ACRCloud

Le mode BT envoie l'audio à ACRCloud (`/v1/identify`, signature HMAC-SHA1). Le titre, l'artiste, l'album et le score sont transmis à Gemini pour retrouver l'œuvre. Si ACRCloud n'est pas configuré ou ne reconnaît pas la piste, le bot répond `Nx` sans inventer de résultat.

## MongoDB

Si `MONGODB_URI` est renseigné, le bot utilise :

- la collection `interactions` pour les questions, réponses, types, expéditeurs et dates ;
- la collection `quiz_cache` pour les réponses de quiz fiables.

Les clés de cache sont normalisées en minuscules, avec les espaces réduits et les décorations courantes retirées. Les réponses `Nx` ne sont jamais mises en cache. Si MongoDB est indisponible, le bot journalise l'incident et continue sans cache ni historique.

## Tests

```bash
npm test
```

Les tests couvrent la détection des formats de quiz, les réponses locales, la normalisation du cache, le formatage et l'envoi, les commandes, le ciblage, le routage des messages, la normalisation des réponses Gemini, la signature ACRCloud et le téléchargement de médias. Ils utilisent des fonctions et des services simulés : ils ne nécessitent ni connexion WhatsApp, ni clé API, ni MongoDB.

## Structure

```text
src/
  index.js                 point d'entrée et arrêt propre
  config.js                configuration par environnement
  logger.js                journalisation avec masquage
  state.js                 modes et ciblage
  ai/
    gemini.js              client Gemini et normalisation des réponses
    prompts.js             consignes envoyées à Gemini
  db/
    mongo.js               historique et cache facultatifs
    normalize.js           normalisation des questions du cache
  media/
    acrcloud.js            reconnaissance musicale
    audioAnime.js          pipeline BT
    imageIdentify.js       pipeline ID
  quiz/
    detector.js            reconnaissance des formats de quiz
    localAnswers.js        réponses locales intégrées
  whatsapp/
    client.js              connexion, session et reconnexion
    messageHandler.js      routage des messages
    commands.js            commandes du propriétaire
    messageUtils.js        texte, médias, JID et ciblage
    mediaDownload.js       téléchargement tolérant des médias
    sender.js              formatage et envoi
tests/                     tests hors ligne
```

## Limites et vérifications

- La connexion WhatsApp réelle, Gemini, ACRCloud et MongoDB n'ont pas été testés sans identifiants ni services configurés.
- Les tests automatisés vérifient le comportement interne avec des services simulés ; ils ne prouvent pas le bon fonctionnement des services externes.
- Le mode BT dépend entièrement d'ACRCloud : sans configuration valide, il répond `Nx`.
- Le bot ne traite que les nouveaux messages ; il n'expose pas de commande d'historique.
