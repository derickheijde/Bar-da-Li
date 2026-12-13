import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { THEMES } from '../theme.ts';
import { COMPUTER } from '../table/layout.ts';
import { RecordingPainter } from './painter.ts';
import { THEME_ART, themeArt } from './themes.ts';

describe('visuais (registro de temas)', () => {
  it('todo visual tem salão e mesa de jogo, para 2 a 6 jogadores', () => {
    assert.deepEqual(Object.keys(THEME_ART).sort(), [...THEMES].sort());
    for (const t of THEMES) {
      const art = themeArt(t);
      const salon = new RecordingPainter();
      art.salon(salon);
      assert.ok(salon.calls.length > 200, `${t}: salão`);
      for (let n = 2; n <= 6; n++) {
        const r = new RecordingPainter();
        art.tableBackdrop(r, n);
        assert.ok(r.calls.length > 100, `${t}: mesa para ${n}`);
        const lights = new RecordingPainter();
        art.tableLights?.(lights, 500, n);
        assert.ok(lights.calls.every((c) => c.op === 'circle' || c.op === 'ellipse'), `${t}: luzes só com halos`);
      }
    }
  });
  it('a mesa neon mantém o mesmo texto de assinatura e o computador no mesmo canto', () => {
    const texts = (t: (typeof THEMES)[number]) => {
      const r = new RecordingPainter();
      themeArt(t).tableBackdrop(r, 4);
      return r.calls.filter((c) => c.op === 'text').map((c) => String(c.args[0]));
    };
    assert.ok(texts('classic').includes('BAR DA LI') && texts('neon').includes('BAR DA LI'));
    assert.ok(COMPUTER.x >= 0 && COMPUTER.y >= 0);
  });
});

const ALL_THEMES = THEMES;
const ART = THEME_ART;

it('todo visual tem cartas próprias (UNO e baralho)', () => {
  const calls: string[] = [];
  const g = new Proxy({}, { get: (_t, k) => (...a: unknown[]) => { calls.push(String(k)); return a; } }) as never;
  for (const t of ALL_THEMES) {
    const c = ART[t].cards;
    assert.ok(c.backMark.length > 0);
    c.back(g, 40, 56);
    for (const card of [{ kind: 'number', value: 3, color: 'red', id: 'a' }, { kind: 'wild', color: null, id: 'b' }] as never[]) {
      const look = c.unoFace(g, card, 40, 56);
      assert.match(look.color, /^#[0-9a-f]{6}$/i);
    }
    c.presFace(g, 40, 56);
    assert.ok(c.presInk.red && c.presInk.black && c.presInk.joker);
  }
  assert.ok(calls.length > 0);
  assert.notEqual(ART.classic.cards.presInk.black, ART.neon.cards.presInk.black, 'neon tem cartas diferentes');
});
