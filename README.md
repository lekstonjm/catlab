# 🐾 CatLab

Jeu de croisement génétique de chats en **three.js**, installable en **PWA** (fonctionne hors-ligne).

Choisissez les 2 chats (ou œufs !) que vous préférez, croisez-les, faites éclore la portée et
sélectionnez génération après génération pour atteindre le **chat cible** du défi.

## Lancer

```bash
npm install
npm run dev      # serveur de dev
npm run build    # build de production dans dist/ (avec service worker)
npm run preview  # tester le build (PWA installable)
npm test         # tests de la génétique
```

## Génétique (`src/genetics.js`)

Chaque chat a un **génome diploïde** : deux allèles par gène, un hérité de chaque parent (méiose).

| Type | Gènes | Expression |
|---|---|---|
| Discrets (mendéliens) | motif, dilution, poil, reflet, yeux | allèle le plus **dominant** exprimé ; un récessif doit être en double |
| Continus (0..1) | teinte, saturation, luminosité, couleur/échelle/contraste/ondulation du motif, panachure, longueur de fourrure, morphologie (corps, pattes, tête, oreilles, queue), couleur des yeux | **codominance** : moyenne des deux allèles (circulaire pour les teintes) |

### Caractère

Le gène **Caractère** est mendélien. Ordre de dominance :
Joueur 😸 > *Farceur* 😼 (mutant) > Curieux 🧐 > Câlin 😻 > Grognon 😾 > Dormeur 😴 > Peureux 🙀.
Le gène continu **Énergie** règle la vitesse des animations.

Le caractère s'exprime dans l'attitude du chat (`TEMPERS` dans `src/catModel.js`) :

| Caractère | Expression |
|---|---|
| Joueur | grosses pupilles rondes, sautille, tête penchée, queue qui remue vite, ♪ |
| Farceur | clin d'œil, sautille, ★ |
| Curieux | regarde autour de lui, oreilles en avant, ? |
| Câlin | joues roses, clignements lents (« bisou de chat »), ronronne, ♥ |
| Grognon | paupières en biais, pupilles en fente, moue, oreilles en arrière, détourne la tête, veine de colère |
| Dormeur | paupières mi-closes, hoche la tête, respiration lente, z |
| Peureux | pupilles dilatées, oreilles couchées, queue basse, tremble, se tasse, bouche en « o », ! |

Ordre de dominance des motifs : Tiqueté > Tigré > Tigré classique > Tacheté > Rosettes > *Arc-en-ciel* >
*Galaxie* > *Cœurs* > Marbré > Écaille de tortue > Calico > Colourpoint > Uni (*en italique* : mutants).

Variations de robe supplémentaires :
- **Motifs mêlés** : un chat qui porte deux motifs différents peut exprimer le second par plages
  (dominance incomplète, intensité réglée par le gène continu *Mélange des motifs*) → « Tigré / Tacheté ».
- **Argenté** (gène dominant `I`) : sous-poil blanc argenté ; sur une robe unie, cela donne un *smoke*.
- **Dégradé dos/ventre** (gène continu) : dos plus foncé, ventre plus clair.
- **Troisième couleur** (gène continu) : touches de l'écaille de tortue, du calico et centre des rosettes.
- La population de départ tire ses couleurs dans une palette de vraies robes de chats
  (roux, crème, noir, bleu, chocolat, cannelle, lilas, fauve, doré…).

**Mutations** (taux réglable) : dérive gaussienne des gènes continus, et changement d'allèle pour les
gènes discrets. Certains allèles n'existent **que par mutation** : motif *Galaxie*, reflet *Irisé*,
poil *Laineux*, yeux *Vairons* ou *Luminescents*. Le carnet de découvertes les recense.

## Rendu (`src/shaders.js`, `src/catModel.js`, `src/views.js`)

- **Forme** : proportions « chibi » (grosse tête, grands yeux, corps rond) ; le corps est construit à partir des gènes de morphologie (ellipsoïdes, capsules, cônes,
  queue en tube effilé), fusionné en une seule géométrie.
- **Fourrure** : technique des *shells* — la géométrie est instanciée en N couches extrudées le long des
  normales (avec gravité / frisure) ; le fragment shader ne garde que les brins assez hauts.
- **Motifs & couleurs** : calculés procéduralement en 3D dans l'espace local du chat (bruit fractal,
  Voronoï) → continus sur tout le corps, sans UV.
- **Animation** : respiration, queue qui remue, clignement et pupilles des yeux (shader), éclosion des œufs
  (fissures procédurales). La coquille de l'œuf donne un indice de la robe à venir.
- **Multi-vues** : un seul canvas WebGL dessine toutes les cartes (viewport + scissor), au lieu d'un
  contexte WebGL par chat.

## PWA

`public/manifest.webmanifest` + `public/sw.js` (réseau d'abord pour la page, cache pour les ressources).
Le workflow `.github/workflows/deploy.yml` publie sur GitHub Pages à chaque push sur `main`
(activer *Settings → Pages → Source : GitHub Actions*).
Les icônes PNG se régénèrent avec `node scripts/make-icons.mjs` (nécessite Playwright).
