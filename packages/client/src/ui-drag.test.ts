import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { clampPos } from './ui-drag.ts';

describe('arrastar janelas', () => {
  it('mantém sempre um pedaço à vista, em qualquer canto', () => {
    assert.deepEqual(clampPos(-50, -20, 200, 100, 1000, 800), { x: 0, y: 0 });
    assert.deepEqual(clampPos(5000, 5000, 200, 100, 1000, 800), { x: 956, y: 756 });
    assert.deepEqual(clampPos(300, 200, 200, 100, 1000, 800), { x: 300, y: 200 });
    assert.deepEqual(clampPos(10, 10, 20, 20, 1000, 800), { x: 10, y: 10 }); // janela pequena cabe inteira
  });
});
