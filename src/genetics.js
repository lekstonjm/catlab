// ---------------------------------------------------------------------------
// CatLab — système génétique
//
// Chaque chat possède un génome diploïde : pour chaque locus (gène) il porte
// deux allèles, un hérité de chaque parent.
//
//  - Loci "disc" (discrets) : allèles nommés avec un niveau de dominance.
//    L'allèle exprimé est celui dont la dominance est la plus forte
//    (un allèle récessif ne s'exprime que s'il est présent en double).
//    Certains allèles sont "mutants" : ils n'existent pas dans la population
//    de départ et n'apparaissent que par mutation.
//  - Loci "cont" (continus, valeurs 0..1) : codominance, le phénotype est la
//    moyenne des deux allèles (moyenne circulaire pour les teintes).
//
// Le croisement simule la méiose : pour chaque locus l'enfant reçoit un allèle
// au hasard de chaque parent, puis chaque allèle peut muter.
// ---------------------------------------------------------------------------

export const LOCI = [
  {
    key: 'pattern', type: 'disc', label: 'Motif',
    // freq : fréquence relative dans la population de départ
    alleles: {
      ticked:  { dom: 7, label: 'Tiqueté', freq: 0.6 },
      tabby:   { dom: 6, label: 'Tigré' },
      classic: { dom: 5.5, label: 'Tigré classique' },
      spots:   { dom: 5, label: 'Tacheté' },
      rosette: { dom: 4, label: 'Rosettes' },
      rainbow: { dom: 3.8, label: 'Arc-en-ciel', mutant: true },
      galaxy:  { dom: 3.5, label: 'Galaxie', mutant: true },
      hearts:  { dom: 3.2, label: 'Cœurs', mutant: true },
      marble:  { dom: 3, label: 'Marbré' },
      tortie:  { dom: 2.5, label: 'Écaille de tortue' },
      calico:  { dom: 2, label: 'Calico' },
      point:   { dom: 1, label: 'Colourpoint' },
      solid:   { dom: 0, label: 'Uni' },
    },
  },
  {
    // Gène inhibiteur de pigment : sous-poil blanc argenté (silver, smoke)
    key: 'silver', type: 'disc', label: 'Argent',
    alleles: {
      I: { dom: 1, label: 'Argenté', freq: 0.25 },
      i: { dom: 0, label: 'Non argenté' },
    },
  },
  {
    key: 'dilute', type: 'disc', label: 'Intensité',
    alleles: {
      D: { dom: 1, label: 'Intense' },
      d: { dom: 0, label: 'Dilué (pastel)' },
    },
  },
  {
    key: 'hair', type: 'disc', label: 'Poil',
    alleles: {
      S: { dom: 1, label: 'Court' },
      L: { dom: 0, label: 'Long' },
      W: { dom: 2, label: 'Laineux', mutant: true },
    },
  },
  {
    key: 'coat', type: 'disc', label: 'Reflet',
    alleles: {
      iris:  { dom: 2, label: 'Irisé', mutant: true },
      matte: { dom: 1, label: 'Mat' },
      satin: { dom: 0, label: 'Satiné' },
    },
  },
  {
    key: 'eyes', type: 'disc', label: 'Yeux',
    alleles: {
      N:   { dom: 1, label: 'Assortis' },
      odd: { dom: 0, label: 'Vairons', mutant: true },
      glow: { dom: 2, label: 'Luminescents', mutant: true },
    },
  },
  {
    // Caractère : s'exprime dans l'attitude du chat (paupières, pupilles,
    // oreilles, queue, mouvements, bouche, petites bulles d'humeur).
    key: 'temper', type: 'disc', label: 'Caractère',
    alleles: {
      playful:   { dom: 5,   label: 'Joueur',  emoji: '😸' },
      prankster: { dom: 4.5, label: 'Farceur', emoji: '😼', mutant: true },
      curious:   { dom: 4,   label: 'Curieux', emoji: '🧐' },
      cuddly:    { dom: 3,   label: 'Câlin',   emoji: '😻' },
      grumpy:    { dom: 2,   label: 'Grognon', emoji: '😾' },
      sleepy:    { dom: 1,   label: 'Dormeur', emoji: '😴' },
      fearful:   { dom: 0,   label: 'Peureux', emoji: '🙀' },
    },
  },
  { key: 'energy',     type: 'cont', label: 'Énergie' },
  { key: 'hue',        type: 'cont', label: 'Teinte robe', circular: true, color: true },
  { key: 'sat',        type: 'cont', label: 'Saturation' },
  { key: 'light',      type: 'cont', label: 'Luminosité' },
  { key: 'hue2',       type: 'cont', label: 'Décalage teinte motif' },
  { key: 'light2',     type: 'cont', label: 'Luminosité motif' },
  { key: 'hue3',       type: 'cont', label: 'Teinte 3e couleur', circular: true, color: true },
  { key: 'shade',      type: 'cont', label: 'Dégradé dos/ventre' },
  { key: 'mosaic',     type: 'cont', label: 'Mélange des motifs' },
  { key: 'scale',      type: 'cont', label: 'Échelle motif' },
  { key: 'contrast',   type: 'cont', label: 'Contraste motif' },
  { key: 'warp',       type: 'cont', label: 'Ondulation motif' },
  { key: 'white',      type: 'cont', label: 'Panachure blanche' },
  { key: 'fluff',      type: 'cont', label: 'Longueur fourrure' },
  { key: 'bodyLength', type: 'cont', label: 'Longueur corps' },
  { key: 'bodyWidth',  type: 'cont', label: 'Corpulence' },
  { key: 'legLength',  type: 'cont', label: 'Longueur pattes' },
  { key: 'headSize',   type: 'cont', label: 'Taille tête' },
  { key: 'earSize',    type: 'cont', label: 'Taille oreilles' },
  { key: 'tailLength', type: 'cont', label: 'Longueur queue' },
  { key: 'eyeHue',     type: 'cont', label: 'Couleur yeux', circular: true, color: true },
];

export const LOCUS = Object.fromEntries(LOCI.map((l) => [l.key, l]));

// ---------------------------------------------------------------------------
// Aléatoire (injectable pour les tests)
// ---------------------------------------------------------------------------
let rand = Math.random;
export function setRandom(fn) { rand = fn; }
export function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const wrap01 = (x) => ((x % 1) + 1) % 1;
function gauss() {
  // Box-Muller
  const u = 1 - rand(), v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
const range = (a, b) => a + (b - a) * rand();

// ---------------------------------------------------------------------------
// Génomes
// ---------------------------------------------------------------------------

/** Génome aléatoire "naturel" pour la population de départ (pas d'allèle mutant). */
export function randomGenome() {
  const g = {};
  for (const l of LOCI) {
    g[l.key] = l.type === 'disc'
      ? [randomNaturalAllele(l), randomNaturalAllele(l)]
      : [randomNaturalCont(l.key), randomNaturalCont(l.key)];
  }
  // Couleur de robe : chaque allèle vient d'une vraie couleur de chat
  for (let i = 0; i < 2; i++) {
    const [h, sa, li] = NATURAL_COLORS[Math.floor(rand() * NATURAL_COLORS.length)];
    g.hue[i] = wrap01(h + (rand() - 0.5) * 0.03);
    g.sat[i] = clamp01(sa + (rand() - 0.5) * 0.12);
    g.light[i] = clamp01((li - 0.06) / 0.84 + (rand() - 0.5) * 0.08);
  }
  return g;
}

/** Couleurs de chats réelles : [teinte, saturation, luminosité]. */
const NATURAL_COLORS = [
  [0.07, 0.8, 0.55],  // roux
  [0.09, 0.55, 0.8],  // crème
  [0.05, 0.12, 0.1],  // noir
  [0.6, 0.12, 0.5],   // bleu (gris)
  [0.05, 0.45, 0.27], // chocolat
  [0.06, 0.55, 0.42], // cannelle
  [0.82, 0.1, 0.7],   // lilas
  [0.08, 0.35, 0.68], // fauve
  [0.08, 0.5, 0.4],   // brun tabby
  [0.1, 0.15, 0.92],  // blanc cassé
  [0.04, 0.6, 0.35],  // acajou
  [0.12, 0.6, 0.7],   // doré
];

function randomNaturalAllele(l) {
  const natural = Object.keys(l.alleles).filter((a) => !l.alleles[a].mutant);
  const total = natural.reduce((t, a) => t + (l.alleles[a].freq ?? 1), 0);
  let r = rand() * total;
  for (const a of natural) { r -= l.alleles[a].freq ?? 1; if (r <= 0) return a; }
  return natural[natural.length - 1];
}

function randomNaturalCont(key) {
  switch (key) {
    // Robes "réalistes" au départ : roux, bruns, crème, gris. Les couleurs
    // fantaisistes apparaîtront par dérive et mutation.
    case 'hue': return range(0.02, 0.12);
    case 'sat': return rand() < 0.3 ? range(0.0, 0.12) : range(0.15, 0.75);
    case 'light': return range(0.12, 0.85);
    case 'hue2': return range(0.3, 0.7);
    case 'light2': return range(0.08, 0.65);
    case 'hue3': return range(0.02, 0.14);
    case 'mosaic': return range(0, 1);
    case 'eyeHue': return rand() < 0.8 ? range(0.1, 0.35) : range(0.53, 0.62);
    case 'white': return rand() < 0.55 ? range(0, 0.3) : range(0.3, 0.9);
    default: return range(0.15, 0.85);
  }
}

/**
 * Complète un génome issu d'une ancienne sauvegarde (gènes ajoutés depuis).
 * @returns {boolean} true si le génome a été modifié
 */
export function repairGenome(g) {
  let changed = false;
  for (const l of LOCI) {
    const pair = g[l.key];
    const valid = Array.isArray(pair) && pair.length === 2 &&
      pair.every((v) => (l.type === 'disc' ? v in l.alleles : typeof v === 'number'));
    if (valid) continue;
    g[l.key] = l.type === 'disc'
      ? [randomNaturalAllele(l), randomNaturalAllele(l)]
      : [randomNaturalCont(l.key), randomNaturalCont(l.key)];
    changed = true;
  }
  return changed;
}

/** Gamète : un allèle tiré au hasard pour chaque locus (méiose). */
function gamete(genome) {
  const g = {};
  for (const l of LOCI) g[l.key] = genome[l.key][rand() < 0.5 ? 0 : 1];
  return g;
}

/** Mutation d'un allèle. Renvoie la nouvelle valeur. */
function mutateAllele(locus, value, strength) {
  if (locus.type === 'disc') {
    const all = Object.keys(locus.alleles).filter((a) => a !== value);
    // Les allèles mutants sont rares même lors d'une mutation.
    const weighted = all.flatMap((a) => (locus.alleles[a].mutant ? [a] : [a, a, a]));
    return pick(weighted);
  }
  const delta = gauss() * 0.18 * strength;
  return locus.circular ? wrap01(value + delta) : clamp01(value + delta);
}

/**
 * Croise deux génomes.
 * @param {object} a génome parent A
 * @param {object} b génome parent B
 * @param {number} rate probabilité de mutation par allèle (0..1)
 * @returns {{genome: object, mutations: Array}}
 */
export function cross(a, b, rate = 0.05) {
  const ga = gamete(a), gb = gamete(b);
  const genome = {};
  const mutations = [];
  for (const l of LOCI) {
    const pair = [ga[l.key], gb[l.key]];
    for (let i = 0; i < 2; i++) {
      // Les loci discrets mutent moins souvent que les continus (dérive douce).
      const p = l.type === 'disc' ? rate * 0.35 : rate * 0.6;
      if (rand() < p) {
        const before = pair[i];
        pair[i] = mutateAllele(l, before, 1 + rate * 4);
        if (l.type === 'disc' || Math.abs(pair[i] - before) > 0.2) {
          mutations.push({ key: l.key, from: before, to: pair[i] });
        }
      }
    }
    // L'ordre des allèles n'a pas de sens biologique : on mélange.
    genome[l.key] = rand() < 0.5 ? pair : [pair[1], pair[0]];
  }
  return { genome, mutations };
}

// ---------------------------------------------------------------------------
// Expression (génotype -> phénotype)
// ---------------------------------------------------------------------------

export function expressDisc(locus, pair) {
  const [x, y] = pair;
  return locus.alleles[x].dom >= locus.alleles[y].dom ? x : y;
}

function circularMean(a, b) {
  const ang = (v) => v * Math.PI * 2;
  const x = Math.cos(ang(a)) + Math.cos(ang(b));
  const y = Math.sin(ang(a)) + Math.sin(ang(b));
  if (Math.abs(x) < 1e-6 && Math.abs(y) < 1e-6) return a;
  return wrap01(Math.atan2(y, x) / (Math.PI * 2));
}

export function expressValue(key, pair) {
  const l = LOCUS[key];
  if (l.type === 'disc') return expressDisc(l, pair);
  return l.circular ? circularMean(pair[0], pair[1]) : (pair[0] + pair[1]) / 2;
}

export function hslToRgb(h, s, l) {
  const f = (n) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

/** Calcule toutes les caractéristiques visibles d'un chat. */
export function express(genome) {
  const v = {};
  for (const l of LOCI) v[l.key] = expressValue(l.key, genome[l.key]);

  const dilute = v.dilute === 'd';
  let light = 0.06 + v.light * 0.84;
  let sat = v.sat;
  if (dilute) { light = light * 0.5 + 0.42; sat *= 0.55; }

  const fantasy = ['galaxy', 'rainbow'].includes(v.pattern);
  const patHue = fantasy ? v.hue2 : wrap01(v.hue + (v.hue2 - 0.5) * 0.5);
  let patLight = light * (0.15 + v.light2 * 0.75);
  let patSat = Math.min(1, sat * 1.1 + 0.05);
  if (dilute) patLight = patLight * 0.7 + 0.12;
  // le motif reste toujours nettement plus sombre que la robe
  patLight = Math.min(patLight, light * 0.62);
  if (v.pattern === 'galaxy') { patLight = 0.55; patSat = 0.85; }

  const hairLong = v.hair === 'L';
  const wool = v.hair === 'W';
  const furLength = (hairLong ? 0.06 + v.fluff * 0.07 : wool ? 0.05 + v.fluff * 0.03 : 0.014 + v.fluff * 0.018);

  // Motif secondaire : un chat hétérozygote peut mêler ses deux motifs
  // (dominance incomplète, d'intensité réglée par le gène « mosaic »).
  const [pa, pb] = genome.pattern;
  const pattern2 = pa === v.pattern ? pb : pa;
  const mix = pattern2 !== v.pattern ? Math.max(0, (v.mosaic - 0.35) / 0.65) * 0.85 : 0;
  const silver = v.silver === 'I';
  let base = hslToRgb(v.hue, sat, light);
  // Argenté : le fond de la robe devient blanc argenté (sauf robe unie = smoke)
  if (silver && v.pattern !== 'solid') base = base.map((c, i) => c * 0.3 + [0.86, 0.87, 0.9][i] * 0.7);
  const third = hslToRgb(v.hue3, Math.min(1, sat + 0.35), Math.min(0.75, light * 0.8 + 0.2));

  return {
    pattern: v.pattern,
    pattern2,
    patternMix: mix,
    patternLabel: mix > 0.2
      ? `${LOCUS.pattern.alleles[v.pattern].label} / ${LOCUS.pattern.alleles[pattern2].label}`
      : LOCUS.pattern.alleles[v.pattern].label,
    silver,
    shade: v.shade,
    thirdColor: third,
    dilute,
    hair: v.hair,
    coat: v.coat,
    eyes: v.eyes,
    temper: v.temper,
    temperLabel: LOCUS.temper.alleles[v.temper].label,
    temperEmoji: LOCUS.temper.alleles[v.temper].emoji,
    energy: v.energy,
    base,
    patternColor: hslToRgb(patHue, patSat, patLight),
    scale: 1.2 + v.scale * 3.5,
    contrast: 0.6 + v.contrast * 0.4,
    warp: v.warp,
    white: v.white < 0.3 ? 0 : (v.white - 0.3) / 0.7,
    furLength,
    curl: wool ? 1 : 0,
    sheen: v.coat === 'satin' ? 1 : v.coat === 'iris' ? 0.8 : 0.25,
    iridescence: v.coat === 'iris' ? 1 : 0,
    shape: {
      bodyLength: v.bodyLength,
      bodyWidth: v.bodyWidth,
      legLength: v.legLength,
      headSize: v.headSize,
      earSize: v.earSize,
      tailLength: v.tailLength,
    },
    eyeColor: hslToRgb(v.eyeHue, 0.85, 0.5),
    eyeColor2: v.eyes === 'odd' ? hslToRgb(wrap01(v.eyeHue + 0.45), 0.85, 0.55) : hslToRgb(v.eyeHue, 0.85, 0.5),
    eyeGlow: v.eyes === 'glow' ? 1 : 0,
    values: v,
  };
}

/** Résumé textuel court d'un phénotype. */
export function describe(ph) {
  const parts = [ph.patternLabel];
  if (ph.silver) parts.push(ph.pattern === 'solid' ? 'smoke' : 'argenté');
  if (ph.dilute) parts.push('pastel');
  if (ph.hair === 'L') parts.push('poil long');
  if (ph.hair === 'W') parts.push('laineux');
  if (ph.coat === 'iris') parts.push('irisé');
  if (ph.coat === 'satin') parts.push('satiné');
  if (ph.eyes === 'odd') parts.push('yeux vairons');
  if (ph.eyes === 'glow') parts.push('yeux lumineux');
  if (ph.white > 0.15) parts.push('panaché');
  return parts.join(' · ');
}

/** Caractère avec son émoji, ex. « 😸 Joueur ». */
export function temperText(ph) {
  return `${ph.temperEmoji} ${ph.temperLabel}`;
}

/** Traits remarquables (pour le carnet de découvertes). */
export function traitsOf(ph) {
  const t = [`pattern:${ph.pattern}`, `temper:${ph.temper}`];
  if (ph.dilute) t.push('dilute:d');
  if (ph.silver) t.push('silver:I');
  t.push(`hair:${ph.hair}`, `coat:${ph.coat}`, `eyes:${ph.eyes}`);
  return t;
}

export const ALL_TRAITS = [
  ...Object.keys(LOCUS.pattern.alleles).map((a) => `pattern:${a}`),
  ...Object.keys(LOCUS.temper.alleles).map((a) => `temper:${a}`),
  'dilute:d',
  'silver:I',
  ...Object.keys(LOCUS.hair.alleles).map((a) => `hair:${a}`),
  ...Object.keys(LOCUS.coat.alleles).map((a) => `coat:${a}`),
  ...Object.keys(LOCUS.eyes.alleles).filter((a) => a !== 'N').map((a) => `eyes:${a}`),
];

export function traitLabel(t) {
  const [k, a] = t.split(':');
  if (k === 'dilute') return 'Robe pastel';
  return `${LOCUS[k].label} : ${LOCUS[k].alleles[a].label}`;
}

// ---------------------------------------------------------------------------
// Ressemblance avec un chat cible (défi)
// ---------------------------------------------------------------------------
function colorDist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / Math.sqrt(3);
}

export function similarity(phA, phB) {
  let score = 0;
  score += (phA.pattern === phB.pattern ? 1 : 0) * 0.25;
  score += Math.max(0, 1 - colorDist(phA.base, phB.base) * 2.5) * 0.25;
  const patMatters = phA.pattern !== 'solid' || phB.pattern !== 'solid';
  score += (patMatters ? Math.max(0, 1 - colorDist(phA.patternColor, phB.patternColor) * 2.5) : 1) * 0.12;
  score += (phA.hair === phB.hair ? 1 : 0) * 0.08;
  score += Math.max(0, 1 - Math.abs(phA.white - phB.white) * 2) * 0.06;
  score += (phA.coat === phB.coat ? 1 : 0) * 0.04;
  const sk = Object.keys(phA.shape);
  const shapeDiff = sk.reduce((s, k) => s + Math.abs(phA.shape[k] - phB.shape[k]), 0) / sk.length;
  score += Math.max(0, 1 - shapeDiff * 3) * 0.15;
  score += (phA.temper === phB.temper ? 1 : 0) * 0.05;
  return score;
}

// ---------------------------------------------------------------------------
// Noms
// ---------------------------------------------------------------------------
const SYL_A = ['Mi', 'Pi', 'Lou', 'Ca', 'Fé', 'Ti', 'Mo', 'Na', 'Zé', 'Ro', 'Bi', 'Su', 'Ga', 'Pa', 'Fi', 'Ché', 'No', 'Lu', 'Kiki', 'Pom'];
const SYL_B = ['mi', 'lou', 'net', 'rou', 'lix', 'nou', 'chou', 'pette', 'ka', 'zou', 'line', 'ron', 'tine', 'gou', 'mine', 'sko', 'do', 'li'];
export function randomName() {
  return pick(SYL_A) + pick(SYL_B);
}
