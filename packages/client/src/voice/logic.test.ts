import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { levelOf, micErrorText, peersToClose, speakingNext, voiceOrder } from './logic.ts';

describe('voz: lógica', () => {
  it('nível e histerese de "falando"', () => {
    assert.equal(levelOf([]), 0);
    assert.equal(levelOf([255, 255]), 1);
    assert.equal(speakingNext(false, 0.04), false);
    assert.equal(speakingNext(false, 0.1), true);
    assert.equal(speakingNext(true, 0.03), true); // segura até ficar bem baixo
    assert.equal(speakingNext(true, 0.01), false);
  });
  it('fecha conexões de quem saiu da voz', () => {
    assert.deepEqual(peersToClose(['a', 'b', 'c'], ['a', 'c', 'me'], 'me'), ['b']);
    assert.deepEqual(peersToClose(['me', 'a'], ['me', 'a'], 'me'), ['me']);
  });
  it('ordena: você, quem fala, nome', () => {
    const names: Record<string, string> = { me: 'Zé', a: 'Ana', b: 'Beto', c: 'Caio' };
    assert.deepEqual(voiceOrder(['c', 'a', 'me', 'b'], 'me', new Set(['c']), (i) => names[i] ?? i), ['me', 'c', 'a', 'b']);
  });
  it('mensagens de erro do microfone', () => {
    assert.match(micErrorText('NotAllowedError'), /bloqueou/);
    assert.match(micErrorText('NotFoundError'), /Nenhum microfone/);
    assert.match(micErrorText(undefined), /Não foi possível/);
  });
});
