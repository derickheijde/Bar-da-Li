import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { RecordingPainter } from './painter.ts';
import { drawSalon } from './salon.ts';
import { NEON_SUITS, drawNeonLights, drawSalonNeon } from './salonNeon.ts';

const texts = (r: RecordingPainter): string[] => r.calls.filter((c) => c.op === 'text').map((c) => String(c.args[0]));

describe('salão neon', () => {
  it('desenha sem erro e mantém os mesmos textos de placas do clássico', () => {
    const classic = new RecordingPainter();
    const neon = new RecordingPainter();
    drawSalon(classic);
    drawSalonNeon(neon);
    assert.ok(neon.calls.length > 500, 'tem bastante coisa desenhada');
    assert.ok(texts(classic).includes('BEM-VINDO') && texts(neon).includes('BEM-VINDO'));
    // no neon a placa do cardápio dá lugar aos 4 naipes
    assert.ok(texts(classic).includes('CERVEJA GELADA'));
    assert.ok(!texts(neon).includes('CERVEJA GELADA'));
  });
  it('os 4 naipes ficam dentro da placa (mesma área do cavalete clássico)', () => {
    assert.deepEqual(NEON_SUITS.map((s) => s.suit).sort(), ['club', 'diamond', 'heart', 'spade']);
    for (const s of NEON_SUITS) assert.ok(s.x - 14 >= 218 && s.x + 14 <= 328 && s.y - 14 >= 46 && s.y + 14 <= 118, s.suit);
  });
  it('luzes animadas só usam halos translúcidos e variam no tempo', () => {
    const a = new RecordingPainter();
    const b = new RecordingPainter();
    drawNeonLights(a, 0);
    drawNeonLights(b, 900);
    assert.ok(a.calls.length > 20);
    assert.ok(a.calls.every((c) => c.op === 'circle' || c.op === 'ellipse'));
    assert.notDeepEqual(a.calls, b.calls);
    for (const c of a.calls) {
      const alpha = c.args[c.args.length - 1] as number;
      assert.ok(alpha > 0 && alpha <= 1);
    }
  });
});
