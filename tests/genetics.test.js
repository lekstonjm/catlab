import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LOCI, LOCUS, randomGenome, cross, express, expressDisc, similarity, setRandom, mulberry32,
} from '../src/genetics.js';

setRandom(mulberry32(42));

test('un génome aléatoire a deux allèles par locus, sans allèle mutant', () => {
  for (let i = 0; i < 50; i++) {
    const g = randomGenome();
    for (const l of LOCI) {
      assert.equal(g[l.key].length, 2);
      if (l.type === 'disc') for (const a of g[l.key]) assert.ok(!l.alleles[a].mutant, `${l.key}:${a}`);
      else for (const v of g[l.key]) assert.ok(v >= 0 && v <= 1);
    }
  }
});

test('dominance : l\'allèle le plus dominant est exprimé', () => {
  assert.equal(expressDisc(LOCUS.pattern, ['solid', 'tabby']), 'tabby');
  assert.equal(expressDisc(LOCUS.pattern, ['point', 'point']), 'point');
  assert.equal(expressDisc(LOCUS.hair, ['L', 'S']), 'S');
});

test('sans mutation, chaque allèle de l\'enfant vient d\'un parent', () => {
  const a = randomGenome(), b = randomGenome();
  for (let i = 0; i < 100; i++) {
    const { genome, mutations } = cross(a, b, 0);
    assert.equal(mutations.length, 0);
    for (const l of LOCI) {
      const [x, y] = genome[l.key];
      const fromA = (v) => a[l.key].includes(v), fromB = (v) => b[l.key].includes(v);
      assert.ok((fromA(x) && fromB(y)) || (fromA(y) && fromB(x)), l.key);
    }
  }
});

test('ségrégation mendélienne : Ss × Ss donne ~25% de poil long', () => {
  const het = randomGenome();
  het.hair = ['S', 'L'];
  let long = 0;
  const N = 4000;
  for (let i = 0; i < N; i++) if (express(cross(het, het, 0).genome).hair === 'L') long++;
  assert.ok(Math.abs(long / N - 0.25) < 0.03, `ratio ${long / N}`);
});

test('les mutations peuvent faire apparaître des allèles inédits', () => {
  const a = randomGenome(), b = randomGenome();
  const seen = new Set();
  for (let i = 0; i < 3000; i++) {
    const { genome } = cross(a, b, 0.3);
    for (const x of genome.pattern) seen.add(x);
  }
  assert.ok(seen.has('galaxy'), 'allèle mutant "galaxy" jamais apparu');
});

test('le phénotype est cohérent et la ressemblance est maximale avec soi-même', () => {
  const g = randomGenome();
  const p = express(g);
  for (const c of [...p.base, ...p.patternColor]) assert.ok(c >= 0 && c <= 1);
  assert.ok(Math.abs(similarity(p, p) - 1) < 1e-9);
  assert.ok(similarity(p, express(randomGenome())) <= 1);
});

test('le caractère est un gène mendélien : peureux est récessif', () => {
  const g = randomGenome();
  g.temper = ['fearful', 'playful'];
  assert.equal(express(g).temper, 'playful');
  g.temper = ['fearful', 'fearful'];
  assert.equal(express(g).temper, 'fearful');
});

test('une ancienne sauvegarde sans les nouveaux gènes est réparée', async () => {
  const { repairGenome } = await import('../src/genetics.js');
  const g = randomGenome();
  delete g.temper; delete g.energy;
  assert.equal(repairGenome(g), true);
  assert.equal(g.temper.length, 2);
  assert.ok(typeof g.energy[0] === 'number');
  assert.equal(repairGenome(g), false);
  express(g);
});
