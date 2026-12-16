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
  it('personagem antigo (sem acessórios) continua válido e vira "sem nada"', () => {
    const l = parseAppearance(base);
    assert.deepEqual([l?.hat, l?.hatColor, l?.drink, l?.snack], [0, 0, 0, 0]);
  });
  it('aceita os acessórios válidos e recusa os fora da lista ou de tipo errado', () => {
    const ok = parseAppearance({ ...base, hat: 7, hatColor: 7, drink: 5, snack: 7 });
    assert.deepEqual([ok?.hat, ok?.hatColor, ok?.drink, ok?.snack], [7, 7, 5, 7]);
    for (const bad of [{ hat: 8 }, { hatColor: -1 }, { drink: 6 }, { snack: 8 }, { hat: '1' }, { snack: 1.5 }, { drink: null }]) {
      assert.equal(parseAppearance({ ...base, ...bad }), null, JSON.stringify(bad));
    }
  });
  it('o sorteio alcança chapéus, copos e petiscos (e também "nenhum")', () => {
    const hats = new Set<number>(); const drinks = new Set<number>(); const snacks = new Set<number>();
    for (let i = 0; i < 800; i++) { const l = randomAppearance(); hats.add(l.hat); drinks.add(l.drink); snacks.add(l.snack); }
    assert.equal(hats.size, LOOK_COUNTS.hat); assert.equal(drinks.size, LOOK_COUNTS.drink); assert.equal(snacks.size, LOOK_COUNTS.snack);
  });
  it('todo sorteio é válido', () => {
    for (let i = 0; i < 200; i++) assert.ok(parseAppearance(randomAppearance()));
  });
});
