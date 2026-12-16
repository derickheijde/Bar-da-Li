import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { currentTheme, isTheme, onThemeChange, setTheme, toggleTheme } from './theme.ts';

describe('visual do bar', () => {
  it('começa no clássico, alterna, avisa quem escuta e ignora valores inválidos', () => {
    assert.equal(isTheme('neon'), true);
    assert.equal(isTheme('roxo'), false);
    assert.equal(currentTheme(), 'classic');
    const seen: string[] = [];
    const off = onThemeChange((t) => seen.push(t));
    assert.equal(toggleTheme(), 'neon');
    setTheme('neon'); // igual: não avisa de novo
    assert.equal(toggleTheme(), 'cabare');
    assert.equal(toggleTheme(), 'classic', 'depois do último volta ao primeiro');
    off();
    setTheme('neon');
    assert.deepEqual(seen, ['neon', 'cabare', 'classic']);
    assert.equal(isTheme('cabare'), true);
    setTheme('classic');
  });
});
