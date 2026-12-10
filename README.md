# 🎅 Secret Santa : le grand tirage du Père Noël

Site statique (HTML + CSS + JavaScript, sans framework ni dépendance) pour révéler à chaque participant la personne à qui il offre un cadeau. Le tirage est **déjà fait** : chaque participant entre simplement **son code secret**, et le site, guidé par le Père Noël, le reconnaît, déchiffre son résultat et le révèle avec une roue et un cadeau animés.

- 7 participants, budget **15–20 €**
- Hébergement gratuit sur **GitHub Pages**, sans étape de build
- Aucun secret en clair dans le dépôt : chaque résultat est chiffré avec le code de son destinataire

---

## 🧑‍🎄 Pour l'organisateur : mise en ligne pas à pas

Il faut **Node.js 18 ou plus récent** (`node --version`).

### 1. Déposer le tirage

Crée le dossier `secret/` à la racine du projet et place-y `tirage.csv` (séparateur `;`, encodage UTF-8) :

```
prenom;code;tirage
Angélique;sapin-renne-flocon;Bastien
…
```

- `prenom` : le participant (tel qu'il apparaîtra sur le site : accueil, roue)
- `code` : son code secret, 3 mots en minuscules, sans accents, séparés par des tirets. **Chaque code doit être unique** : c'est lui qui identifie le participant.
- `tirage` : la personne à qui il offre un cadeau

> 🤫 Tu participes aussi ? N'ouvre pas ce fichier et ne regarde pas le contenu de `data/tirage.json`. Le script ne t'affichera jamais le tirage.

Le dossier `secret/` est listé dans `.gitignore` : il ne sera **jamais** commité.

### 2. (Optionnel) Ajuster le budget et la date

En haut de `scripts/chiffrer.mjs` :

```js
const BUDGET = "15–20 €";
const DATE = "";   // ex. "samedi 20 décembre" : affichée seulement si renseignée
```

### 3. Chiffrer

```bash
node scripts/chiffrer.mjs
```

Le script vérifie le tirage (personne ne se tire soi-même, chacun donne et reçoit exactement une fois, prénoms existants, pas de doublon, codes présents et uniques). Si tout va bien, il affiche seulement :

```
✅ 7 participants chiffrés → data/tirage.json
```

En cas de problème, il s'arrête avec un message clair (numéros de ligne, sans jamais révéler qui a tiré qui) et n'écrit rien.

### 4. Vérifier que le secret reste secret

```bash
git status
```

`secret/` ne doit **pas** apparaître dans la liste. Seul `data/tirage.json` doit avoir changé.

### 5. Commiter et pousser

```bash
git add data/tirage.json
git commit -m "Tirage chiffré"
git push
```

### 6. Activer GitHub Pages

Sur GitHub : **Settings → Pages → Build and deployment**
- Source : **Deploy from a branch**
- Branche : **main**, dossier **/ (root)** → **Save**

Après une à deux minutes, le site est en ligne à l'adresse `https://<ton-compte>.github.io/<nom-du-depot>/`.

### 7. Partager

Envoie le lien dans le groupe (l'aperçu WhatsApp affiche un joli titre), puis **envoie à chacun son code en privé**. Il n'y a pas de prénom à choisir : le code suffit.

> Besoin de refaire le tirage ? Remplace `secret/tirage.csv`, relance le script, commite le nouveau `data/tirage.json`.

---

## 🧪 Tester en local (avec le tirage d'exemple)

Le dépôt contient un tirage fictif (`exemples/tirage.exemple.csv`) déjà chiffré dans `data/tirage.json` :

```bash
node scripts/chiffrer.mjs exemples/tirage.exemple.csv   # régénère data/tirage.json d'exemple
python3 -m http.server 8000                              # puis ouvre http://localhost:8000
```

Codes d'exemple (le code suffit, le site retrouve le prénom tout seul) :

| Prénom | Code                      |
|--------|---------------------------|
| Elfe1  | `sapin-renne-flocon`      |
| Elfe2  | `etoile-cannelle-luge`    |
| Elfe3  | `grelot-moufle-houx`      |
| Elfe4  | `bougie-traineau-gui`     |
| Elfe5  | `lutin-chocolat-neige`    |
| Elfe6  | `guirlande-biscuit-hiver` |
| Elfe7  | `marron-chaussette-givre` |

La saisie est tolérante : `Sapin Renne  Flocon` ou ` SAPIN-renne-flôcon ` fonctionnent aussi.

⚠️ N'oublie pas de régénérer `data/tirage.json` avec le **vrai** tirage (étape 3) avant de partager le lien.

> Le site doit être servi en HTTP(S) (`python3 -m http.server`, GitHub Pages…). Ouvrir `index.html` directement depuis le disque ne fonctionne pas.

### Tests automatisés

```bash
node tests/crypto.test.mjs
```

Ils vérifient que le code seul retrouve le bon participant et son destinataire, le rejet d'un mauvais code, les variantes de saisie, et la validation du script sur des CSV invalides générés à la volée. Ils n'utilisent que des données fictives.

Une fois la roue tournée, le navigateur retient le résultat. Pour refaire le parcours depuis le début pendant tes tests, ouvre le site dans une fenêtre de navigation privée, ou vide les données du site dans le navigateur.

---

## 🔐 Comment ça marche

Le script `scripts/chiffrer.mjs` :

1. tire un **sel aléatoire de 16 octets**, commun à tout le tirage ;
2. pour chaque participant, normalise son code (minuscules, sans accents, espaces → tirets) et dérive **sa propre clé** avec **PBKDF2-SHA-256, 600 000 itérations** ;
3. chiffre le prénom tiré en **AES-GCM 256 bits** (IV aléatoire de 12 octets). Le prénom est complété à une longueur fixe, pour que la taille du message chiffré ne trahisse pas la longueur du prénom.

Dans le navigateur, `js/crypto.js` (partagé avec Node) dérive la clé du code saisi une seule fois, puis essaie de déchiffrer chaque entrée : seule celle du participant s'ouvre, ce qui révèle à la fois qui il est et à qui il offre un cadeau. Avec un mauvais code, aucune entrée ne s'ouvre et le Père Noël répond gentiment qu'il ne reconnaît pas le code.

Une fois la roue tournée, le résultat est gardé dans le `localStorage` de l'appareil : en revenant sur le site, on voit l'intro puis on retombe directement sur sa carte. Attention donc aux téléphones partagés : la personne suivante verra la carte déjà révélée (elle peut s'en sortir avec une fenêtre de navigation privée). Si le tirage est refait, l'ancien souvenir est ignoré automatiquement. Le code, lui, n'est jamais stocké.

💡 Choisis des codes variés : ce sont eux qui protègent le tirage. Un participant très curieux pourrait essayer de deviner les codes des autres hors ligne si tous les mots viennent d'une petite liste.

---

## 🎨 Détails

- Intro animée d'environ 7 s, jouée en entier à chaque visite : nuit étoilée, neige en 3 couches avec parallaxe et vent, guirlande qui s'allume ampoule par ampoule, titre en lettres-flocons, sapin qui pousse et se décore, cadeaux qui rebondissent, puis le Père Noël arrive et fait coucou.
- Connexion façon étiquette de cadeau, avec le Père Noël qui dépasse de la carte, salue, fouille sa hotte pendant le déchiffrement et secoue la tête si le code est faux.
- Bon code : le Père Noël saute de joie et s'envole avec l'étiquette dans une gerbe d'étincelles, puis la roue arrive en tournoyant.
- Roue sucre d'orge avec chenillard d'ampoules, pointeur étoile, ralentissement quartique, vibration à l'arrêt sur mobile.
- Révélation : le ruban se dénoue, le couvercle saute, la carte sort en tournoyant, avec confettis et pluie d'étoiles, sous l'œil du Père Noël.
- Son toujours actif, généré en Web Audio (grelots, tic-tac de la roue, carillon). Les navigateurs n'autorisent le son qu'après un premier toucher : il démarre donc au premier geste. Sur iPhone, le mode silencieux coupe le son.
- `prefers-reduced-motion` respecté : pas d'intro ni de neige, la roue va directement au résultat.
- Accessible au clavier, focus visibles, résultat annoncé aux lecteurs d'écran.

## 📁 Structure

```
index.html              page unique (illustrations SVG inline)
css/style.css           styles et animations
js/crypto.js            chiffrement partagé navigateur + Node
js/app.js               écrans, connexion, déchiffrement
js/wheel.js             la roue
js/effects.js           neige, guirlande, confettis, sons
data/tirage.json        tirage chiffré (généré par le script)
scripts/chiffrer.mjs    script de chiffrement + validation
exemples/tirage.exemple.csv
tests/crypto.test.mjs
```
