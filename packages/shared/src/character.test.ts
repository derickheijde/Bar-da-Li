import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { LOOK_COUNTS, parseAppearance, randomAppearance } from './character.ts';

const base = { body: 'f', skin: 0, hairStyle: 0, hairColor: 0, outfitStyle: 0, outfitColor: 0 };

describe('aparência', () => {
  it('aceita Calvo (6) e Careca (7) e recusa estilos fora da lista', () => {
    assert.equal(LOOK_COUNTS.hairStyle, 8);
    assert.equal(parseAppearance({ ...base, hairStyle: 6 })?.hairStyle, 6);
    assert.equal(parseAppearance({ ...base, hairStyle: 7 })?.hairStyle, 7);
    assert.equal(parseAppearance({ ...base, hairStyle: 8 }), null);
  });
  it('o sorteio alcança todos os estilos de cabelo', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 400; i++) seen.add(randomAppearance().hairStyle);
    assert.equal(seen.size, 8);
  });
});
