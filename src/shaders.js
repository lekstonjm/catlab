// ---------------------------------------------------------------------------
// Shaders GLSL de CatLab
//
// Le pelage est rendu avec la technique des "shells" (coquilles) : le même
// maillage est dessiné N fois (instancing), chaque couche étant poussée le long
// de la normale. Dans le fragment shader, chaque couche ne garde que les
// "brins" assez hauts -> effet de fourrure volumétrique.
//
// Les motifs (tigré, taches, rosettes, marbré, calico, colourpoint, galaxie)
// sont calculés procéduralement en 3D dans l'espace local du chat, ce qui les
// rend continus d'une partie du corps à l'autre (pas besoin d'UV).
// ---------------------------------------------------------------------------

export const NOISE = /* glsl */ `
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x),
        mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x),
        mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}
// Distance aux deux points de Voronoï les plus proches (F1, F2)
vec2 voronoi(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float f1 = 8.0, f2 = 8.0;
  for (int z = -1; z <= 1; z++)
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 r = g + hash33(i + g) - f;
    float d = dot(r, r);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) { f2 = d; }
  }
  return sqrt(vec2(f1, f2));
}
`;

export const COAT = /* glsl */ `
uniform vec3 uBase;
uniform vec3 uPat;
uniform vec3 uThird;    // 3e couleur (écaille, rosettes, calico)
uniform float uPattern;
uniform float uPattern2; // motif secondaire (allèle récessif)
uniform float uMix;      // part du motif secondaire (0 = aucun)
uniform float uScale;
uniform float uContrast;
uniform float uWarp;
uniform float uWhite;
uniform float uSilver;
uniform float uShade;
uniform float uSeed;
uniform vec4 uAnat;   // headX, headY, bodyY, tailX
uniform vec4 uAnat2;  // headR, bodyLen, legLen, earTopY

float dot2(vec2 v) { return dot(v, v); }
// Distance signée à un cœur (pointe en bas, hauteur ~1)
float sdHeart(vec2 p) {
  p.x = abs(p.x);
  if (p.y + p.x > 1.0) return sqrt(dot2(p - vec2(0.25, 0.75))) - sqrt(2.0) / 4.0;
  return sqrt(min(dot2(p - vec2(0.0, 1.0)), dot2(p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y);
}
vec3 hsv2rgb(vec3 c) {
  vec3 k = clamp(abs(mod(c.x * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return c.z * mix(vec3(1.0), k, c.y);
}
// Point de Voronoï le plus proche : renvoie le vecteur vers ce point
vec3 nearestCell(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float best = 9.0; vec3 res = vec3(0.0);
  for (int z = -1; z <= 1; z++)
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 r = g + hash33(i + g) - f;
    float d = dot(r, r);
    if (d < best) { best = d; res = r; }
  }
  return res;
}

// Couleur d'un motif donné au point p (espace local du chat).
// n : normale au repos, layer : hauteur dans la fourrure (0 racine, 1 pointe)
vec3 patternColor(int pat, vec3 p, vec3 n, float layer, out float emissive) {
  emissive = 0.0;
  vec3 q = p * uScale + uSeed;
  float w = fbm(q * 0.7);
  vec3 col = uBase;

  if (pat == 1) {
    // Tigré (mackerel) : rayures transversales + raie dorsale
    float stripeCoord = p.x * uScale * 2.2 + abs(p.z) * 0.8 + p.y * 1.4 + w * uWarp * 5.0;
    float m = smoothstep(0.3, 0.7, sin(stripeCoord * 3.14159));
    float dorsal = smoothstep(0.08, 0.0, abs(p.z)) * smoothstep(uAnat.z, uAnat.z + 0.2, p.y);
    col = mix(uBase, uPat, clamp(m + dorsal * 0.6, 0.0, 1.0) * uContrast);
  } else if (pat == 2) {
    // Tacheté
    vec2 v = voronoi(q * 1.6 + w * uWarp * 2.0);
    col = mix(uBase, uPat, (1.0 - smoothstep(0.22, 0.32, v.x)) * uContrast);
  } else if (pat == 3) {
    // Rosettes : anneaux sombres autour d'un centre de 3e couleur
    vec2 v = voronoi(q * 1.3 + w * uWarp * 1.5);
    float edge = v.y - v.x;
    float ring = smoothstep(0.32, 0.42, v.x) * (1.0 - smoothstep(0.05, 0.12, edge));
    float inner = 1.0 - smoothstep(0.3, 0.4, v.x);
    col = mix(uBase, mix(uBase, uThird, 0.55), inner * 0.8 * uContrast);
    float spot = 1.0 - smoothstep(0.1, 0.18, edge);
    col = mix(col, uPat, max(ring, spot * 0.9) * uContrast);
  } else if (pat == 4) {
    // Marbré
    float nn = fbm(q * 0.6 + vec3(w * uWarp * 2.0));
    float m = 1.0 - smoothstep(0.25, 0.55, abs(sin(nn * (8.0 + uWarp * 6.0))));
    col = mix(uBase, uPat, m * uContrast);
  } else if (pat == 5) {
    // Calico : plages blanches, couleur de base et couleur du motif
    float a = fbm(q * 0.45 + 3.0), b = fbm(q * 0.45 + 41.0);
    col = vec3(0.95, 0.93, 0.9);
    col = mix(col, uBase, smoothstep(0.47, 0.52, a));
    col = mix(col, uPat, smoothstep(0.5, 0.55, b) * uContrast);
    col = mix(col, uThird, smoothstep(0.6, 0.64, fbm(q * 0.6 + 17.0)) * 0.7);
  } else if (pat == 6) {
    // Colourpoint : extrémités plus foncées
    float face = smoothstep(uAnat.x, uAnat.x + uAnat2.x * 0.9, p.x);
    float ears = smoothstep(uAnat.y + uAnat2.x * 0.5, uAnat.y + uAnat2.x * 0.9, p.y);
    float legs = smoothstep(uAnat2.z * 0.75, uAnat2.z * 0.25, p.y);
    float tail = smoothstep(uAnat.w + 0.05, uAnat.w - 0.25, p.x);
    float m = clamp(max(max(face, ears), max(legs, tail)) + (w - 0.5) * 0.4, 0.0, 1.0);
    col = mix(mix(uBase, vec3(0.96, 0.93, 0.86), 0.55), uPat, m * uContrast);
  } else if (pat == 7) {
    // Galaxie (mutant) : nébuleuse et étoiles émissives
    float nn = fbm(q * 0.5 + w * uWarp * 3.0);
    col = mix(uBase * 0.18 + vec3(0.01, 0.01, 0.04), uPat * 0.8, smoothstep(0.35, 0.75, nn) * uContrast);
    vec2 v = voronoi(p * 22.0 + uSeed);
    float star = (1.0 - smoothstep(0.02, 0.09, v.x)) * step(0.6, hash13(floor(p * 22.0 + uSeed)));
    col = mix(col, vec3(1.0, 0.97, 0.9), star);
    emissive = star + smoothstep(0.6, 0.85, nn) * 0.25;
  } else if (pat == 8) {
    // Tigré classique : spirale « cible » sur les flancs, lignes sur le dos
    vec2 fl = vec2(p.x + uAnat2.y * 0.05, (p.y - uAnat.z) * 1.4);
    float d = length(fl) * uScale * 2.6 + w * uWarp * 2.5;
    float swirl = smoothstep(0.25, 0.65, sin(d * 3.14159 + atan(fl.y, fl.x) * 0.5));
    float back = smoothstep(uAnat.z + 0.1, uAnat.z + 0.24, p.y + (w - 0.5) * 0.1);
    float lines = smoothstep(0.4, 0.8, sin(abs(p.z) * uScale * 9.0 + 1.5));
    float flank = smoothstep(0.05, 0.16, abs(p.z)) * (1.0 - back);
    float m = mix(lines * back, swirl, flank);
    // pattes, tête, queue : rayures classiques
    float limbs = 1.0 - smoothstep(uAnat2.y * 0.45, uAnat2.y * 0.55, abs(p.x)) * smoothstep(uAnat2.z * 0.6, uAnat2.z, p.y);
    float stripes = smoothstep(0.3, 0.7, sin((p.y * 2.0 + p.x) * uScale * 2.5 * 3.14159 + w * 3.0));
    m = mix(m, stripes, clamp(limbs, 0.0, 1.0) * 0.8);
    col = mix(uBase, uPat, m * uContrast);
  } else if (pat == 9) {
    // Écaille de tortue : mosaïque fine de deux couleurs + touches de la 3e
    float a = fbm(q * 1.4 + w * uWarp * 2.0);
    col = mix(uBase, uPat, smoothstep(0.44, 0.56, a) * uContrast);
    col = mix(col, uThird, smoothstep(0.58, 0.66, fbm(q * 0.9 + 7.0)) * 0.85);
  } else if (pat == 10) {
    // Tiqueté (abyssin) : chaque poil est bagué -> effet poivre et sel
    float band = smoothstep(0.35, 0.65, sin((layer * 2.2 + hash13(floor(p * 120.0)) * 0.6) * 6.2831));
    col = mix(uBase, uPat, band * uContrast * 0.85);
    // fines rayures résiduelles sur les pattes et la queue
    float legBars = smoothstep(uAnat2.z, uAnat2.z * 0.4, p.y) * smoothstep(0.5, 0.8, sin(p.y * uScale * 9.0));
    col = mix(col, uPat, legBars * 0.6 * uContrast);
  } else if (pat == 11) {
    // Cœurs (mutant) : taches en forme de cœur, à l'endroit sur le corps
    vec3 r = nearestCell(q * 1.1);
    vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), n) + vec3(1e-4, 0.0, 0.0));
    vec3 b = cross(n, t);
    vec2 h = vec2(dot(-r, t), dot(-r, b)) / 0.42 + vec2(0.0, 0.5);
    float m = 1.0 - smoothstep(-0.02, 0.05, sdHeart(h));
    col = mix(uBase, uPat, m * uContrast);
  } else if (pat == 12) {
    // Arc-en-ciel (mutant) : bandes de couleur douces qui ondulent
    float hue = fract(uSeed * 0.01 + p.x * 0.55 + p.y * 0.25 + w * uWarp * 0.6);
    col = mix(uBase, hsv2rgb(vec3(hue, 0.5, 0.97)), 0.75 * uContrast + 0.2);
  }
  return col;
}

// Couleur finale du pelage : motif principal, motif secondaire mêlé,
// argenté, dégradé dos/ventre, panachure blanche.
vec3 coatColor(vec3 p, vec3 n, float layer, out float emissive) {
  vec3 col = patternColor(int(uPattern + 0.5), p, n, layer, emissive);

  if (uMix > 0.0) {
    // Plages irrégulières où s'exprime le second motif
    float patchM = smoothstep(0.42, 0.58, fbm(p * 1.6 + uSeed * 1.7 + 5.0) + (uMix - 0.5) * 0.5);
    if (patchM > 0.0) {
      float e2;
      vec3 col2 = patternColor(int(uPattern2 + 0.5), p, n, layer, e2);
      col = mix(col, col2, patchM * uMix);
      emissive = mix(emissive, e2, patchM * uMix);
    }
  }

  // Argenté : sous-poil blanc, pointes colorées (smoke / silver)
  if (uSilver > 0.0) {
    col = mix(col, vec3(0.93, 0.94, 0.97), pow(1.0 - layer, 1.6) * 0.75 * uSilver);
  }

  // Dégradé : dos plus foncé, ventre plus clair
  if (uShade > 0.0) {
    float dorsal = smoothstep(uAnat.z - 0.2, uAnat.z + 0.25, p.y) - smoothstep(uAnat.y - 0.1, uAnat.y + 0.2, p.y) * 0.5;
    col *= mix(1.0 + uShade * 0.35, 1.0 - uShade * 0.45, clamp(dorsal, 0.0, 1.0));
  }

  // Panachure blanche : ventre, poitrail, bouts des pattes, liste sur le museau
  if (uWhite > 0.0) {
    float nz = (fbm(p * 4.0 + uSeed) - 0.5) * 0.18;
    float onBody = smoothstep(uAnat.z - 0.3, uAnat.z - 0.22, p.y) * step(uAnat.w + 0.05, p.x);
    float belly = onBody * smoothstep(0.02, -0.02, p.y - (uAnat.z - 0.24 + uWhite * 0.3) + nz
                             - smoothstep(uAnat.x - 0.35, uAnat.x, p.x) * uWhite * 0.25);
    float paws = smoothstep(0.02, -0.02, p.y - uAnat2.z * (0.15 + uWhite * 0.6) + nz);
    float muzzle = step(0.55, uWhite) * smoothstep(0.02, -0.02, abs(p.z) - (uWhite - 0.5) * 0.25 + nz)
                   * smoothstep(uAnat.x, uAnat.x + 0.1, p.x);
    float m = max(max(belly, paws), muzzle);
    col = mix(col, vec3(0.97, 0.96, 0.94), m);
    emissive *= 1.0 - m;
  }
  return clamp(col, 0.0, 1.0);
}
`;

// --- Fourrure (instancing de couches) -------------------------------------

export const furVertex = /* glsl */ `
attribute float aLayer;   // 0 = peau, 1 = pointe des poils (par instance)
attribute float aPart;    // 0 corps, 1 tête, 2 oreille, 3 patte, 4 queue, 5 museau
attribute float aFur;     // multiplicateur de longueur de poil

uniform float uTime;
uniform float uFurLen;
uniform float uCurl;
uniform vec3 uTailPivot;
uniform vec3 uBodyCenter;
// Attitude (pilotée par le gène de caractère, voir catModel.js)
uniform float uWagSpeed;   // vitesse de la queue
uniform float uWagAmp;     // amplitude de la queue
uniform float uTailDrop;   // >0 : queue basse / rentrée
uniform float uBreath;     // amplitude de la respiration
uniform float uBreathSpeed;
uniform float uEarAngle;   // >0 : oreilles couchées sur les côtés
uniform vec3 uEarBase;     // base des oreilles (z absolu)
uniform mat4 uHeadMat;     // mouvement de la tête (inclinaison, hochement)

varying vec3 vRest;
varying vec3 vRestN;
varying vec3 vNormal;
varying vec3 vView;
varying float vLayer;
varying float vPart;

vec3 rotX(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z); }
vec3 rotY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z); }
vec3 rotZ(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x - s * v.y, s * v.x + c * v.y, v.z); }

void main() {
  vec3 p = position;
  vec3 n = normal;
  vRest = position;
  vRestN = normal;
  vLayer = aLayer;
  vPart = aPart;
  float furMul = aFur;
  // Intérieur des oreilles : face avant, presque sans poils
  if (aPart > 1.5 && aPart < 2.5) furMul *= mix(1.0, 0.25, smoothstep(0.0, 0.5, normal.x));

  // Respiration
  if (aPart < 0.5) {
    float b = 1.0 + sin(uTime * uBreathSpeed) * uBreath;
    p = uBodyCenter + (p - uBodyCenter) * vec3(1.0, b, b);
  }
  // Oreilles : se couchent vers l'extérieur et l'arrière
  if (aPart > 1.5 && aPart < 2.5) {
    float side = sign(p.z);
    vec3 piv = vec3(uEarBase.x, uEarBase.y, side * uEarBase.z);
    float a = side * uEarAngle;
    p = piv + rotZ(rotX(p - piv, a), uEarAngle * 0.35);
    n = rotZ(rotX(n, a), uEarAngle * 0.35);
  }
  // Tête, museau et oreilles suivent les mouvements de la tête
  if (aPart > 0.5 && aPart < 2.5 || aPart > 4.5) {
    p = (uHeadMat * vec4(p, 1.0)).xyz;
    n = mat3(uHeadMat) * n;
  }
  // Queue : remue depuis la base, plus ou moins haute selon l'humeur
  if (aPart > 3.5 && aPart < 4.5) {
    vec3 d = p - uTailPivot;
    float k = clamp(length(d) * 1.4, 0.0, 1.0);
    float a = sin(uTime * uWagSpeed - k * 2.0) * uWagAmp * k;
    p = uTailPivot + rotY(d, a);
    n = rotY(n, a);
    float lift = sin(uTime * 1.3) * 0.12 * k + uTailDrop * k;
    p = uTailPivot + rotZ(p - uTailPivot, lift);
    n = rotZ(n, lift);
  }

  // Extrusion de la couche de fourrure
  float len = uFurLen * furMul;
  vec3 gravity = vec3(-0.35, -0.8, 0.0) * aLayer * aLayer * len * 0.8;
  vec3 curl = uCurl * vec3(sin(position.y * 60.0), cos(position.z * 60.0), sin(position.x * 60.0)) * aLayer * len * 0.6;
  p += n * aLayer * len + gravity + curl;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vView = -mv.xyz;
  vNormal = normalize(normalMatrix * n);
  gl_Position = projectionMatrix * mv;
}
`;

export const furFragment = /* glsl */ `
uniform float uFurLen;
uniform float uDensity;
uniform float uSheen;
uniform float uIrid;
uniform float uCurl;
uniform float uHighlight;
uniform vec3 uMouth;
uniform float uMouthShape;
uniform float uBlush;

varying vec3 vRest;
varying vec3 vRestN;
varying vec3 vNormal;
varying vec3 vView;
varying float vLayer;
varying float vPart;

${NOISE}
${COAT}

// Brin le plus proche : racines réparties aléatoirement (une par cellule),
// recherche sur 2x2x2 cellules, distance mesurée dans le plan tangent pour
// des brins bien ronds. Renvoie (distance, hauteur aléatoire du brin).
vec2 strand(vec3 p, vec3 nrm) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 o = step(0.5, f) - 1.0;
  float best = 9.0, id = 0.0;
  for (int z = 0; z < 2; z++)
  for (int y = 0; y < 2; y++)
  for (int x = 0; x < 2; x++) {
    vec3 g = o + vec3(float(x), float(y), float(z));
    vec3 h = hash33(i + g);
    vec3 r = g + 0.15 + h * 0.7 - f;
    r -= nrm * dot(r, nrm);
    float d = dot(r, r);
    if (d < best) { best = d; id = h.y; }
  }
  return vec2(sqrt(best), id);
}

void main() {
  float alpha = 1.0;
  vec3 nRest = normalize(vRestN);
  if (vLayer > 0.0) {
    vec2 st = strand(vRest * uDensity, nRest);
    float height = 0.45 + 0.55 * st.y;            // brins de longueurs variées
    if (vLayer > height) discard;
    float k = vLayer / height;
    float radius = 0.5 * pow(1.0 - k, 0.65) + 0.04; // brin effilé
    float aa = fwidth(st.x) * 1.2 + 0.001;
    alpha = 1.0 - smoothstep(radius - aa, radius + aa, st.x);
    if (alpha < 0.02) discard;
  }

  float emissive;
  vec3 col = coatColor(vRest, nRest, vLayer, emissive);

  // Joues roses
  if (uBlush > 0.0) {
    vec3 cheek = vec3(uMouth.x - uAnat2.x * 0.3, uMouth.y + uAnat2.x * 0.1, uAnat2.x * 0.55);
    vec3 d = vRest - vec3(cheek.xy, sign(vRest.z) * cheek.z);
    float b = 1.0 - smoothstep(uAnat2.x * 0.1, uAnat2.x * 0.26, length(d * vec3(1.6, 1.4, 1.0)));
    col = mix(col, vec3(1.0, 0.55, 0.62), b * uBlush * 0.5);
  }
  // Bouche : « ω » (content), arc inversé (grognon) ou petit « o » (peureux)
  {
    vec3 d = vRest - uMouth;
    float r = uAnat2.x * 0.075;
    float w = uAnat2.x * 0.016;
    float front = step(-uAnat2.x * 0.2, d.x);
    float line = 0.0;
    if (uMouthShape < 0.5) {
      for (int i = 0; i < 2; i++) {
        float s = i == 0 ? -1.0 : 1.0;
        float dist = length(vec2(d.y, d.z - s * r));
        line = max(line, (1.0 - smoothstep(w * 0.5, w, abs(dist - r))) * step(d.y, 0.0));
      }
    } else if (uMouthShape < 1.5) {
      float dist = length(vec2(d.y + r * 2.2, d.z));
      line = (1.0 - smoothstep(w * 0.5, w, abs(dist - r * 1.6))) * step(-r * 1.2, d.y);
    } else {
      float dist = length(vec2((d.y + r * 0.9) * 0.8, d.z));
      line = 1.0 - smoothstep(w * 0.5, w, abs(dist - r * 0.7));
    }
    line = max(line, (1.0 - smoothstep(w * 0.5, w, abs(d.z))) * step(0.0, d.y) * step(d.y, r * 1.1));
    col = mix(col, vec3(0.2, 0.1, 0.12), line * front * (1.0 - smoothstep(0.35, 0.8, vLayer)));
  }
  // Intérieur rose des oreilles
  if (vPart > 1.5 && vPart < 2.5) {
    float inner = smoothstep(0.05, 0.45, nRest.x);
    col = mix(col, vec3(1.0, 0.72, 0.76), inner * 0.8);
  }

  // Pointes de poils légèrement éclaircies, racines plus sombres
  col *= mix(0.92, 1.06, vLayer);

  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 v = normalize(vView);
  vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  vec3 L = normalize(vec3(0.5, 0.8, 0.55));

  // Éclairage doux « peluche » : diffus enveloppant, ombres colorées
  float wrap = clamp((dot(n, L) + 0.6) / 1.6, 0.0, 1.0);
  wrap = smoothstep(0.0, 1.0, wrap);
  vec3 shadowTint = mix(vec3(0.62, 0.58, 0.78), col * 1.3 + 0.1, 0.45);
  vec3 lit = mix(col * shadowTint * 0.85, col * 1.12, wrap);

  // Lumière du ciel par-dessus, rebond chaud par-dessous
  float sky = dot(n, upV) * 0.5 + 0.5;
  lit *= mix(vec3(0.82, 0.78, 0.8), vec3(1.04, 1.03, 1.06), sky);

  // Occlusion à la racine des poils
  lit *= mix(0.5, 1.0, pow(vLayer, 0.55));

  // Liseré lumineux sur la silhouette (duvet)
  float fres = 1.0 - max(dot(n, v), 0.0);
  float rim = pow(fres, 2.6) * (0.3 + 0.7 * vLayer);
  lit += mix(col, vec3(1.0, 0.96, 0.92), 0.55) * rim * 0.5;

  // Brillance sur les pointes (robe satinée)
  vec3 h = normalize(L + v);
  lit += vec3(1.0, 0.97, 0.92) * pow(max(dot(n, h), 0.0), mix(14.0, 50.0, uSheen)) * uSheen * 0.35 * vLayer;

  // Reflet irisé (allèle mutant)
  if (uIrid > 0.0) {
    vec3 film = 0.5 + 0.5 * cos(6.2831 * (fres * 1.6 + vRest.x * 0.8 + vec3(0.0, 0.33, 0.67)));
    lit = mix(lit, lit * 0.5 + film * 0.6, uIrid * (0.25 + fres * 0.5) * vLayer);
  }

  lit += col * emissive * 0.9;
  lit += vec3(1.0, 0.85, 0.3) * uHighlight * rim * 0.8;

  gl_FragColor = vec4(lit, alpha);
}
`;

// --- Yeux -----------------------------------------------------------------

export const eyeVertex = /* glsl */ `
varying vec3 vObj;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vObj = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = -mv.xyz;
  vNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}
`;

export const eyeFragment = /* glsl */ `
uniform vec3 uIris;
uniform vec3 uLidColor;
uniform float uGlow;
uniform float uTime;
uniform float uBlink;   // clignement (0 ouvert, 1 fermé)
uniform float uLid;     // paupière au repos (endormi, grognon…)
uniform float uTilt;    // paupière inclinée (air grognon)
uniform float uSide;    // -1 / 1 : œil gauche ou droit
uniform float uPupil;   // largeur de la pupille
varying vec3 vObj;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vec3 p = vObj;
  vec3 n = normalize(vNormal);
  vec3 v = normalize(vView);
  vec3 L = normalize(vec3(0.45, 0.85, 0.55));
  float diff = max(dot(n, L) * 0.5 + 0.5, 0.0);

  // Paupière supérieure : bord courbe qui descend avec le clignement
  float closed = max(uBlink, uLid);
  float top = mix(1.05, -0.12, closed) + closed * 0.35 * p.x * p.x - uTilt * p.x * uSide;
  if (p.y > top) {
    vec3 lid = uLidColor * (0.45 + diff * 0.7);
    // trait de cils au bord de la paupière
    lid = mix(lid, vec3(0.1, 0.06, 0.08), 1.0 - smoothstep(0.05, 0.13, p.y - top));
    gl_FragColor = vec4(lid, 1.0);
    return;
  }

  // Iris : grand, dégradé (plus clair en bas), contour sombre
  float d = length(p.xy);
  vec3 col = mix(uIris * 0.5, uIris * 1.35 + 0.08, smoothstep(0.5, -0.8, p.y));
  float ang = atan(p.y, p.x);
  col *= 0.9 + 0.12 * sin(ang * 18.0) * smoothstep(0.2, 0.7, d);
  col = mix(col, uIris * 0.25, smoothstep(0.72, 0.86, d));
  // contour sombre autour de l'œil, comme chez les vrais chats
  col = mix(col, vec3(0.08, 0.05, 0.07), smoothstep(0.86, 0.92, d));

  // Pupille ovale (dilatée = peur / jeu, fente = mauvaise humeur)
  float pw = uPupil * (1.0 + 0.06 * sin(uTime * 0.9));
  float pupil = 1.0 - smoothstep(0.95, 1.05, length(vec2(p.x / pw, (p.y + 0.02) / 0.68)));
  col = mix(col, vec3(0.03, 0.02, 0.05), pupil);

  // Reflets « kawaii » : un grand et un petit point de lumière
  float h1 = 1.0 - smoothstep(0.16, 0.2, length(p.xy - vec2(-0.3, 0.34)));
  float h2 = 1.0 - smoothstep(0.07, 0.1, length(p.xy - vec2(0.26, -0.3)));
  col = mix(col, vec3(1.0), max(h1, h2 * 0.85));

  float spec = pow(max(dot(reflect(-L, n), v), 0.0), 60.0);
  col += vec3(spec) * 0.5;
  col += uIris * uGlow * (0.6 + 0.3 * sin(uTime * 3.0)) * (1.0 - pupil);
  gl_FragColor = vec4(col, 1.0);
}
`;

// --- Truffe / matériaux simples -------------------------------------------

export const simpleVertex = /* glsl */ `
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = -mv.xyz;
  vNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}
`;

export const simpleFragment = /* glsl */ `
uniform vec3 uColor;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(vView);
  vec3 L = normalize(vec3(0.45, 0.85, 0.55));
  float d = max(dot(n, L) * 0.6 + 0.4, 0.0);
  float spec = pow(max(dot(n, normalize(L + v)), 0.0), 40.0) * 0.5;
  gl_FragColor = vec4(uColor * (0.3 + d * 0.8) + spec, 1.0);
}
`;

// --- Ombre au sol ---------------------------------------------------------

export const shadowVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
export const shadowFragment = /* glsl */ `
uniform float uOpacity;
varying vec2 vUv;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.2, 1.0, d)) * uOpacity;
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}
`;

// --- Œuf ------------------------------------------------------------------

export const eggVertex = /* glsl */ `
varying vec3 vObj;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vObj = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = -mv.xyz;
  vNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}
`;

export const eggFragment = /* glsl */ `
uniform vec3 uBase;
uniform vec3 uPat;
uniform float uPattern;
uniform float uSeed;
uniform float uCrack;
uniform float uHighlight;
uniform float uTime;
varying vec3 vObj;
varying vec3 vNormal;
varying vec3 vView;
${NOISE}
void main() {
  vec3 p = vObj * 4.0 + uSeed;
  // Coquille pastel : indice de la couleur de la robe à venir
  vec3 shell = mix(vec3(0.97, 0.95, 0.9), uBase, 0.45);
  int pat = int(uPattern + 0.5);
  float m = 0.0;
  if (pat == 1) m = smoothstep(0.3, 0.6, sin((vObj.y * 9.0 + fbm(p) * 3.0) * 3.14159));
  else if (pat == 8) m = smoothstep(0.3, 0.6, sin((length(vObj.xy - vec2(0.0, 0.5)) * 14.0 + fbm(p) * 2.0) * 3.14159));
  else if (pat == 2 || pat == 3 || pat == 11) m = 1.0 - smoothstep(0.18, 0.26, voronoi(p * 1.2).x);
  else if (pat == 4) m = 1.0 - smoothstep(0.1, 0.3, abs(sin(fbm(p * 0.8) * 10.0)));
  else if (pat == 5) m = smoothstep(0.5, 0.56, fbm(p * 0.6));
  else if (pat == 9) m = smoothstep(0.45, 0.55, fbm(p * 1.4));
  else if (pat == 10) m = step(0.75, hash13(floor(vObj * 60.0))) * 0.8;
  else if (pat == 6) m = smoothstep(0.35, 0.6, vObj.y) * 0.8;
  else if (pat == 7) m = 1.0 - smoothstep(0.03, 0.08, voronoi(p * 3.0).x);
  vec3 col = mix(shell, mix(shell, uPat, 0.7), m * 0.75);
  if (pat == 12) {
    // arc-en-ciel : bandes pastel
    vec3 k = clamp(abs(mod(fract(vObj.y * 1.5) * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
    col = mix(shell, mix(vec3(1.0), k, 0.4), 0.85);
  }
  if (pat == 7) col = mix(vec3(0.08, 0.07, 0.2), vec3(1.0), m);

  // Fissures pendant l'éclosion
  if (uCrack > 0.0) {
    vec2 v = voronoi(vObj * 6.0 + uSeed);
    float edge = v.y - v.x;
    float reach = smoothstep(1.0 - uCrack * 1.6, 1.0 - uCrack * 1.6 + 0.3, vObj.y + 0.3);
    float crack = (1.0 - smoothstep(0.0, 0.05, edge)) * reach;
    col = mix(col, vec3(0.15, 0.1, 0.05), crack);
  }

  vec3 n = normalize(vNormal);
  vec3 v = normalize(vView);
  vec3 L = normalize(vec3(0.45, 0.85, 0.55));
  float d = max(dot(n, L) * 0.6 + 0.4, 0.0);
  float spec = pow(max(dot(n, normalize(L + v)), 0.0), 30.0) * 0.35;
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  vec3 lit = col * (0.3 + d * 0.8) + spec + rim * 0.15;
  lit += vec3(1.0, 0.85, 0.3) * uHighlight * rim * 0.8;
  gl_FragColor = vec4(lit, 1.0);
}
`;
