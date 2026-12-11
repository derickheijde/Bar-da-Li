import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { parseVoiceSignal } from './voice.ts';

describe('sinal de voz', () => {
  it('aceita oferta, resposta e caminhos de rede; recusa o resto', () => {
    assert.deepEqual(parseVoiceSignal({ sdp: { type: 'offer', sdp: 'v=0' } }), { sdp: { type: 'offer', sdp: 'v=0' } });
    assert.equal(parseVoiceSignal({ sdp: { type: 'rollback', sdp: 'v=0' } }), null);
    assert.deepEqual(parseVoiceSignal({ candidate: null }), { candidate: null });
    assert.equal(parseVoiceSignal({ candidate: { candidate: 'candidate:1 1 udp 1 1.2.3.4 5 typ host', sdpMid: '0', sdpMLineIndex: 0 } })?.candidate?.sdpMid, '0');
    assert.equal(parseVoiceSignal({ candidate: { candidate: 'x'.repeat(2000) } }), null);
    assert.equal(parseVoiceSignal({ sdp: { type: 'offer', sdp: 'x'.repeat(9000) } }), null);
    assert.equal(parseVoiceSignal('oi'), null);
    assert.equal(parseVoiceSignal(null), null);
    assert.equal(parseVoiceSignal({}), null);
  });
});
