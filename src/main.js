import './style.css';
import {
  LOCI, randomGenome, cross, express, describe, similarity, randomName,
  traitsOf, ALL_TRAITS, traitLabel, expressValue, hslToRgb, repairGenome, temperText,
} from './genetics.js';
import { ViewManager } from './views.js';
import { setFurQuality } from './catModel.js';

const STORE_KEY = 'catlab-save-v1';
const LITTER_SIZE = 6;
const GOAL_PERCENT = 88;
// Le score affiché et le score validé sont le même nombre entier :
// un chat affiché à 88 % réussit toujours le défi.
const pct = (s) => Math.round(s * 100);
const reachesGoal = (s) => pct(s) >= GOAL_PERCENT;

// ---------------------------------------------------------------------------
// État du jeu
// ---------------------------------------------------------------------------
let state = null;
const phCache = new Map();
const ph = (ind) => {
  if (!phCache.has(ind.id)) phCache.set(ind.id, express(ind.genome));
  return phCache.get(ind.id);
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function uid() { return Math.floor(Math.random() * 1e9); }

function makeIndividual(genome, extra = {}) {
  return { id: uid(), name: randomName(), genome, gen: state?.gen ?? 0, hatched: true, mutations: [], parents: null, ...extra };
}

function newGoal() {
  const g = randomGenome();
  // Les défis peuvent viser des couleurs fantaisistes, atteignables par mutation.
  const fantasy = Math.random() < 0.5 + Math.min(0.4, (state?.goalsDone ?? 0) * 0.1);
  if (fantasy) { const h = Math.random(); g.hue = [h, (h + 0.02) % 1]; }
  return { id: uid(), name: 'Cible', genome: g };
}

function newGame() {
  state = { gen: 0, mutationRate: 0.06, population: [], favorites: [], selected: [], discovered: [], goalsDone: 0, goal: null, quality: defaultQuality() };
  state.goal = newGoal();
  state.population = Array.from({ length: LITTER_SIZE }, () => makeIndividual(randomGenome()));
  state.population.forEach(discover);
  return state;
}

function defaultQuality() {
  return window.matchMedia('(pointer: coarse)').matches ? 'low' : 'high';
}

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* stockage indisponible */ }
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (s && s.population && s.goal) {
      // Les sauvegardes d'avant l'ajout d'un gène reçoivent des allèles aléatoires
      for (const i of [...s.population, ...(s.favorites || []), s.goal]) repairGenome(i.genome);
      return s;
    }
  } catch { /* sauvegarde absente ou corrompue */ }
  return null;
}

function findInd(id) {
  return state.population.find((i) => i.id === id) || state.favorites.find((i) => i.id === id);
}

function discover(ind) {
  if (!ind.hatched) return [];
  const fresh = traitsOf(ph(ind)).filter((t) => !state.discovered.includes(t));
  state.discovered.push(...fresh);
  return fresh;
}

state = load() || newGame();

// ---------------------------------------------------------------------------
// DOM
// ---------------------------------------------------------------------------
const $ = (s) => document.querySelector(s);
const grid = $('#grid');
const vm = new ViewManager($('#gl'));
vm.clipEl = $('#main');
setFurQuality(state.quality === 'low' ? 9 : 16);

let tab = 'litter';
const cardViews = new Map(); // id -> view
let goalView = null;

function renderAll() {
  renderHeader();
  renderGrid();
  renderBreedBar();
  save();
}

function renderHeader() {
  $('#gen').textContent = state.gen;
  $('#fav-count').textContent = state.favorites.length || '';
  $('#disc-count').textContent = `${state.discovered.length}/${ALL_TRAITS.length}`;
  $('#goals-done').textContent = state.goalsDone;
  const best = bestScore();
  $('#goal-score').textContent = `${pct(best)}%`;
  if (!goalView || goalView.goalId !== state.goal.id) {
    vm.remove(goalView);
    goalView = vm.add($('#goal-view'), { phenotype: express(state.goal.genome), seed: state.goal.id, egg: false, fixed: true, zoom: 1.05 });
    goalView.goalId = state.goal.id;
  }
}

function bestScore() {
  const target = express(state.goal.genome);
  let best = 0;
  for (const i of [...state.population, ...state.favorites]) {
    if (i.hatched) best = Math.max(best, similarity(ph(i), target));
  }
  return best;
}

function clearCards() {
  for (const v of cardViews.values()) vm.remove(v);
  cardViews.clear();
  grid.innerHTML = '';
}

function renderGrid() {
  clearCards();
  $('#litter-tools').hidden = tab !== 'litter';
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));

  if (tab === 'discover') return renderDiscoveries();

  const list = tab === 'litter' ? state.population : state.favorites;
  grid.className = 'grid';
  if (!list.length) {
    grid.innerHTML = `<p class="empty">${tab === 'cattery'
      ? 'Votre chatterie est vide.<br>Touchez ♡ sur un chat pour le garder d\'une génération à l\'autre.'
      : 'Aucun chat.'}</p>`;
    return;
  }
  const target = express(state.goal.genome);
  const hasEggs = state.population.some((i) => !i.hatched);
  $('#btn-hatch-all').disabled = !hasEggs;

  for (const ind of list) {
    const card = document.createElement('div');
    card.className = 'card' + (ind.hatched ? '' : ' egg');
    card.dataset.id = ind.id;
    const p = ph(ind);
    const isFav = state.favorites.some((f) => f.id === ind.id);
    const score = ind.hatched ? pct(similarity(p, target)) : null;
    card.innerHTML = `
      <div class="view"></div>
      <div class="badge"></div>
      ${ind.mutations?.length && ind.hatched ? '<div class="mut" title="Mutation">✨</div>' : ''}
      ${score !== null ? `<div class="match" style="--m:${score}%">${score}%</div>` : ''}
      <div class="meta">
        <b>${ind.hatched ? esc(ind.name) : 'Œuf'}</b>
        ${ind.hatched ? `<span class="temper">${temperText(p)}</span>` : ''}
        <small>${ind.hatched ? describe(p) : 'Gén. ' + ind.gen + ' · ' + 'à éclore'}</small>
      </div>
      <div class="actions">
        ${ind.hatched ? `<button class="fav ${isFav ? 'on' : ''}" aria-label="Garder dans la chatterie">${isFav ? '♥' : '♡'}</button>` : '<button class="hatch">Éclore</button>'}
        <button class="solo" aria-label="Vue seule">⛶</button>
        <button class="info" aria-label="Détails">i</button>
      </div>`;
    grid.appendChild(card);
    const view = vm.add(card.querySelector('.view'), { phenotype: p, seed: ind.id, egg: !ind.hatched });
    cardViews.set(ind.id, view);

    card.querySelector('.view').addEventListener('click', () => { if (!view.moved) toggleSelect(ind.id); });
    card.querySelector('.meta').addEventListener('click', () => toggleSelect(ind.id));
    card.querySelector('.info').addEventListener('click', () => openDetail(ind.id));
    card.querySelector('.solo').addEventListener('click', () => openStage(ind.id));
    card.querySelector('.fav')?.addEventListener('click', () => toggleFav(ind.id));
    card.querySelector('.hatch')?.addEventListener('click', () => hatch(ind.id));
  }
  updateSelectionMarks();
}

function renderDiscoveries() {
  grid.className = 'discover';
  const items = ALL_TRAITS.map((t) => {
    const ok = state.discovered.includes(t);
    return `<li class="${ok ? 'ok' : ''}">${ok ? '✔' : '?'} <span>${ok ? traitLabel(t) : '???'}</span></li>`;
  }).join('');
  grid.innerHTML = `
    <section class="panel">
      <h2>Carnet de découvertes</h2>
      <p>Certains traits sont <b>récessifs</b> : ils ne s'expriment que si le chat porte deux copies de l'allèle.
      D'autres n'existent pas au départ et n'apparaissent que par <b>mutation</b>.</p>
      <ul class="traits">${items}</ul>
      <h2>Statistiques</h2>
      <p>Génération actuelle : <b>${state.gen}</b><br>Défis réussis : <b>${state.goalsDone}</b><br>
      Chats dans la chatterie : <b>${state.favorites.length}</b></p>
    </section>`;
}

function updateSelectionMarks() {
  document.querySelectorAll('.card').forEach((card) => {
    const id = Number(card.dataset.id);
    const idx = state.selected.indexOf(id);
    card.classList.toggle('sel', idx >= 0);
    card.querySelector('.badge').textContent = idx === 0 ? 'A' : idx === 1 ? 'B' : '';
    cardViews.get(id)?.setSelected(idx >= 0);
  });
}

function renderBreedBar() {
  const [a, b] = state.selected.map(findInd);
  const slot = (el, ind, label) => {
    el.innerHTML = ind ? `<b>${ind.hatched ? esc(ind.name) : 'Œuf'}</b><small>${ind.hatched ? ph(ind).patternLabel : 'mystère'}</small>` : `<small>${label}</small>`;
    el.classList.toggle('filled', !!ind);
  };
  slot($('#slot-a'), a, 'Parent A');
  slot($('#slot-b'), b, 'Parent B');
  $('#btn-breed').disabled = !(a && b);
  $('#mut-rate').value = state.mutationRate;
  $('#mut-label').textContent = `${Math.round(state.mutationRate * 100)}%`;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------
function toggleSelect(id) {
  const i = state.selected.indexOf(id);
  if (i >= 0) state.selected.splice(i, 1);
  else {
    state.selected.push(id);
    if (state.selected.length > 2) state.selected.shift();
  }
  updateSelectionMarks();
  renderBreedBar();
  save();
}

function toggleFav(id) {
  const i = state.favorites.findIndex((f) => f.id === id);
  if (i >= 0) {
    state.favorites.splice(i, 1);
    if (!state.population.some((p) => p.id === id)) state.selected = state.selected.filter((s) => s !== id);
  } else {
    const ind = findInd(id);
    if (ind) state.favorites.push(ind);
    toast(`${ind.name} rejoint la chatterie ♥`);
  }
  renderAll();
}

function breed() {
  const [a, b] = state.selected.map(findInd);
  if (!a || !b) return;
  state.gen += 1;
  const litter = [];
  for (let k = 0; k < LITTER_SIZE; k++) {
    const { genome, mutations } = cross(a.genome, b.genome, state.mutationRate);
    litter.push(makeIndividual(genome, { hatched: false, mutations, parents: [a.hatched ? a.name : 'Œuf', b.hatched ? b.name : 'Œuf'], gen: state.gen }));
  }
  // Les parents non gardés en chatterie disparaissent avec l'ancienne génération.
  const keep = new Set(state.favorites.map((f) => f.id));
  for (const p of state.population) if (!keep.has(p.id)) phCache.delete(p.id);
  state.population = litter;
  state.selected = [];
  tab = 'litter';
  renderAll();
  $('#main').scrollTo({ top: 0, behavior: 'smooth' });
  toast(`Génération ${state.gen} : ${LITTER_SIZE} œufs pondus 🥚`);
}

function hatch(id, quiet = false) {
  const ind = findInd(id);
  const view = cardViews.get(id);
  if (!ind || ind.hatched || !view) return;
  view.startHatch(() => {
    ind.hatched = true;
    const fresh = discover(ind);
    const card = grid.querySelector(`.card[data-id="${id}"]`);
    if (card) {
      // Met à jour la carte sans recréer la vue 3D (l'animation continue)
      card.classList.remove('egg');
      const p = ph(ind);
      card.querySelector('.meta').innerHTML = `<b>${esc(ind.name)}</b><span class="temper">${temperText(p)}</span><small>${describe(p)}</small>`;
      const score = pct(similarity(p, express(state.goal.genome)));
      card.insertAdjacentHTML('beforeend', `<div class="match" style="--m:${score}%">${score}%</div>`);
      if (ind.mutations?.length) card.insertAdjacentHTML('beforeend', '<div class="mut">✨</div>');
      const hb = card.querySelector('.hatch');
      const fav = document.createElement('button');
      fav.className = 'fav'; fav.textContent = '♡';
      fav.addEventListener('click', () => toggleFav(id));
      hb.replaceWith(fav);
    }
    if (fresh.length) toast(`Nouveau trait découvert : ${fresh.map(traitLabel).join(', ')} !`);
    else if (!quiet && ind.mutations?.length) toast(`✨ ${ind.name} porte une mutation !`);
    renderHeader();
    renderBreedBar();
    checkGoal(ind);
    save();
    $('#btn-hatch-all').disabled = !state.population.some((i) => !i.hatched);
  });
}

function hatchAll() {
  state.population.filter((i) => !i.hatched).forEach((i, k) => setTimeout(() => hatch(i.id, true), k * 220));
}

function checkGoal(ind) {
  if (!ind.hatched) return false;
  const s = similarity(ph(ind), express(state.goal.genome));
  if (!reachesGoal(s)) return false;
  state.goalsDone += 1;
  toast(`🏆 Défi réussi par ${ind.name} (${pct(s)}%) ! Nouveau défi…`, 4500);
  state.goal = newGoal();
  setTimeout(renderAll, 50);
  return true;
}

/** Vérifie tous les chats éclos (portée + chatterie), p. ex. au chargement. */
function checkGoalAll() {
  for (const i of [...state.population, ...state.favorites]) if (checkGoal(i)) return true;
  return false;
}

// ---------------------------------------------------------------------------
// Fiche détaillée (génome)
// ---------------------------------------------------------------------------
let modalView = null;

function swatch(rgb) {
  return `<span class="sw" style="background:rgb(${rgb.map((c) => Math.round(c * 255)).join(',')})"></span>`;
}

function alleleCell(l, v, expressed) {
  if (l.type === 'disc') {
    const a = l.alleles[v];
    const strong = v === expressed;
    return `<td class="${strong ? 'dom' : 'rec'} ${a.mutant ? 'mutant' : ''}">${a.label}</td>`;
  }
  if (l.color) return `<td>${swatch(hslToRgb(v, 0.8, 0.5))}</td>`;
  return `<td><span class="bar"><i style="width:${Math.round(v * 100)}%"></i></span></td>`;
}

function openDetail(id, isGoal = false) {
  const ind = isGoal ? state.goal : findInd(id);
  if (!ind) return;
  const p = express(ind.genome);
  const hatched = isGoal || ind.hatched;
  const mutKeys = new Set((ind.mutations || []).map((m) => m.key));
  const rows = LOCI.map((l) => {
    const pair = ind.genome[l.key];
    const e = expressValue(l.key, pair);
    const expCell = l.type === 'disc' ? `<td><b>${l.alleles[e].label}</b></td>` : alleleCell(l, e).replace('<td>', '<td class="exp">');
    return `<tr class="${mutKeys.has(l.key) ? 'mutated' : ''}"><th>${l.label}${mutKeys.has(l.key) ? ' ✨' : ''}</th>${alleleCell(l, pair[0], e)}${alleleCell(l, pair[1], e)}${expCell}</tr>`;
  }).join('');
  const isFav = state.favorites.some((f) => f.id === ind.id);

  $('#modal-body').innerHTML = `
    <div class="detail-stage">
      <div class="detail-view"></div>
      <div class="zoom-bar" role="toolbar" aria-label="Zoom">${zoomButtons(hatched, true)}</div>
      <p class="hint">Glisser pour tourner · pincer ou molette pour zoomer</p>
    </div>
    <div class="detail-info">
      <div class="name-row">
        <h2 id="m-name">${isGoal ? '🎯 Chat cible' : hatched ? esc(ind.name) : 'Œuf mystère'}</h2>
        ${!isGoal && hatched ? '<button id="m-rename" class="icon-btn small" aria-label="Renommer">✏️</button>' : ''}
      </div>
      <p class="sub">${isGoal
        ? `Croisez des chats pour obtenir un chat ressemblant à au moins ${GOAL_PERCENT}% à celui-ci.`
        : `Génération ${ind.gen}${ind.parents ? ` · enfant de ${ind.parents.map(esc).join(' × ')}` : ' · fondateur'}`}</p>
      ${hatched ? `<p class="desc"><span class="temper big">${temperText(p)}</span> ${describe(p)}</p>` : '<p class="desc">Faites éclore cet œuf pour découvrir son génome… ou croisez-le à l\'aveugle !</p>'}
      ${hatched && ind.mutations?.length ? `<p class="muts">✨ Mutations : ${ind.mutations.map((m) => {
        const l = LOCI.find((x) => x.key === m.key);
        return l.type === 'disc' ? `${l.label} → ${l.alleles[m.to].label}` : `${l.label} ${m.to > m.from ? '↑' : '↓'}`;
      }).join(', ')}</p>` : ''}
      ${hatched ? `
      <h3>Génome <small>(allèle 1 · allèle 2 · exprimé)</small></h3>
      <table class="genome">${rows}</table>
      <p class="legend"><b>Gras</b> = allèle dominant exprimé · <span class="rec">grisé</span> = récessif masqué · <span class="mutant">violet</span> = allèle mutant</p>` : ''}
      <div class="modal-actions">
        ${!isGoal && !hatched ? '<button id="m-hatch" class="primary">Faire éclore</button>' : ''}
        ${!isGoal && hatched ? `<button id="m-fav">${isFav ? 'Retirer de la chatterie' : '♡ Garder dans la chatterie'}</button>` : ''}
        ${!isGoal ? `<button id="m-select" class="primary">${state.selected.includes(ind.id) ? 'Désélectionner' : 'Choisir comme parent'}</button>` : '<button id="m-skip">Changer de défi</button>'}
      </div>
    </div>`;
  $('#modal').classList.remove('hidden');
  vm.modalMode = true;
  modalView = vm.add($('.detail-view'), { phenotype: p, seed: ind.id, egg: !hatched, modal: true, zoom: 1 });

  bindZoomBar($('#modal .zoom-bar'), () => modalView, () => openStage(ind.id, isGoal, true));
  $('#m-rename')?.addEventListener('click', () => startRename(ind.id));
  $('#m-hatch')?.addEventListener('click', () => { closeModal(); hatch(ind.id); });
  $('#m-fav')?.addEventListener('click', () => { closeModal(); toggleFav(ind.id); });
  $('#m-select')?.addEventListener('click', () => { closeModal(); toggleSelect(ind.id); });
  $('#m-skip')?.addEventListener('click', () => { state.goal = newGoal(); closeModal(); renderAll(); });
}

function startRename(id) {
  const ind = findInd(id);
  const h = $('#m-name');
  if (!ind || !h) return;
  const input = document.createElement('input');
  input.className = 'name-input';
  input.value = ind.name;
  input.maxLength = 24;
  input.setAttribute('aria-label', 'Nouveau nom');
  h.replaceWith(input);
  $('#m-rename').hidden = true;
  input.focus();
  input.select();
  let done = false;
  const finish = (ok) => {
    if (done) return;
    done = true;
    const name = input.value.trim().replace(/\s+/g, ' ');
    if (ok && name && name !== ind.name) renameCat(id, name);
    const h2 = document.createElement('h2');
    h2.id = 'm-name';
    h2.textContent = findInd(id).name;
    input.replaceWith(h2);
    $('#m-rename').hidden = false;
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') { e.stopPropagation(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
}

function renameCat(id, name) {
  // Le même chat peut exister dans la portée et dans la chatterie (copies après rechargement)
  for (const i of [...state.population, ...state.favorites]) if (i.id === id) i.name = name;
  renderAll();
  toast(`Renommé en ${name} ✏️`);
}

// ---------------------------------------------------------------------------
// Barre de zoom (fiche et vue seule)
// ---------------------------------------------------------------------------
function zoomButtons(hatched, withSolo) {
  return `
    <button data-z="out" aria-label="Dézoomer">−</button>
    <button data-z="in" aria-label="Zoomer">+</button>
    ${hatched ? '<button data-z="face" aria-pressed="false">👁 Visage</button>' : ''}
    <button data-z="reset" aria-label="Recentrer">⟲</button>
    ${withSolo ? '<button data-z="solo" aria-label="Vue seule">⛶</button>' : ''}`;
}

function bindZoomBar(bar, getView, onSolo) {
  bar.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    const v = getView();
    if (!v) return;
    const z = b.dataset.z;
    if (z === 'in') v.zoomBy(1.35);
    if (z === 'out') v.zoomBy(1 / 1.35);
    if (z === 'reset') { v.resetView(); bar.querySelector('[data-z="face"]')?.setAttribute('aria-pressed', 'false'); }
    if (z === 'face') {
      v.focusHead = !v.focusHead;
      b.setAttribute('aria-pressed', String(v.focusHead));
      if (v.focusHead && v.targetZoom < 2) v.setZoom(2.2);
      if (!v.focusHead) v.setZoom(1);
    }
    if (z === 'solo') onSolo?.();
  }));
}

// ---------------------------------------------------------------------------
// Vue seule : le chat en grand, sur tout l'écran
// ---------------------------------------------------------------------------
let stageView = null;
let stageReturn = null;

function openStage(id, isGoal = false, fromDetail = false) {
  const ind = isGoal ? state.goal : findInd(id);
  if (!ind) return;
  closeModal();
  const hatched = isGoal || ind.hatched;
  const p = express(ind.genome);
  stageReturn = fromDetail ? { id, isGoal } : null;
  $('#stage-name').textContent = isGoal ? '🎯 Chat cible' : hatched ? ind.name : 'Œuf mystère';
  $('#stage-desc').textContent = hatched ? `${temperText(p)} · ${describe(p)}` : `Génération ${ind.gen}`;
  const bar = $('#stage-zoom');
  bar.innerHTML = zoomButtons(hatched, false);
  bindZoomBar(bar, () => stageView);
  $('#stage-fs').hidden = !document.fullscreenEnabled;
  $('#stage').classList.remove('hidden');
  vm.modalMode = true;
  stageView = vm.add($('.stage-view'), { phenotype: p, seed: ind.id, egg: !hatched, modal: true, zoom: 1 });
}

function closeStage() {
  if (!stageView) return;
  vm.remove(stageView);
  stageView = null;
  $('#stage').classList.add('hidden');
  vm.modalMode = false;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (stageReturn) openDetail(stageReturn.id, stageReturn.isGoal);
  stageReturn = null;
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else $('#stage').requestFullscreen?.().catch(() => {});
}

function closeModal() {
  $('#modal').classList.add('hidden');
  $('#menu').classList.add('hidden');
  vm.modalMode = false;
  vm.remove(modalView);
  modalView = null;
}

// ---------------------------------------------------------------------------
// Divers UI
// ---------------------------------------------------------------------------
let toastTimer;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; renderGrid(); }));
$('#btn-breed').addEventListener('click', breed);
$('#btn-hatch-all').addEventListener('click', hatchAll);
$('#btn-goal').addEventListener('click', () => openDetail(null, true));
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' || e.target.classList.contains('close')) closeModal(); });
$('#btn-menu').addEventListener('click', () => {
  $('#menu').classList.remove('hidden');
  $('#quality').value = state.quality;
  vm.modalMode = true;
});
$('#menu').addEventListener('click', (e) => { if (e.target.id === 'menu' || e.target.classList.contains('close')) closeModal(); });
$('#mut-rate').addEventListener('input', (e) => {
  state.mutationRate = Number(e.target.value);
  $('#mut-label').textContent = `${Math.round(state.mutationRate * 100)}%`;
  save();
});
$('#quality').addEventListener('change', (e) => {
  state.quality = e.target.value;
  setFurQuality(state.quality === 'low' ? 9 : 16);
  save();
  renderGrid();
  vm.remove(goalView); goalView = null; renderHeader();
});
$('#btn-new').addEventListener('click', () => {
  if (!confirm('Recommencer une nouvelle lignée ? La chatterie sera vidée.')) return;
  phCache.clear();
  newGame();
  closeModal();
  tab = 'litter';
  vm.remove(goalView); goalView = null;
  renderAll();
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (stageView) closeStage(); else closeModal();
});
$('#stage-close').addEventListener('click', closeStage);
$('#stage-fs').addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', () => {
  $('#stage-fs').textContent = document.fullscreenElement ? '⤡' : '⤢';
});

// ---------------------------------------------------------------------------
// Thème clair / sombre
// ---------------------------------------------------------------------------
const THEME_KEY = 'catlab-theme';
const darkQuery = window.matchMedia('(prefers-color-scheme: light)');
function getThemeChoice() {
  try { return localStorage.getItem(THEME_KEY) || 'auto'; } catch { return 'auto'; }
}
function applyTheme() {
  const choice = getThemeChoice();
  const theme = choice === 'auto' ? (darkQuery.matches ? 'light' : 'dark') : choice;
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').setAttribute('content', theme === 'light' ? '#f6f1ea' : '#1d1530');
  document.querySelectorAll('[data-theme-choice]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeChoice === choice)));
}
document.querySelectorAll('[data-theme-choice]').forEach((b) => b.addEventListener('click', () => {
  try { localStorage.setItem(THEME_KEY, b.dataset.themeChoice); } catch { /* stockage indisponible */ }
  applyTheme();
}));
darkQuery.addEventListener('change', applyTheme);
applyTheme();

renderAll();
checkGoalAll();
if (location.hash === '#debug') window.catlab = { vm, get stage() { return stageView; } };

// ---------------------------------------------------------------------------
// PWA : service worker (uniquement en production)
// ---------------------------------------------------------------------------
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
