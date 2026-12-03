import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { CENTER, TABLE_H, TABLE_W, fanOffset, miniCardCount, seatOf, seatPositions } from './layout.ts';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

describe('posições na mesa', () => {
  for (const n of [2, 3, 4, 5, 6]) {
    it(`${n} jogadores: você embaixo, todos dentro da tela e sem sobreposição`, () => {
      for (let me = 0; me < n; me++) {
        const seats = seatPositions(ids(n), `p${me}`);
        const you = seats.find((s) => s.isYou)!;
        assert.equal(you.playerId, `p${me}`);
        assert.equal(you.x, CENTER.x);
        assert.ok(you.y > CENTER.y, 'você fica embaixo');
        for (const s of seats) {
          assert.ok(s.x >= 0 && s.x <= TABLE_W && s.y >= 0 && s.y <= TABLE_H, `fora da tela: ${s.x},${s.y}`);
        }
        for (let a = 0; a < n; a++) {
          for (let b = a + 1; b < n; b++) {
            const d = Math.hypot(seats[a]!.x - seats[b]!.x, seats[a]!.y - seats[b]!.y);
            assert.ok(d > 100, `assentos muito próximos (${d})`);
          }
        }
      }
    });
  }

  it('com 2 jogadores o adversário fica em cima', () => {
    const s = seatPositions(['a', 'b'], 'a');
    assert.ok(s[1]!.y < CENTER.y);
  });

  it('a ordem horária da mesa vai da esquerda para cima (a partir de você)', () => {
    const s = seatPositions(ids(4), 'p0'); // slots 0 (baixo), 1 (esquerda), 2 (cima), 3 (direita)
    assert.ok(s[1]!.x < CENTER.x);
    assert.ok(s[2]!.y < CENTER.y);
    assert.ok(s[3]!.x > CENTER.x);
  });

  it('seatOf devolve o centro para jogador desconhecido', () => {
    assert.deepEqual(seatOf([], 'x'), CENTER);
  });

  it('miniaturas e leque', () => {
    assert.equal(miniCardCount(0), 0);
    assert.equal(miniCardCount(3), 3);
    assert.equal(miniCardCount(40), 7);
    assert.equal(fanOffset(0, 3, 10), -10);
    assert.equal(fanOffset(1, 3, 10), 0);
    assert.equal(fanOffset(2, 3, 10), 10);
  });
});
