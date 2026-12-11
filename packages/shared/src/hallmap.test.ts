import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { HALL_SPAWNS, HALL_TABLE_CENTERS, hallNearestWalkable, hallPath, hallSlide, hallWalkable } from './hallmap.ts';

describe('mapa do salão', () => {
  it('os pontos de chegada são livres e não há nada livre dentro de mesa, balcão ou banheiro', () => {
    for (const s of HALL_SPAWNS) assert.ok(hallWalkable(s.x, s.y), `spawn ${s.x},${s.y}`);
    for (const [cx, cy] of HALL_TABLE_CENTERS) assert.equal(hallWalkable(cx, cy), false);
    assert.equal(hallWalkable(500, 90), false, 'balcão');
    assert.equal(hallWalkable(80, 80), false, 'banheiro');
    assert.equal(hallWalkable(-5, 300), false);
    assert.equal(hallWalkable(Number.NaN, 300), false);
  });

  it('desliza pela parede em vez de atravessar', () => {
    // encostado na lateral da mesa 3: tenta ir para dentro dela e anda só no eixo livre
    const r = hallSlide(300, 330, 330, 400);
    assert.deepEqual(r, { x: 300, y: 400 });
  });

  it('acha caminho contornando as mesas e nunca passa por obstáculo', () => {
    const path = hallPath(320, 505, 740, 250)!;
    assert.ok(path && path.length >= 1);
    let prev = { x: 320, y: 505 };
    for (const p of path) {
      for (let i = 1; i <= 20; i++) assert.ok(hallWalkable(prev.x + ((p.x - prev.x) * i) / 20, prev.y + ((p.y - prev.y) * i) / 20), 'atravessou algo');
      prev = p;
    }
    assert.ok(Math.hypot(prev.x - 740, prev.y - 250) < 12);
  });

  it('toque em cima de obstáculo leva ao ponto livre mais perto; fora do mundo não tem caminho útil', () => {
    const near = hallNearestWalkable(400, 400)!;
    assert.ok(hallWalkable(near.x, near.y));
    const p = hallPath(320, 505, 400, 400)!;
    assert.ok(p.length >= 1);
    const last = p[p.length - 1]!;
    assert.ok(hallWalkable(last.x, last.y));
  });
});
