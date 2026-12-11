import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { HALL_SPEED, hallWalkable } from '@boteco/shared';
import { easeToward, keysToVector, newWalker, stepWalker, walkTo } from './walk.ts';

describe('andar no salão', () => {
  it('teclas viram direção (setas e WASD, diagonais, opostas se anulam)', () => {
    assert.deepEqual(keysToVector(new Set(['ArrowRight'])), { dx: 1, dy: 0 });
    assert.deepEqual(keysToVector(new Set(['w', 'd'])), { dx: 1, dy: -1 });
    assert.deepEqual(keysToVector(new Set(['a', 'd'])), { dx: 0, dy: 0 });
  });

  it('com a tecla apertada anda na velocidade certa e para na parede', () => {
    const w = newWalker(400, 560);
    stepWalker(w, 0.1, { dx: 1, dy: 0 });
    assert.ok(Math.abs(w.x - (400 + HALL_SPEED * 0.1)) < 0.01);
    assert.equal(w.moving, true);
    assert.ok(w.fx > 0.99);
    for (let i = 0; i < 100; i++) stepWalker(w, 0.1, { dx: 1, dy: 0 });
    assert.ok(hallWalkable(w.x, w.y), 'nunca fica em cima de obstáculo');
    assert.ok(w.x <= 780);
    const before = w.x;
    stepWalker(w, 0.1, { dx: 1, dy: 0 });
    assert.equal(w.x, before);
    assert.equal(w.moving, false);
  });

  it('toque no chão: segue o caminho até chegar, desviando das mesas', () => {
    const w = newWalker(320, 505);
    assert.ok(walkTo(w, 740, 250));
    for (let i = 0; i < 400 && (w.path.length > 0 || w.moving); i++) {
      stepWalker(w, 0.05, { dx: 0, dy: 0 });
      assert.ok(hallWalkable(w.x, w.y), `atravessou em ${w.x},${w.y}`);
    }
    assert.ok(Math.hypot(w.x - 740, w.y - 250) < 12, `parou em ${w.x},${w.y}`);
    assert.equal(w.moving, false);
  });

  it('tecla cancela o caminho', () => {
    const w = newWalker(320, 505);
    walkTo(w, 740, 250);
    stepWalker(w, 0.05, { dx: -1, dy: 0 });
    assert.equal(w.path.length, 0);
  });

  it('easeToward chega ao alvo sem passar dele', () => {
    const c = { x: 0, y: 0, fx: 0, fy: 1, moving: false };
    for (let i = 0; i < 100; i++) easeToward(c, 50, 0, 200, 0.05);
    assert.equal(c.x, 50);
    assert.equal(c.moving, false);
  });
});
