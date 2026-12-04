// ---------------------------------------------------------------------------
// Rendu multi-vues : un seul canvas WebGL plein écran (au-dessus de la page,
// sans interaction) dessine chaque carte dans le rectangle de son élément DOM
// via viewport + scissor. Évite de créer un contexte WebGL par carte.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { createCat, createEgg } from './catModel.js';

export class ViewManager {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.views = new Set();
    this.t0 = performance.now();
    this.modalMode = false;
    this.clipEl = null;
    const loop = () => { this.render(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  /**
   * Associe une scène 3D à un élément DOM.
   * @param {HTMLElement} el
   * @param {{phenotype, seed, egg:boolean, modal?:boolean, fixed?:boolean}} opts
   */
  add(el, opts) {
    const view = new CatView(el, opts);
    this.views.add(view);
    return view;
  }

  remove(view) {
    if (!view) return;
    view.dispose();
    this.views.delete(view);
  }

  render() {
    const r = this.renderer;
    const canvas = r.domElement;
    const w = window.innerWidth, h = window.innerHeight;
    if (canvas.width !== Math.floor(w * r.getPixelRatio()) || canvas.height !== Math.floor(h * r.getPixelRatio())) {
      r.setSize(w, h, false);
    }
    const t = (performance.now() - this.t0) / 1000;
    r.setScissorTest(false);
    r.clear();
    r.setScissorTest(true);

    const clip = this.clipEl ? this.clipEl.getBoundingClientRect() : { left: 0, top: 0, right: w, bottom: h };

    for (const v of this.views) {
      if (!v.el.isConnected) continue;
      if (this.modalMode !== !!v.modal) continue;
      const rect = v.el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;
      const c = v.fixed || v.modal ? { left: 0, top: 0, right: w, bottom: h } : clip;
      const left = Math.max(rect.left, c.left), right = Math.min(rect.right, c.right);
      const top = Math.max(rect.top, c.top), bottom = Math.min(rect.bottom, c.bottom);
      if (right <= left || bottom <= top) continue;

      v.update(t, rect.width / rect.height);
      r.setViewport(rect.left, h - rect.bottom, rect.width, rect.height);
      r.setScissor(left, h - bottom, right - left, bottom - top);
      r.render(v.scene, v.camera);
    }
  }
}

/**
 * Passe finale : remet l'alpha du canvas à 1 partout où quelque chose d'opaque
 * a été dessiné (test de profondeur GREATER sur un quad au fond de la scène).
 * Nécessaire car la fourrure utilise alphaToCoverage : sans cela, l'alpha
 * partiel des brins rendrait le chat translucide sur le fond de la page.
 * Les échantillons MSAA en bord de silhouette restent partiels -> bords lisses.
 */
function makeAlphaFix() {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.9999, 1.0); }',
      fragmentShader: 'void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }',
      depthWrite: false,
      depthFunc: THREE.GreaterDepth,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.ZeroFactor,
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = 1e6;
  return m;
}
const alphaFix = makeAlphaFix();

const easeOutBack = (x) => 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2);

class CatView {
  constructor(el, { phenotype, seed, egg, modal = false, fixed = false, zoom = 1 }) {
    this.el = el;
    this.modal = modal;
    this.fixed = fixed;
    this.zoom = zoom;
    this.targetZoom = 1;
    this.userZoom = 1;
    this.pitch = 0.28;
    this.focusHead = false;
    this.focus = 0;
    this.phenotype = phenotype;
    this.seed = seed;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    // Vue de trois-quarts face (le chat regarde vers +x) ; il se balance
    // doucement autour de cet angle pour qu'on voie toujours son visage.
    this.baseYaw = -Math.PI / 2 + 0.55 + ((seed % 7) - 3) * 0.04;
    this.yaw = this.baseYaw;
    this.swayPhase = (seed % 13) * 0.7;
    this.autoRotate = true;
    this.highlight = 0;
    this.targetHighlight = 0;
    this.hatch = null; // { start, onDone }
    this.catPop = 1;
    this.alphaFix = alphaFix.clone();
    this.scene.add(this.alphaFix);

    if (egg) {
      this.egg = createEgg(phenotype, seed);
      this.scene.add(this.egg.group);
    } else {
      this.makeCat();
    }
    this.bindDrag();
  }

  makeCat() {
    this.cat = createCat(this.phenotype, this.seed);
    this.scene.add(this.cat.group);
  }

  /** Lance l'animation d'éclosion. */
  startHatch(onDone) {
    if (!this.egg || this.hatch) return;
    this.hatch = { start: performance.now(), onDone };
  }

  setSelected(v) { this.targetHighlight = v ? 1 : 0; }

  /** Zoom (1 = cadrage par défaut). Uniquement dans la vue détaillée. */
  setZoom(z) { this.targetZoom = THREE.MathUtils.clamp(z, 0.8, 5); }
  zoomBy(f) { this.setZoom(this.targetZoom * f); }
  resetView() { this.setZoom(1); this.pitch = 0.28; this.focusHead = false; this.autoRotate = true; this.baseYaw = -Math.PI / 2 + 0.55; }

  bindDrag() {
    // Pointeurs actifs (2 doigts = pincement pour zoomer)
    const pts = new Map();
    let startX = 0, startY = 0, startYaw = 0, startPitch = 0, pinch0 = 0, zoom0 = 1;
    const interactive = this.modal;
    this.onDown = (e) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) {
        startX = e.clientX; startY = e.clientY; startYaw = this.yaw; startPitch = this.pitch; this.moved = false;
      } else if (pts.size === 2 && interactive) {
        const [a, b] = [...pts.values()];
        pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = this.targetZoom;
      }
    };
    this.onMove = (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2 && interactive) {
        const [a, b] = [...pts.values()];
        this.setZoom(zoom0 * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(pinch0, 1));
        this.moved = true; this.autoRotate = false;
        return;
      }
      const dx = e.clientX - startX, dy = e.clientY - startY;
      if (Math.abs(dx) > 6 || (interactive && Math.abs(dy) > 6)) { this.moved = true; this.autoRotate = false; }
      if (this.moved) {
        this.yaw = startYaw + dx * 0.012;
        if (interactive) this.pitch = THREE.MathUtils.clamp(startPitch + dy * 0.004, -0.1, 1.2);
      }
    };
    this.onUp = (e) => {
      pts.delete(e.pointerId);
      if (pts.size === 1) { const [p] = [...pts.values()]; startX = p.x; startY = p.y; startYaw = this.yaw; startPitch = this.pitch; }
      if (pts.size === 0 && this.moved) {
        clearTimeout(this.rotTimer);
        this.baseYaw = this.yaw; // le balancement reprend autour de l'angle choisi
        this.rotTimer = setTimeout(() => { this.autoRotate = true; }, interactive ? 6000 : 2500);
      }
    };
    this.onWheel = (e) => {
      e.preventDefault();
      this.zoomBy(Math.exp(-e.deltaY * 0.0015));
    };
    this.el.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    if (interactive) this.el.addEventListener('wheel', this.onWheel, { passive: false });
  }

  update(t, aspect) {
    const dt = 1 / 60;
    if (this.autoRotate) {
      const target = this.baseYaw + Math.sin(t * 0.35 + this.swayPhase) * 0.5;
      this.yaw += (target - this.yaw) * 0.04;
    }
    this.highlight += (this.targetHighlight - this.highlight) * 0.15;

    let obj = this.cat || this.egg;
    let height = 1.2;
    if (this.cat) {
      height = Math.max(1.1, this.cat.height);
      this.cat.update(t);
      this.cat.setHighlight(this.highlight);
      if (this.catPop < 1) {
        this.catPop = Math.min(1, this.catPop + dt * 1.6);
        this.cat.group.scale.setScalar(Math.max(0.01, easeOutBack(this.catPop)));
      }
    }
    if (this.egg) {
      let p = 0;
      if (this.hatch) {
        p = Math.min(1, (performance.now() - this.hatch.start) / 1400);
        if (p >= 1) {
          // L'œuf se brise : on le remplace par le chat
          this.scene.remove(this.egg.group);
          this.egg.dispose();
          this.egg = null;
          this.catPop = 0;
          this.makeCat();
          this.cat.group.scale.setScalar(0.01);
          const cb = this.hatch.onDone;
          this.hatch = null;
          cb && cb();
          return this.update(t, aspect);
        }
      }
      this.egg.update(t, p);
      this.egg.setHighlight(this.highlight);
      obj = this.egg;
    }
    obj.group.rotation.y = this.yaw;

    // Cadrage : la caméra recule pour que le chat tienne dans la vue
    const cam = this.camera;
    cam.aspect = aspect;
    const fitH = this.cat ? height * 1.05 + 0.2 : 1.35;
    const fitW = this.cat ? 2.0 : 1.2;
    const vFov = THREE.MathUtils.degToRad(cam.fov);
    const distH = fitH / 2 / Math.tan(vFov / 2);
    const distW = fitW / 2 / (Math.tan(vFov / 2) * aspect);
    this.userZoom += (this.targetZoom - this.userZoom) * 0.2;
    this.focus += ((this.focusHead && this.cat ? 1 : 0) - this.focus) * 0.12;
    const dist = Math.max(distH, distW) * 1.12 / (this.zoom * this.userZoom);
    // Point visé : centre du chat, ou sa tête (qui tourne avec lui) en mode "visage"
    const target = new THREE.Vector3(0, this.cat ? height * 0.48 : 0.5, 0);
    if (this.cat && this.focus > 0.001) {
      const head = this.cat.headPos.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
      target.lerp(head, this.focus);
    }
    const p = this.pitch;
    cam.position.set(target.x, target.y + Math.sin(p) * dist, target.z + Math.cos(p) * dist);
    cam.lookAt(target);
    cam.updateProjectionMatrix();
  }

  dispose() {
    this.el.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
    this.el.removeEventListener('wheel', this.onWheel);
    clearTimeout(this.rotTimer);
    this.cat && this.cat.dispose();
    this.egg && this.egg.dispose();
  }
}
