import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { TEL_DRAW_MS, TEL_GRACE_MS, TEL_PROMPT_MS, TEL_REVEAL_STALE_MS } from '@boteco/shared';
import type { TelStroke } from '@boteco/shared';
import {
  applyTelAction,
  cleanStrokes,
  cleanTelText,
  createTelefone,
  getTelView,
  msUntilTelTick,
  removeTelPlayer,
  telStepKind,
  telStepsFor,
  tickTelefone,
} from './telefone.ts';

let n = 0;
const id = (): string => `a${++n}`;
const seq = (): (() => number) => {
  let x = 7;
  return () => ((x = (x * 16807) % 2147483647) / 2147483647);
};
const T0 = 1_000_000;
const stroke: TelStroke = { c: 1, w: 1, p: [10, 10, 50, 60, 100, 100] };

/** Joga uma etapa inteira com todos enviando algo. */
function playStep(g: ReturnType<typeof createTelefone>, now: number, tag: string): void {
  for (const pid of g.order) {
    const v = getTelView(g, pid, now)!;
    if (v.kind === 'draw') assert.ok(applyTelAction(g, pid, { type: 'submit_draw', actionId: id(), strokes: [stroke] }, now).ok);
    else assert.ok(applyTelAction(g, pid, { type: 'submit_text', actionId: id(), text: `${tag}-${pid}` }, now).ok);
  }
}

describe('Telefone Sem Fio: regras', () => {
  it('etapas: frase, desenho, descrição… e no máximo 8', () => {
    assert.deepEqual([0, 1, 2, 3].map(telStepKind), ['prompt', 'draw', 'write', 'draw']);
    assert.equal(telStepsFor(2), 2);
    assert.equal(telStepsFor(5), 5);
    assert.equal(telStepsFor(12), 8);
  });

  it('cada jogador recebe 3 sugestões diferentes das dos outros', () => {
    const g = createTelefone(['a', 'b', 'c', 'd'], { now: T0, rng: seq() });
    const all = Object.values(g.options).flat();
    assert.equal(all.length, 12);
    assert.equal(new Set(all).size, 12);
    for (const pid of g.order) assert.equal(getTelView(g, pid, T0)!.options!.length, 3);
  });

  it('trocar sugestões tem limite', () => {
    const g = createTelefone(['a', 'b', 'c'], { now: T0, rng: seq() });
    for (let i = 0; i < 3; i++) assert.ok(applyTelAction(g, 'a', { type: 'reroll', actionId: id() }, T0).ok);
    assert.equal(applyTelAction(g, 'a', { type: 'reroll', actionId: id() }, T0).ok, false);
    assert.equal(getTelView(g, 'a', T0)!.rerollsLeft, 0);
  });

  it('a pista da etapa seguinte é a entrada do vizinho; ninguém vê o que não recebeu', () => {
    const g = createTelefone(['a', 'b', 'c'], { now: T0, rng: seq() });
    playStep(g, T0 + 1000, 'f');
    assert.equal(g.step, 1);
    // etapa 1: jogador p trabalha no álbum (p-1): a recebe o álbum de c
    const va = getTelView(g, 'a', T0 + 2000)!;
    assert.equal(va.kind, 'draw');
    assert.deepEqual(va.clue, { kind: 'text', authorId: 'c', text: 'f-c' });
    assert.equal(getTelView(g, 'b', T0 + 2000)!.clue!.authorId, 'a');
    assert.equal(va.reveal, null);
    assert.equal(va.albums, null);
  });

  it('com 3 jogadores: frase, desenho, descrição e depois revelação álbum a álbum', () => {
    const g = createTelefone(['a', 'b', 'c'], { now: T0, rng: seq() });
    let now = T0;
    for (let s = 0; s < 3; s++) {
      now += 1000;
      playStep(g, now, `s${s}`);
    }
    assert.equal(g.phase, 'reveal');
    // cada álbum tem uma entrada de cada jogador, sem repetir autor
    for (const chain of g.chains) assert.equal(new Set(chain.map((e) => e.authorId)).size, 3);
    const v = getTelView(g, 'a', now)!;
    assert.equal(v.reveal!.ownerId, 'a');
    assert.equal(v.reveal!.shown, 1);
    assert.equal(v.reveal!.entries.length, 1);
    assert.equal(v.reveal!.canAdvance, true);
    assert.equal(getTelView(g, 'b', now)!.reveal!.canAdvance, false);
    assert.equal(applyTelAction(g, 'b', { type: 'reveal_next', actionId: id() }, now).ok, false);
    for (let i = 0; i < 2; i++) assert.ok(applyTelAction(g, 'a', { type: 'reveal_next', actionId: id() }, now).ok);
    assert.equal(getTelView(g, 'a', now)!.reveal!.entries.length, 3);
    // próximo álbum é do b
    assert.ok(applyTelAction(g, 'a', { type: 'reveal_next', actionId: id() }, now).ok);
    assert.equal(getTelView(g, 'b', now)!.reveal!.ownerId, 'b');
    // depois do prazo, qualquer um avança
    assert.equal(applyTelAction(g, 'c', { type: 'reveal_next', actionId: id() }, now + 1).ok, false);
    assert.ok(applyTelAction(g, 'c', { type: 'reveal_next', actionId: id() }, now + TEL_REVEAL_STALE_MS).ok);
    // até o fim
    for (let i = 0; i < 20 && (g.phase as string) !== 'finished'; i++) {
      const owner = getTelView(g, 'a', now + 1e6)!.reveal!.controllerId;
      applyTelAction(g, owner, { type: 'reveal_next', actionId: id() }, now + 1e6);
    }
    assert.equal(g.phase as string, 'finished');
    const fin = getTelView(g, 'b', now)!;
    assert.equal(fin.albums!.length, 3);
  });

  it('o tempo acabou: quem não enviou fica em branco; o desenho vazio e o texto "(sem resposta)"', () => {
    const g = createTelefone(['a', 'b'], { now: T0, rng: seq() });
    assert.equal(msUntilTelTick(g, T0), TEL_PROMPT_MS + TEL_GRACE_MS);
    assert.ok(applyTelAction(g, 'a', { type: 'submit_text', actionId: id(), text: '  um   gato  ' }, T0 + 100).ok);
    tickTelefone(g, T0 + TEL_PROMPT_MS + TEL_GRACE_MS - 1);
    assert.equal(g.step, 0);
    tickTelefone(g, T0 + TEL_PROMPT_MS + TEL_GRACE_MS);
    assert.equal(g.step, 1);
    const first = g.chains[0]![0]!;
    assert.deepEqual(first, { kind: 'text', authorId: 'a', text: 'um gato' });
    // b não enviou: usa a primeira sugestão
    const bEntry = g.chains[1]![0]!;
    assert.equal(bEntry.kind === 'text' && bEntry.text, g.options['b']![0]);
    // etapa de desenhar: ninguém envia
    tickTelefone(g, g.deadline + TEL_GRACE_MS);
    assert.equal(g.phase, 'reveal');
    assert.deepEqual(g.chains[0]![1], { kind: 'draw', authorId: 'b', strokes: [] });
  });

  it('texto vazio enviado vira a 1ª sugestão (frase inicial) ou "(sem resposta)"', () => {
    const g = createTelefone(['a', 'b', 'c'], { now: T0, rng: seq() });
    for (const pid of g.order) applyTelAction(g, pid, { type: 'submit_text', actionId: id(), text: '   ' }, T0 + 10);
    assert.equal(g.step, 1);
    assert.equal(g.chains[0]![0]!.kind === 'text' && (g.chains[0]![0] as { text: string }).text, g.options['a']![0]);
  });

  it('rejeita envio fora de hora, repetido e inválido', () => {
    const g = createTelefone(['a', 'b', 'c'], { now: T0, rng: seq() });
    assert.equal(applyTelAction(g, 'a', { type: 'submit_draw', actionId: id(), strokes: [] }, T0).ok, false);
    assert.ok(applyTelAction(g, 'a', { type: 'submit_text', actionId: id(), text: 'x' }, T0).ok);
    assert.equal(applyTelAction(g, 'a', { type: 'submit_text', actionId: id(), text: 'y' }, T0).ok, false);
    const same = 'dup';
    assert.ok(applyTelAction(g, 'b', { type: 'submit_text', actionId: same, text: 'x' }, T0).ok);
    assert.equal(applyTelAction(g, 'c', { type: 'submit_text', actionId: same, text: 'x' }, T0).ok, false);
    assert.equal(applyTelAction(g, 'zz', { type: 'submit_text', actionId: id(), text: 'x' }, T0).ok, false);
    assert.equal(applyTelAction(g, 'c', { type: 'submit_text', actionId: '', text: 'x' }, T0).ok, false);
  });

  it('valida o desenho: cor, espessura, pontos, limites', () => {
    assert.equal(cleanStrokes([{ c: 16, w: 0, p: [1, 1] }]), null);
    assert.equal(cleanStrokes([{ c: 0, w: 4, p: [1, 1] }]), null);
    assert.equal(cleanStrokes([{ c: 0, w: 0, p: [1] }]), null);
    assert.equal(cleanStrokes([{ c: 0, w: 0, p: [1, NaN] }]), null);
    assert.equal(cleanStrokes('x'), null);
    assert.equal(cleanStrokes(new Array(301).fill({ c: 0, w: 0, p: [1, 1] })), null);
    assert.equal(cleanStrokes(new Array(20).fill({ c: 0, w: 0, p: new Array(1000).fill(5) })), null);
    assert.deepEqual(cleanStrokes([{ c: 2, w: 1, p: [-5, 900.4, 1500, 12.6] }]), [{ c: 2, w: 1, p: [0, 750, 1000, 13] }]);
  });

  it('aceita formas (retângulo/elipse) com dois cantos e rejeita formas malformadas', () => {
    assert.deepEqual(cleanStrokes([{ c: 2, w: 1, p: [10, 20, 300, 400], k: 'r', f: 1 }]), [{ c: 2, w: 1, p: [10, 20, 300, 400], k: 'r', f: 1 }]);
    assert.deepEqual(cleanStrokes([{ c: 2, w: 1, p: [10.4, 20, 300, 999], k: 'e' }]), [{ c: 2, w: 1, p: [10, 20, 300, 750], k: 'e', f: 0 }]);
    assert.equal(cleanStrokes([{ c: 2, w: 1, p: [10, 20, 300], k: 'r' }]), null);
    assert.equal(cleanStrokes([{ c: 2, w: 1, p: [1, 2, 3, 4, 5, 6], k: 'r' }]), null);
    assert.equal(cleanStrokes([{ c: 2, w: 1, p: [1, 2, 3, 4], k: 'x' }]), null);
    assert.equal(cleanStrokes([{ c: 2, w: 1, p: [1, 2, 3, 4], k: 'r', f: 2 }]), null);
  });

  it('lata de tinta: um ponto, no máximo 40 por desenho', () => {
    assert.deepEqual(cleanStrokes([{ c: 4, w: 0, p: [10.2, 900], k: 'b' }]), [{ c: 4, w: 0, p: [10, 750], k: 'b' }]);
    assert.equal(cleanStrokes([{ c: 4, w: 0, p: [10, 20, 30, 40], k: 'b' }]), null);
    assert.equal(cleanStrokes([{ c: 4, w: 0, p: [10, 20], k: 'b', f: 1 }]), null);
    assert.ok(cleanStrokes(new Array(40).fill({ c: 4, w: 0, p: [1, 1], k: 'b' })));
    assert.equal(cleanStrokes(new Array(41).fill({ c: 4, w: 0, p: [1, 1], k: 'b' })), null);
  });

  it('aceita a lata de tinta (um ponto, até 40) e rejeita malformada', () => {
    assert.deepEqual(cleanStrokes([{ c: 4, w: 0, p: [500.2, 900], k: 'b' }]), [{ c: 4, w: 0, p: [500, 750], k: 'b' }]);
    assert.equal(cleanStrokes([{ c: 4, w: 0, p: [1, 2, 3, 4], k: 'b' }]), null);
    assert.ok(cleanStrokes(new Array(40).fill({ c: 1, w: 0, p: [5, 5], k: 'b' })));
    assert.equal(cleanStrokes(new Array(41).fill({ c: 1, w: 0, p: [5, 5], k: 'b' })), null);
  });

  it('limpa o texto', () => {
    assert.equal(cleanTelText('  oi\n\tmundo  '), 'oi mundo');
    assert.equal(cleanTelText('x'.repeat(200)).length, 80);
    assert.equal(cleanTelText(42), '');
  });

  it('abandono: a etapa fecha se faltava só o que saiu; com menos de 2 vai à revelação', () => {
    const g = createTelefone(['a', 'b', 'c'], { now: T0, rng: seq() });
    applyTelAction(g, 'a', { type: 'submit_text', actionId: id(), text: 'a' }, T0);
    applyTelAction(g, 'b', { type: 'submit_text', actionId: id(), text: 'b' }, T0);
    removeTelPlayer(g, 'c', T0 + 5);
    assert.equal(g.step, 1);
    assert.equal(getTelView(g, 'a', T0 + 6)!.total, 2);
    removeTelPlayer(g, 'b', T0 + 7);
    assert.equal(g.phase, 'reveal');
    assert.ok(g.albums.length >= 1);
  });

  it('prazo da etapa de desenho é de 80 s', () => {
    const g = createTelefone(['a', 'b'], { now: T0, rng: seq() });
    playStep(g, T0 + 100, 'x');
    assert.equal(g.deadline, T0 + 100 + TEL_DRAW_MS);
    assert.equal(getTelView(g, 'a', T0 + 100)!.msLeft, TEL_DRAW_MS);
  });

  it('com 12 jogadores são 8 etapas e todos os álbuns têm 8 autores diferentes', () => {
    const ids = Array.from({ length: 12 }, (_, i) => `p${i}`);
    const g = createTelefone(ids, { now: T0, rng: seq() });
    let now = T0;
    for (let s = 0; s < 8; s++) {
      now += 500;
      playStep(g, now, `s${s}`);
    }
    assert.equal(g.phase, 'reveal');
    for (const chain of g.chains) {
      assert.equal(chain.length, 8);
      assert.equal(new Set(chain.map((e) => e.authorId)).size, 8);
    }
  });
});
