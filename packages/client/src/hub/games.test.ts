import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { SALON_H, SALON_TABLES, SALON_W, STANDING_SPOTS, tableSeats } from '../art/salon.ts';
import { RecordingPainter } from '../art/painter.ts';
import { drawSalon } from '../art/salon.ts';
import { GAMES, findGame } from './games.ts';

describe('salão e lista de jogos', () => {
  it('a lista traz UNO, Presidente, Xadrez e Telefone Sem Fio, cada um com nome e ícone', () => {
    assert.equal(GAMES.length, 4);
    assert.equal(GAMES[0]!.name, 'UNO — Regras do Bar');
    assert.equal(GAMES[1]!.name, 'Presidente — Regras do Bar');
    for (const g of GAMES) assert.ok(g.icon.length > 0);
    assert.equal(new Set(GAMES.map((g) => g.icon)).size, GAMES.length, 'ícones diferentes');
    assert.equal(findGame('uno')?.id, 'uno');
    assert.equal(findGame('presidente')?.id, 'presidente');
    assert.equal(GAMES[2]!.name, 'Xadrez do Bar');
    assert.equal(findGame('xadrez')?.id, 'xadrez');
    assert.equal(GAMES[3]!.name, 'Telefone Sem Fio do Bar');
    assert.equal(findGame('telefone')?.id, 'telefone');
    assert.equal(findGame('damas'), undefined);
  });

  it('o salão tem 5 mesas clicáveis, dentro da tela e sem sobreposição', () => {
    assert.equal(SALON_TABLES.length, 5);
    assert.equal(new Set(SALON_TABLES.map((t) => t.id)).size, 5);
    for (const t of SALON_TABLES) {
      assert.ok(t.x >= 0 && t.y >= 0 && t.x + t.w <= SALON_W && t.y + t.h <= SALON_H, `mesa ${t.id} fora da tela`);
    }
    for (let a = 0; a < 5; a++) {
      for (let b = a + 1; b < 5; b++) {
        const A = SALON_TABLES[a]!, B = SALON_TABLES[b]!;
        const overlap = A.x < B.x + B.w && B.x < A.x + A.w && A.y < B.y + B.h && B.y < A.y + A.h;
        assert.ok(!overlap, `mesas ${A.id} e ${B.id} se sobrepõem`);
      }
    }
  });

  it('cada mesa tem 6 assentos diferentes e quem está em pé não fica em cima de uma mesa', () => {
    for (const t of SALON_TABLES) {
      const seats = tableSeats(t);
      assert.equal(seats.length, 6);
      assert.equal(new Set(seats.map((s) => `${s.x},${s.y}`)).size, 6);
      for (const s of seats) assert.ok(s.x > 20 && s.x < SALON_W - 20 && s.y > 20 && s.y < SALON_H - 20, 'assento fora do salão');
      for (const s of seats) assert.ok(Math.abs(s.fx) + Math.abs(s.fy) === 1, 'olha para a mesa');
    }
    assert.equal(STANDING_SPOTS.length, 12);
    for (const sp of STANDING_SPOTS) {
      for (const t of SALON_TABLES) {
        const inside = sp.x > t.x - 25 && sp.x < t.x + t.w + 25 && sp.y > t.y - 25 && sp.y < t.y + t.h + 25;
        assert.ok(!inside, `ponto de espera em cima da mesa ${t.id}`);
      }
    }
  });

  it('a arte do salão traz o cardápio de giz e não usa o nome de marca real', () => {
    const p = new RecordingPainter();
    drawSalon(p);
    const texts = p.calls.filter((c) => c.op === 'text').map((c) => String(c.args[0]).toUpperCase());
    assert.ok(texts.some((x) => x.includes('CERVEJA')));
    assert.ok(!texts.includes('SKOL'));
  });
});
