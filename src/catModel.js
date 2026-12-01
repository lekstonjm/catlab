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

const PATTERN_ID = { solid: 0, tabby: 1, spots: 2, rosette: 3, marble: 4, calico: 5, point: 6, galaxy: 7 };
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
  const L = 0.85 + shape.bodyLength * 0.55;
  const W = 0.78 + shape.bodyWidth * 0.5;
  const legLen = 0.22 + shape.legLength * 0.32;
  const headR = 0.25 + shape.headSize * 0.12;
  const earH = 0.12 + shape.earSize * 0.18;
  const earW = 0.065 + shape.earSize * 0.045;
  const tailLen = 0.35 + shape.tailLength * 0.85;
  const bodyY = legLen + 0.2 * W;
  const headX = L * 0.5 + headR * 0.55;
  const headY = bodyY + 0.26 + headR * 0.35;
  const tailX = -L * 0.52;
  return { L, W, legLen, headR, earH, earW, tailLen, bodyY, headX, headY, tailX };
}

function buildFurGeometry(a) {
  const { L, W, legLen, headR, earH, earW, tailLen, bodyY, headX, headY, tailX } = a;
  const parts = [];

  // Corps : poitrail, ventre, hanches
  parts.push(tag(sphere(1, L * 0.5, 0.23 * W, 0.22 * W, 0, bodyY, 0, 36), PART.body, 1));
  parts.push(tag(sphere(0.26 * W, 1, 1.02, 0.95, L * 0.24, bodyY + 0.02, 0), PART.body, 1));
  parts.push(tag(sphere(0.25 * W, 1.05, 1, 0.98, -L * 0.25, bodyY + 0.01, 0), PART.body, 1.05));
  // Cou
  parts.push(tag(sphere(0.16 * W, 1.1, 1.3, 1, L * 0.38, bodyY + 0.16, 0), PART.body, 0.9));

  // Tête + joues + museau
  parts.push(tag(sphere(headR, 0.95, 0.88, 1.05, headX, headY, 0, 32), PART.head, 0.55));
  for (const s of [-1, 1]) {
    parts.push(tag(sphere(headR * 0.5, 1, 0.85, 1, headX + headR * 0.35, headY - headR * 0.3, s * headR * 0.45), PART.head, 0.6));
  }
  parts.push(tag(sphere(headR * 0.38, 0.85, 0.7, 1.15, headX + headR * 0.8, headY - headR * 0.25, 0, 20), PART.muzzle, 0.25));

  // Oreilles (cônes aplatis)
  for (const s of [-1, 1]) {
    const e = new THREE.ConeGeometry(earW, earH, 14, 3);
    e.translate(0, earH / 2, 0);
    e.scale(0.45, 1, 1);
    e.rotateX(s * 0.38);
    e.rotateZ(-0.12);
    e.translate(headX - headR * 0.08, headY + headR * 0.62, s * headR * 0.48);
    parts.push(tag(e, PART.ear, 0.35));
  }

  // Pattes + coussinets
  const legR = 0.062 * W;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * L * 0.3 + (sx > 0 ? 0.02 : 0);
      const z = sz * 0.12 * W;
      const len = Math.max(0.02, bodyY - 2 * legR);
      const g = new THREE.CapsuleGeometry(legR, len, 6, 14);
      g.translate(x, legR + len / 2, z);
      parts.push(tag(g, PART.leg, 0.6));
      // cuisse
      if (sx < 0) parts.push(tag(sphere(0.12 * W, 1, 1.3, 0.8, x + 0.03, bodyY - 0.08, z * 1.05), PART.leg, 0.9));
      parts.push(tag(sphere(legR * 1.35, 1.35, 0.6, 1.05, x + 0.035, legR * 0.6, z), PART.leg, 0.45));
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
  for (const g of taperedTube(curve, 0.055 * W, 0.035, 40, 12)) parts.push(tag(g, PART.tail, 1.3));

  // Fusion (les géométries doivent être toutes indexées)
  const merged = mergeGeometries(parts.map((g) => (g.index ? g : g.toNonIndexed())), false);
  parts.forEach((g) => g.dispose());
  return { geometry: merged, tailPivot: base };
}

/**
 * Crée l'objet 3D complet d'un chat.
 * @returns {{group: THREE.Group, update(t:number):void, setHighlight(v:number):void, dispose():void}}
 */
export function createCat(ph, seed = 0) {
  const a = anatomy(ph.shape);
  const { geometry, tailPivot } = buildFurGeometry(a);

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

  const uniforms = {
    uTime: { value: 0 },
    uBase: { value: new THREE.Color().setRGB(...ph.base) },
    uPat: { value: new THREE.Color().setRGB(...ph.patternColor) },
    uPattern: { value: PATTERN_ID[ph.pattern] ?? 0 },
    uScale: { value: ph.scale },
    uContrast: { value: ph.contrast },
    uWarp: { value: ph.warp },
    uWhite: { value: ph.white },
    uSeed: { value: (seed % 1000) * 0.37 },
    uAnat: { value: new THREE.Vector4(a.headX, a.headY, a.bodyY, a.tailX) },
    uAnat2: { value: new THREE.Vector4(a.headR, a.L, a.legLen, 0) },
    uFurLen: { value: ph.furLength },
    uCurl: { value: ph.curl },
    uDensity: { value: ph.furLength > 0.05 ? 110 : 170 },
    uSheen: { value: ph.sheen },
    uIrid: { value: ph.iridescence },
    uTailPivot: { value: tailPivot },
    uBodyCenter: { value: new THREE.Vector3(0, a.bodyY, 0) },
    uWag: { value: 1 },
    uHighlight: { value: 0 },
  };
  const furMat = new THREE.ShaderMaterial({ vertexShader: furVertex, fragmentShader: furFragment, uniforms, side: THREE.DoubleSide });
  const fur = new THREE.Mesh(inst, furMat);
  fur.frustumCulled = false;

  const group = new THREE.Group();
  group.add(fur);

  // Yeux
  const eyeGeo = new THREE.SphereGeometry(a.headR * 0.2, 24, 16);
  const eyes = [];
  const eyeUniforms = [];
  [ph.eyeColor, ph.eyeColor2].forEach((c, i) => {
    const s = i === 0 ? -1 : 1;
    const u = {
      uIris: { value: new THREE.Color().setRGB(...c) },
      uGlow: { value: ph.eyeGlow },
      uTime: { value: 0 },
      uBlink: { value: 0 },
    };
    eyeUniforms.push(u);
    const m = new THREE.Mesh(eyeGeo, new THREE.ShaderMaterial({ vertexShader: eyeVertex, fragmentShader: eyeFragment, uniforms: u }));
    const dir = new THREE.Vector3(1, 0.12, s * 0.62).normalize();
    m.position.set(a.headX, a.headY + a.headR * 0.12, 0).addScaledVector(dir, a.headR * 0.86 + ph.furLength * 0.3);
    m.scale.set(1, 1, 0.75);
    m.lookAt(m.position.clone().add(dir));
    group.add(m);
    eyes.push(m);
  });

  // Truffe
  const noseGeo = new THREE.SphereGeometry(a.headR * 0.09, 12, 8);
  noseGeo.scale(0.7, 0.6, 1.1);
  const nose = new THREE.Mesh(noseGeo, new THREE.ShaderMaterial({
    vertexShader: simpleVertex, fragmentShader: simpleFragment,
    uniforms: { uColor: { value: new THREE.Color(ph.pattern === 'galaxy' ? 0x221133 : 0xd4848a) } },
  }));
  nose.position.set(a.headX + a.headR * 1.1, a.headY - a.headR * 0.12, 0);
  group.add(nose);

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
  for (const c of group.children) c.position.x -= centerX;
  shadow.position.x += centerX * 0.4;

  let nextBlink = 1 + Math.random() * 4;
  const phase = Math.random() * 10;

  return {
    group,
    anatomy: a,
    headPos: new THREE.Vector3(a.headX - centerX, a.headY, 0),
    height: a.headY + a.headR + a.earH,
    update(t) {
      uniforms.uTime.value = t + phase;
      for (const u of eyeUniforms) u.uTime.value = t + phase;
      // Clignement des yeux
      const dt = t - nextBlink;
      let blink = 0;
      if (dt > 0) {
        blink = Math.sin(Math.min(dt / 0.18, 1) * Math.PI);
        if (dt > 0.18) nextBlink = t + 2 + Math.random() * 5;
      }
      for (const u of eyeUniforms) u.uBlink.value = blink;
    },
    setHighlight(v) { uniforms.uHighlight.value = v; },
    dispose() {
      inst.dispose(); geometry.dispose(); furMat.dispose();
      eyeGeo.dispose(); eyes.forEach((e) => e.material.dispose());
      noseGeo.dispose(); nose.material.dispose();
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
