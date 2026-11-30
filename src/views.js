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

const easeOutBack = (x) => 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2);

class CatView {
  constructor(el, { phenotype, seed, egg, modal = false, fixed = false, zoom = 1 }) {
    this.el = el;
    this.modal = modal;
    this.fixed = fixed;
    this.zoom = zoom;
    this.phenotype = phenotype;
    this.seed = seed;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    this.yaw = -0.6 + (seed % 7) * 0.05;
    this.autoRotate = true;
    this.highlight = 0;
    this.targetHighlight = 0;
    this.hatch = null; // { start, onDone }
    this.catPop = 1;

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

  bindDrag() {
    let startX = 0, startYaw = 0, dragging = false;
    this.onDown = (e) => {
      dragging = true; startX = e.clientX; startYaw = this.yaw; this.moved = false;
    };
    this.onMove = (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 6) { this.moved = true; this.autoRotate = false; }
      if (this.moved) this.yaw = startYaw + dx * 0.012;
    };
    this.onUp = () => {
      dragging = false;
      if (this.moved) setTimeout(() => { this.autoRotate = true; }, 2500);
    };
    this.el.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
  }

  update(t, aspect) {
    const dt = 1 / 60;
    if (this.autoRotate) this.yaw += dt * 0.25;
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
    const dist = Math.max(distH, distW) * 1.12 / this.zoom;
    const targetY = this.cat ? height * 0.48 : 0.5;
    cam.position.set(0, targetY + dist * 0.28, dist);
    cam.lookAt(0, targetY, 0);
    cam.updateProjectionMatrix();
  }

  dispose() {
    this.el.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    this.cat && this.cat.dispose();
    this.egg && this.egg.dispose();
  }
}
