// ---------------------------------------------------------------------------
// Construction 3D d'un chat (et de son œuf) à partir de son phénotype.
// Toutes les parties fourrées sont fusionnées en une seule géométrie, dessinée
// en plusieurs couches instanciées (fourrure "shell").
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  furVertex, furFragment, eyeVertex, eyeFragment, simpleVertex, simpleFragment,
  shadowVertex, shadowFragment, eggVertex, eggFragment,
} from './shaders.js';

const PATTERN_ID = {
  solid: 0, tabby: 1, spots: 2, rosette: 3, marble: 4, calico: 5, point: 6, galaxy: 7,
  classic: 8, tortie: 9, ticked: 10, hearts: 11, rainbow: 12,
};
const PART = { body: 0, head: 1, ear: 2, leg: 3, tail: 4, muzzle: 5 };

export let FUR_LAYERS = 16;
export function setFurQuality(layers) { FUR_LAYERS = layers; }

function tag(geo, part, fur) {
  const g = geo.index ? geo : geo;
  // On ne garde que les attributs communs pour pouvoir fusionner.
  for (const k of Object.keys(g.attributes)) {
    if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  }
  const n = g.attributes.position.count;
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(n).fill(part), 1));
  g.setAttribute('aFur', new THREE.Float32BufferAttribute(new Float32Array(n).fill(fur), 1));
  return g;
}

function sphere(r, sx, sy, sz, x, y, z, seg = 28) {
  const g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75));
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

/** Tube effilé le long d'une courbe (pour la queue). */
function taperedTube(curve, r0, r1, tubular = 40, radial = 12) {
  const g = new THREE.TubeGeometry(curve, tubular, 1, radial, false);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    const c = curve.getPointAt(t);
    const r = THREE.MathUtils.lerp(r0, r1, Math.pow(t, 1.3));
    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      v.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(r).add(c);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  // Bout arrondi
  const end = curve.getPointAt(1);
  const cap = new THREE.SphereGeometry(r1, 12, 8);
  cap.translate(end.x, end.y, end.z);
  const start = curve.getPointAt(0);
  const cap0 = new THREE.SphereGeometry(r0, 12, 8);
  cap0.translate(start.x, start.y, start.z);
  g.computeVertexNormals();
  return [g, cap, cap0];
}

/** Calcule les dimensions du chat à partir des gènes de forme (0..1). */
export function anatomy(shape) {
  // Proportions « chibi » : grosse tête, corps rond et compact, pattes courtes
  const L = 0.72 + shape.bodyLength * 0.42;
  const W = 0.85 + shape.bodyWidth * 0.45;
  const legLen = 0.15 + shape.legLength * 0.22;
  const headR = 0.31 + shape.headSize * 0.11;
  const earH = 0.12 + shape.earSize * 0.14;
  const earW = 0.085 + shape.earSize * 0.045;
  const tailLen = 0.35 + shape.tailLength * 0.75;
  const bodyY = legLen + 0.2 * W;
  const headX = L * 0.42 + headR * 0.55;
  const headY = bodyY + 0.24 + headR * 0.45;
  const tailX = -L * 0.5;
  return { L, W, legLen, headR, earH, earW, tailLen, bodyY, headX, headY, tailX };
}

function buildFurGeometry(a) {
  const { L, W, headR, earH, earW, tailLen, bodyY, headX, headY, tailX } = a;
  const parts = [];

  // Corps rond : ventre, poitrail, hanches
  parts.push(tag(sphere(1, L * 0.5, 0.25 * W, 0.24 * W, 0, bodyY, 0, 36), PART.body, 1));
  parts.push(tag(sphere(0.27 * W, 1, 1.02, 0.97, L * 0.22, bodyY + 0.03, 0), PART.body, 1));
  parts.push(tag(sphere(0.27 * W, 1.05, 1, 1, -L * 0.22, bodyY + 0.01, 0), PART.body, 1.05));
  // Cou
  parts.push(tag(sphere(0.17 * W, 1.1, 1.3, 1, L * 0.34, bodyY + 0.17, 0), PART.body, 0.9));

  // Tête ronde + bonnes joues + petit museau
  parts.push(tag(sphere(headR, 1.0, 0.92, 1.08, headX, headY, 0, 36), PART.head, 0.5));
  for (const s of [-1, 1]) {
    parts.push(tag(sphere(headR * 0.55, 1, 0.82, 1, headX + headR * 0.3, headY - headR * 0.32, s * headR * 0.45), PART.head, 0.6));
  }
  for (const s of [-1, 1]) {
    parts.push(tag(sphere(headR * 0.21, 0.85, 0.8, 1, headX + headR * 0.8, headY - headR * 0.3, s * headR * 0.15, 20), PART.muzzle, 0.18));
  }
  parts.push(tag(sphere(headR * 0.14, 0.9, 0.75, 1.1, headX + headR * 0.78, headY - headR * 0.45, 0, 16), PART.muzzle, 0.15));

  // Oreilles : cônes larges et arrondis, bien écartés
  for (const s of [-1, 1]) {
    const e = new THREE.ConeGeometry(earW, earH, 16, 4);
    // bout arrondi : on tasse le sommet du cône
    const pos = e.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / earH + 0.5; // 0 base .. 1 pointe
      const k = 1 + 0.35 * Math.sin(y * Math.PI) ;
      pos.setX(i, pos.getX(i) * k);
      pos.setZ(i, pos.getZ(i) * k);
    }
    e.computeVertexNormals();
    e.translate(0, earH / 2, 0);
    e.scale(0.5, 1, 1);
    e.rotateX(s * 0.42);
    e.rotateZ(-0.08);
    e.translate(headX - headR * 0.1, headY + headR * 0.6, s * headR * 0.5);
    parts.push(tag(e, PART.ear, 0.35));
  }

  // Pattes courtes et gros coussinets
  const legR = 0.07 * W;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * L * 0.28 + (sx > 0 ? 0.02 : 0);
      const z = sz * 0.13 * W;
      const len = Math.max(0.02, bodyY - 2 * legR);
      const g = new THREE.CapsuleGeometry(legR, len, 6, 14);
      g.translate(x, legR + len / 2, z);
      parts.push(tag(g, PART.leg, 0.6));
      if (sx < 0) parts.push(tag(sphere(0.13 * W, 1, 1.2, 0.8, x + 0.03, bodyY - 0.06, z * 1.05), PART.leg, 0.9));
      parts.push(tag(sphere(legR * 1.5, 1.3, 0.65, 1.1, x + 0.04, legR * 0.65, z), PART.leg, 0.45));
    }
  }

  // Queue
  const base = new THREE.Vector3(tailX + 0.06, bodyY + 0.06, 0);
  const curve = new THREE.CatmullRomCurve3([
    base,
    base.clone().add(new THREE.Vector3(-0.16, 0.06, 0).multiplyScalar(tailLen)),
    base.clone().add(new THREE.Vector3(-0.3, 0.32, 0.03).multiplyScalar(tailLen)),
    base.clone().add(new THREE.Vector3(-0.28, 0.66, 0.06).multiplyScalar(tailLen)),
    base.clone().add(new THREE.Vector3(-0.14, 0.86, 0.04).multiplyScalar(tailLen)),
  ]);
  for (const g of taperedTube(curve, 0.06 * W, 0.04, 40, 12)) parts.push(tag(g, PART.tail, 1.3));

  const merged = mergeGeometries(parts.map((g) => (g.index ? g : g.toNonIndexed())), false);
  parts.forEach((g) => g.dispose());
  return { geometry: merged, tailPivot: base };
}

// ---------------------------------------------------------------------------
// Caractères : comment chaque allèle du gène « temper » se traduit en attitude
// ---------------------------------------------------------------------------
//  lid      paupière au repos         pupil   largeur de pupille
//  tilt     paupière inclinée         ear     oreilles couchées (rad)
//  tail     queue basse (rad)         wag     vitesse / amplitude de la queue
//  mouth    0 ω · 1 grognon · 2 o     blush   joues roses
//  emote    bulle d'humeur            moves   animations spécifiques
export const TEMPERS = {
  playful:   { lid: 0,    tilt: 0,   pupil: 0.5,  ear: -0.05, tail: -0.15, wag: [5, 0.6],   mouth: 0, blush: 0.6, emote: ['♪', '#ffc93c'], moves: ['bounce', 'headTilt'] },
  prankster: { lid: 0.1,  tilt: 0.1, pupil: 0.4,  ear: 0,     tail: -0.1,  wag: [3, 0.5],   mouth: 0, blush: 0.4, emote: ['★', '#ffd84a'], moves: ['wink', 'headTilt', 'bounce'] },
  curious:   { lid: 0,    tilt: 0,   pupil: 0.42, ear: -0.12, tail: -0.2,  wag: [2, 0.25],  mouth: 0, blush: 0.4, emote: ['?', '#7fd3ff'], moves: ['lookAround'] },
  cuddly:    { lid: 0.18, tilt: 0,   pupil: 0.38, ear: 0,     tail: 0,     wag: [1.6, 0.3], mouth: 0, blush: 1,   emote: ['♥', '#ff6fa5'], moves: ['slowBlink', 'headTilt', 'purr'] },
  grumpy:    { lid: 0.42, tilt: 0.4, pupil: 0.16, ear: 0.45,  tail: 0.1,   wag: [1.3, 0.8], mouth: 1, blush: 0,   emote: ['#', '#ff5a4f'], moves: ['flick'] },
  sleepy:    { lid: 0.62, tilt: -0.1, pupil: 0.3, ear: 0.2,   tail: 0.35,  wag: [0.7, 0.12], mouth: 0, blush: 0.35, emote: ['z', '#b7a7ff'], moves: ['nod', 'deepBreath'] },
  fearful:   { lid: 0,    tilt: -0.2, pupil: 0.62, ear: 1.0,  tail: 0.9,   wag: [1, 0.08],  mouth: 2, blush: 0.2, emote: ['!', '#ffe14d'], moves: ['tremble', 'crouch'] },
};

const emoteTextures = new Map();
function emoteTexture(char, color) {
  const key = char + color;
  if (emoteTextures.has(key)) return emoteTextures.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.lineJoin = 'round';
  if (char === '#') {
    // « veine de colère » façon manga, dessinée à la main
    g.strokeStyle = color; g.lineWidth = 14; g.lineCap = 'round';
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      g.beginPath();
      g.moveTo(64 + sx * 14, 64 + sy * 44);
      g.quadraticCurveTo(64 + sx * 16, 64 + sy * 16, 64 + sx * 44, 64 + sy * 14);
      g.stroke();
    }
  } else {
    g.font = 'bold 96px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 14; g.strokeStyle = '#2a1030';
    g.strokeText(char, 64, 68);
    g.fillStyle = color;
    g.fillText(char, 64, 68);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  emoteTextures.set(key, tex);
  return tex;
}

/**
 * Crée l'objet 3D complet d'un chat.
 * @returns {{group: THREE.Group, update(t:number):void, setHighlight(v:number):void, dispose():void}}
 */
export function createCat(ph, seed = 0) {
  const a = anatomy(ph.shape);
  const { geometry, tailPivot } = buildFurGeometry(a);
  const temper = TEMPERS[ph.temper] || TEMPERS.curious;
  const energy = 0.65 + (ph.energy ?? 0.5) * 0.7; // vitesse des animations

  // Instancing : une instance par couche de fourrure (0 = peau)
  const layers = FUR_LAYERS;
  const inst = new THREE.InstancedBufferGeometry();
  inst.index = geometry.index;
  for (const k of Object.keys(geometry.attributes)) inst.setAttribute(k, geometry.attributes[k]);
  const layerData = new Float32Array(layers + 1);
  for (let i = 0; i <= layers; i++) layerData[i] = i / layers;
  inst.setAttribute('aLayer', new THREE.InstancedBufferAttribute(layerData, 1));
  inst.instanceCount = layers + 1;
  inst.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 2);

  const nosePos = new THREE.Vector3(a.headX + a.headR * 0.99 + ph.furLength * 0.15, a.headY - a.headR * 0.16, 0);
  const neck = new THREE.Vector3(a.L * 0.36, a.bodyY + 0.12, 0);
  const headMat = new THREE.Matrix4();

  const uniforms = {
    uTime: { value: 0 },
    uBase: { value: new THREE.Color().setRGB(...ph.base) },
    uPat: { value: new THREE.Color().setRGB(...ph.patternColor) },
    uPattern: { value: PATTERN_ID[ph.pattern] ?? 0 },
    uPattern2: { value: PATTERN_ID[ph.pattern2] ?? 0 },
    uMix: { value: ph.patternMix ?? 0 },
    uThird: { value: new THREE.Color().setRGB(...(ph.thirdColor ?? ph.patternColor)) },
    uSilver: { value: ph.silver ? 1 : 0 },
    uShade: { value: Math.max(0, ((ph.shade ?? 0) - 0.3) / 0.7) },
    uScale: { value: ph.scale },
    uContrast: { value: ph.contrast },
    uWarp: { value: ph.warp },
    uWhite: { value: ph.white },
    uSeed: { value: (seed % 1000) * 0.37 },
    uAnat: { value: new THREE.Vector4(a.headX, a.headY, a.bodyY, a.tailX) },
    uAnat2: { value: new THREE.Vector4(a.headR, a.L, a.legLen, 0) },
    uFurLen: { value: ph.furLength },
    uCurl: { value: ph.curl },
    uDensity: { value: ph.furLength > 0.05 ? 75 : 120 },
    uSheen: { value: ph.sheen },
    uIrid: { value: ph.iridescence },
    uTailPivot: { value: tailPivot },
    uBodyCenter: { value: new THREE.Vector3(0, a.bodyY, 0) },
    uWagSpeed: { value: temper.wag[0] * energy },
    uWagAmp: { value: temper.wag[1] },
    uTailDrop: { value: temper.tail },
    uBreath: { value: temper.moves.includes('deepBreath') ? 0.04 : 0.018 },
    uBreathSpeed: { value: (temper.moves.includes('deepBreath') ? 1.2 : 2.2) * energy },
    uEarAngle: { value: temper.ear },
    uEarBase: { value: new THREE.Vector3(a.headX - a.headR * 0.1, a.headY + a.headR * 0.6, a.headR * 0.5) },
    uHeadMat: { value: headMat },
    uMouth: { value: nosePos.clone().add(new THREE.Vector3(-a.headR * 0.05, -a.headR * 0.12, 0)) },
    uMouthShape: { value: temper.mouth },
    uBlush: { value: temper.blush },
    uHighlight: { value: 0 },
  };
  // alphaToCoverage : bords des brins anticrénelés par le MSAA, sans tri de transparence
  const furMat = new THREE.ShaderMaterial({ vertexShader: furVertex, fragmentShader: furFragment, uniforms, side: THREE.DoubleSide, alphaToCoverage: true });
  const fur = new THREE.Mesh(inst, furMat);
  fur.frustumCulled = false;

  // group (rotation de la vue) > rig (posture, sauts) > fourrure + tête
  const group = new THREE.Group();
  const rig = new THREE.Group();
  group.add(rig);
  rig.add(fur);
  const head = new THREE.Group();
  head.matrixAutoUpdate = false;
  rig.add(head);

  // Grands yeux expressifs
  const eyeGeo = new THREE.SphereGeometry(a.headR * 0.26, 28, 20);
  const eyes = [];
  const eyeUniforms = [];
  const lidColor = new THREE.Color().setRGB(...(ph.pattern === 'point' ? ph.patternColor : ph.base));
  [ph.eyeColor, ph.eyeColor2].forEach((c, i) => {
    const s = i === 0 ? -1 : 1;
    const u = {
      uIris: { value: new THREE.Color().setRGB(...c) },
      uLidColor: { value: lidColor },
      uGlow: { value: ph.eyeGlow },
      uTime: { value: 0 },
      uBlink: { value: 0 },
      uLid: { value: temper.lid },
      uTilt: { value: temper.tilt },
      uSide: { value: s },
      uPupil: { value: temper.pupil },
    };
    eyeUniforms.push(u);
    const m = new THREE.Mesh(eyeGeo, new THREE.ShaderMaterial({ vertexShader: eyeVertex, fragmentShader: eyeFragment, uniforms: u }));
    const dir = new THREE.Vector3(1, 0.06, s * 0.42).normalize();
    m.position.set(a.headX, a.headY + a.headR * 0.02, 0).addScaledVector(dir, a.headR * 0.97 + ph.furLength * 0.3);
    m.scale.set(1, 1.05, 0.5);
    m.lookAt(m.position.clone().add(dir));
    head.add(m);
    eyes.push(m);
  });

  // Petite truffe
  // Truffe en triangle arrondi (pointe vers le bas)
  const noseGeo = new THREE.ConeGeometry(a.headR * 0.085, a.headR * 0.07, 3, 1);
  noseGeo.rotateX(Math.PI);            // pointe vers le bas
  noseGeo.rotateY(Math.PI / 6);
  noseGeo.rotateZ(-Math.PI / 2 + 0.35); // face vers l'avant
  noseGeo.scale(0.8, 0.75, 1.15);
  noseGeo.computeVertexNormals();
  const nose = new THREE.Mesh(noseGeo, new THREE.ShaderMaterial({
    vertexShader: simpleVertex, fragmentShader: simpleFragment,
    uniforms: { uColor: { value: new THREE.Color(ph.pattern === 'galaxy' ? 0x221133 : 0xf08f9c) } },
  }));
  nose.position.copy(nosePos);
  head.add(nose);

  // Moustaches : fines courbes effilées, trois de chaque côté
  const whiskerParts = [];
  for (const sd of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const start = new THREE.Vector3(a.headX + a.headR * 0.86, a.headY - a.headR * (0.24 + k * 0.06), sd * a.headR * 0.24);
      const dir = new THREE.Vector3(0.25, 0.12 - k * 0.14, sd).normalize();
      const len = a.headR * (1.05 - Math.abs(k - 1) * 0.12) + ph.furLength;
      const end = start.clone().addScaledVector(dir, len);
      const mid = start.clone().lerp(end, 0.5).add(new THREE.Vector3(0.02, 0.04, 0));
      end.y -= len * 0.12; // retombent un peu
      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const g = new THREE.TubeGeometry(curve, 10, a.headR * 0.008, 4, false);
      // effilées vers la pointe
      const pos = g.attributes.position;
      const v3 = new THREE.Vector3();
      for (let i = 0; i <= 10; i++) {
        const c = curve.getPointAt(i / 10);
        for (let j = 0; j <= 4; j++) {
          const idx = i * 5 + j;
          v3.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(1 - i / 12).add(c);
          pos.setXYZ(idx, v3.x, v3.y, v3.z);
        }
      }
      whiskerParts.push(g);
    }
  }
  const whiskerGeo = mergeGeometries(whiskerParts);
  whiskerParts.forEach((g) => g.dispose());
  const whiskerLum = 0.299 * ph.base[0] + 0.587 * ph.base[1] + 0.114 * ph.base[2];
  const whiskers = new THREE.Mesh(whiskerGeo, new THREE.ShaderMaterial({
    vertexShader: simpleVertex, fragmentShader: simpleFragment,
    uniforms: { uColor: { value: new THREE.Color(whiskerLum > 0.82 ? 0xb8aab8 : 0xfbf7f2) } },
  }));
  head.add(whiskers);

  // Bulle d'humeur
  const emote = new THREE.Sprite(new THREE.SpriteMaterial({ map: emoteTexture(...temper.emote), transparent: true, depthWrite: false }));
  const emoteBase = new THREE.Vector3(a.headX + a.headR * 0.4, a.headY + a.headR + a.earH * 0.6, 0);
  emote.position.copy(emoteBase);
  emote.material.opacity = 0;
  rig.add(emote);

  // Ombre portée
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(a.L * 2.2, a.L * 1.3),
    new THREE.ShaderMaterial({ vertexShader: shadowVertex, fragmentShader: shadowFragment, transparent: true, depthWrite: false, uniforms: { uOpacity: { value: 0.35 } } }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.002;
  group.add(shadow);

  // Centrage horizontal
  const centerX = (a.headX + a.headR + a.tailX - a.tailLen * 0.3) / 2;
  rig.position.x = -centerX;
  shadow.position.x = -centerX * 0.6;

  let nextBlink = 1 + Math.random() * 4;
  const phase = Math.random() * 10;
  const has = (m) => temper.moves.includes(m);
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const tmp = new THREE.Matrix4();

  return {
    group,
    anatomy: a,
    headPos: new THREE.Vector3(a.headX - centerX, a.headY, 0),
    height: a.headY + a.headR + a.earH,
    update(t) {
      const T = (t + phase) * energy;
      uniforms.uTime.value = t + phase;
      for (const u of eyeUniforms) u.uTime.value = t + phase;

      // --- posture du corps
      let y = 0, x = 0, squash = 1;
      if (has('bounce')) {
        const h = Math.max(0, Math.sin(T * 3.2));
        y = h * h * 0.08;
        squash = 1 - (1 - h) * 0.03;
      }
      if (has('tremble')) x = Math.sin(t * 47) * 0.005;
      if (has('crouch')) squash *= 0.9;
      if (has('purr')) x = Math.sin(t * 60) * 0.0015;
      rig.position.set(-centerX + x, y, 0);
      rig.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
      shadow.material.uniforms.uOpacity.value = 0.35 - y * 1.5;

      // --- mouvements de la tête (pivot au cou)
      let tiltX = 0, yaw = 0, pitch = 0;
      if (has('headTilt')) tiltX = Math.sin(T * 0.9) * 0.22;
      if (has('lookAround')) { yaw = Math.sin(T * 0.7) * 0.45; tiltX = Math.sin(T * 1.1 + 1) * 0.25; }
      if (has('nod')) pitch = -0.12 - Math.max(0, Math.sin(T * 0.45)) * 0.18;
      if (has('flick')) yaw = 0.25 + Math.sin(T * 0.3) * 0.1; // détourne la tête, vexé
      if (has('crouch')) pitch = -0.08;
      e.set(tiltX, yaw, pitch, 'YXZ');
      q.setFromEuler(e);
      headMat.makeTranslation(neck.x, neck.y, neck.z)
        .multiply(tmp.makeRotationFromQuaternion(q))
        .multiply(tmp.makeTranslation(-neck.x, -neck.y, -neck.z));
      head.matrix.copy(headMat);
      head.matrixWorldNeedsUpdate = true;

      // --- clignements (lents chez le câlin = « bisou de chat »)
      const blinkLen = has('slowBlink') ? 0.7 : 0.18;
      const dt = t - nextBlink;
      let blink = 0;
      if (dt > 0) {
        blink = Math.sin(Math.min(dt / blinkLen, 1) * Math.PI);
        if (has('slowBlink')) blink = Math.min(1, blink * 1.6);
        if (dt > blinkLen) nextBlink = t + 2 + Math.random() * 4;
      }
      eyeUniforms[0].uBlink.value = blink;
      eyeUniforms[1].uBlink.value = blink;
      if (has('wink')) {
        const w = Math.max(0, Math.sin(T * 0.8));
        eyeUniforms[1].uBlink.value = Math.max(blink, w > 0.97 ? 1 : 0);
      }

      // --- bulle d'humeur (apparaît, monte et s'efface)
      const period = 4.5;
      const u = ((t + phase * 3) % period) / period;
      const show = u < 0.4 ? u / 0.4 : 1;
      const k = u < 0.4 ? Math.sin(show * Math.PI) : 0;
      emote.material.opacity = k;
      const sz = a.headR * 0.55 * (0.7 + 0.3 * Math.min(1, show * 3));
      emote.scale.set(sz, sz, sz);
      emote.position.copy(emoteBase);
      emote.position.y += show * 0.15;
      if (temper.emote[0] === 'z') emote.position.x -= show * 0.08;
      emote.material.rotation = Math.sin(t * 3) * 0.15;
    },
    setHighlight(v) { uniforms.uHighlight.value = v; },
    dispose() {
      inst.dispose(); geometry.dispose(); furMat.dispose();
      eyeGeo.dispose(); eyes.forEach((m) => m.material.dispose());
      noseGeo.dispose(); nose.material.dispose();
      whiskerGeo.dispose(); whiskers.material.dispose();
      emote.material.dispose();
      shadow.geometry.dispose(); shadow.material.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// Œuf
// ---------------------------------------------------------------------------
const eggProfile = (() => {
  const pts = [];
  const n = 32;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const ang = t * Math.PI;
    const y = -Math.cos(ang);
    // Forme d'œuf : plus large en bas
    const r = Math.sin(ang) * (0.78 - 0.12 * y);
    pts.push(new THREE.Vector2(Math.max(r, 0.0001), y));
  }
  return pts;
})();

export function createEgg(ph, seed = 0) {
  const geo = new THREE.LatheGeometry(eggProfile, 40);
  geo.scale(0.42, 0.5, 0.42);
  geo.translate(0, 0.5, 0);
  const uniforms = {
    uBase: { value: new THREE.Color().setRGB(...ph.base) },
    uPat: { value: new THREE.Color().setRGB(...ph.patternColor) },
    uPattern: { value: PATTERN_ID[ph.pattern] ?? 0 },
    uSeed: { value: (seed % 1000) * 0.37 },
    uCrack: { value: 0 },
    uHighlight: { value: 0 },
    uTime: { value: 0 },
  };
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: eggVertex, fragmentShader: eggFragment, uniforms }));
  const group = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.add(mesh);
  group.add(pivot);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({ vertexShader: shadowVertex, fragmentShader: shadowFragment, transparent: true, depthWrite: false, uniforms: { uOpacity: { value: 0.35 } } }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.002;
  group.add(shadow);
  const phase = Math.random() * 10;
  return {
    group,
    height: 1,
    uniforms,
    update(t, hatchProgress = 0) {
      uniforms.uTime.value = t;
      // Petit balancement, de plus en plus fort pendant l'éclosion
      const k = 0.04 + hatchProgress * 0.25;
      pivot.rotation.z = Math.sin((t + phase) * (2 + hatchProgress * 14)) * k * (0.5 + 0.5 * Math.sin((t + phase) * 0.8));
      uniforms.uCrack.value = hatchProgress;
    },
    setHighlight(v) { uniforms.uHighlight.value = v; },
    dispose() { geo.dispose(); mesh.material.dispose(); shadow.geometry.dispose(); shadow.material.dispose(); },
  };
}
