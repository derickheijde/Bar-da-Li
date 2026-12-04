import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { SALON_H, SALON_TABLES, SALON_W } from '../art/salon.ts';
import { RecordingPainter } from '../art/painter.ts';
import { drawSalon } from '../art/salon.ts';
import { GAMES, findGame } from './games.ts';

describe('salão e lista de jogos', () => {
  it('por enquanto só existe o UNO — Regras do Bar, com ícone', () => {
    assert.equal(GAMES.length, 1);
    assert.equal(GAMES[0]!.name, 'UNO — Regras do Bar');
    assert.ok(GAMES[0]!.icon.length > 0);
    assert.equal(findGame('uno')?.id, 'uno');
    assert.equal(findGame('xadrez'), undefined);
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

  it('a arte do salão traz os cartazes e o logotipo próprio', () => {
    const p = new RecordingPainter();
    drawSalon(p);
    const texts = p.calls.filter((c) => c.op === 'text').map((c) => String(c.args[0]));
    assert.ok(texts.includes('CERVEJA') && texts.includes('AMIZADE') && texts.includes('SKÅL'));
  });
});
