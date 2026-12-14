import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { SFX_SCORES, voiceDiff } from './sfx.ts';

describe('sons de interface', () => {
  it('todo som tem notas válidas', () => {
    for (const [name, notes] of Object.entries(SFX_SCORES)) {
      assert.ok(notes.length > 0, name);
      for (const n of notes) assert.ok(n.freq > 0 && n.dur > 0 && n.at >= 0, name);
    }
  });
  it('entrar sobe e sair desce', () => {
    const up = SFX_SCORES.voiceJoin;
    const down = SFX_SCORES.voiceLeave;
    assert.ok(up[1]!.freq > up[0]!.freq);
    assert.ok(down[1]!.freq < down[0]!.freq);
  });
  it('voiceDiff separa quem entrou e quem saiu, sem contar a mim', () => {
    assert.deepEqual(voiceDiff(['a', 'me'], ['a', 'b', 'me'], 'me'), { joined: ['b'], left: [] });
    assert.deepEqual(voiceDiff(['a', 'b'], ['b', 'me'], 'me'), { joined: [], left: ['a'] });
    assert.deepEqual(voiceDiff([], ['me'], 'me'), { joined: [], left: [] });
  });
});
