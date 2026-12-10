import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { MEDIA_QUEUE_MAX } from '@boteco/shared';
import type { MediaState } from '@boteco/shared';
import { MediaManager } from './media.ts';

const V = (n: number) => `https://youtu.be/${String(n).padStart(11, 'a')}`;
const PL = 'https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf';

function make(fetchTitle?: (i: { ref: string }) => Promise<string | null>) {
  let t = 1_000_000;
  const m = new MediaManager({ now: () => t, fetchTitle: fetchTitle as never });
  return { m, advance: (ms: number) => (t += ms), at: () => t };
}

describe('fila do BarTube', () => {
  it('começa vazia; o primeiro link toca na hora e os outros esperam em ordem', () => {
    const { m, advance, at } = make();
    assert.deepEqual(m.state('R').queue, []);
    const s1 = m.add('R', 'p1', 'Ana', V(1));
    assert.ok(s1.ok);
    assert.equal(s1.value.queue.length, 1);
    assert.equal(s1.value.startedAt, at(), 'começou agora');
    advance(1000);
    const s2 = m.add('R', 'p2', 'Bia', PL);
    assert.ok(s2.ok);
    assert.deepEqual(s2.value.queue.map((i) => [i.kind, i.addedBy]), [['video', 'Ana'], ['playlist', 'Bia']]);
    assert.equal(s2.value.startedAt, s1.value.startedAt, 'quem entra na fila não reinicia o que toca');
    assert.ok(s2.value.seq > s1.value.seq);
    assert.deepEqual(m.state('R').queue.map((i) => i.uid), [1, 2]);
  });

  it('qualquer jogador pode pular: o próximo começa agora; com a fila vazia nada acontece', () => {
    const { m, advance } = make();
    m.add('R', 'p1', 'Ana', V(1));
    advance(1000);
    m.add('R', 'p2', 'Bia', V(2));
    advance(5000);
    const r = m.next('R', 'p3');
    assert.ok(r.ok);
    assert.deepEqual(r.value.queue.map((i) => i.ref), [V(2).slice(-11)]);
    assert.equal(r.value.startedAt, 1_006_000, 'o próximo começa na hora do pulo');
    advance(1000);
    assert.ok(m.next('R', 'p3').ok);
    assert.deepEqual(m.state('R').queue, []);
    advance(1000);
    assert.equal(m.next('R', 'p3').ok, true);
  });

  it('dois cliques em "próximo" ao mesmo tempo pulam uma vez só (uid)', () => {
    const { m, advance } = make();
    m.add('R', 'p1', 'Ana', V(1));
    advance(1000);
    m.add('R', 'p1', 'Ana', V(2));
    advance(1000);
    m.add('R', 'p1', 'Ana', V(3));
    advance(1000);
    const playing = m.state('R').queue[0]!.uid;
    m.next('R', 'p2', playing);
    advance(1000);
    m.next('R', 'p3', playing); // o segundo clique ainda mirava o item antigo
    assert.equal(m.state('R').queue.length, 2);
  });

  it('parar zera a fila toda', () => {
    const { m, advance } = make();
    m.add('R', 'p1', 'Ana', V(1));
    advance(1000);
    m.add('R', 'p1', 'Ana', V(2));
    advance(1000);
    const r = m.stop('R', 'p2');
    assert.ok(r.ok && r.value.queue.length === 0);
    advance(1000);
    const again = m.add('R', 'p2', 'Bia', V(3));
    assert.ok(again.ok && again.value.startedAt > 0);
  });

  it('"terminou" avança uma vez só, não importa quantos players avisem; uid velho é ignorado', () => {
    const { m, advance } = make();
    m.add('R', 'p1', 'Ana', V(1));
    advance(1000);
    m.add('R', 'p1', 'Ana', V(2));
    const first = m.state('R').queue[0]!.uid;
    assert.equal(m.ended('R', first).changed, true);
    assert.equal(m.ended('R', first).changed, false, 'segundo aviso do mesmo item');
    assert.equal(m.ended('R', 999).changed, false);
    assert.equal(m.ended('R', 'x').changed, false);
    assert.equal(m.ended('SEM-SALA', 1).changed, false);
    assert.equal(m.state('R').queue.length, 1);
  });

  it('recusa link inválido, fila cheia e excesso de velocidade', () => {
    const { m, advance } = make();
    const bad = m.add('R', 'p1', 'Ana', 'https://evil.com/x');
    assert.ok(!bad.ok && bad.code === 'INVALID_LINK');
    assert.ok(m.add('R', 'p1', 'Ana', V(1)).ok);
    const fast = m.add('R', 'p1', 'Ana', V(2));
    assert.ok(!fast.ok && fast.code === 'RATE_LIMITED');
    assert.ok(m.add('R', 'p2', 'Bia', V(2)).ok, 'o limite é por jogador');
    for (let i = 3; i <= MEDIA_QUEUE_MAX; i++) {
      advance(1000);
      assert.ok(m.add('R', 'p1', 'Ana', V(i)).ok);
    }
    advance(1000);
    const full = m.add('R', 'p1', 'Ana', V(99));
    assert.ok(!full.ok && full.code === 'QUEUE_FULL');
  });

  it('salas são independentes e clear() esquece tudo', () => {
    const { m } = make();
    m.add('A', 'p1', 'Ana', V(1));
    assert.deepEqual(m.state('B').queue, []);
    m.clear('A');
    assert.deepEqual(m.state('A').queue, []);
  });

  it('título: chega depois, avisa a sala e nunca quebra se falhar', async () => {
    const seen: MediaState[] = [];
    const { m } = make(async (i) => (i.ref.startsWith('a') ? 'Minha música' : null));
    m.onChange = (_c, s) => seen.push(s);
    m.add('R', 'p1', 'Ana', V(1));
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(m.state('R').queue[0]!.title, 'Minha música');
    assert.equal(seen.length, 1);

    const f = make(async () => {
      throw new Error('sem rede');
    });
    f.m.add('R', 'p1', 'Ana', V(1));
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(f.m.state('R').queue[0]!.title, '');
  });
});

describe('pular faixa dentro de uma playlist', () => {
  it('step só vale para playlist em execução, mantém o item na fila e conta os pulos', () => {
    const { m, advance } = make();
    m.add('R', 'p1', 'Ana', PL);
    advance(1000);
    const a = m.step('R', 'p2', 1);
    assert.ok(a.ok);
    assert.equal(a.value.step, 1);
    assert.equal(a.value.queue.length, 1, 'a playlist continua na fila');
    advance(1000);
    const b = m.step('R', 'p2', 99); // uid velho: ignora
    assert.ok(b.ok);
    assert.equal(b.value.step, 1);
    advance(1000);
    const c = m.next('R', 'p1', 1);
    assert.ok(c.ok);
    assert.equal(c.value.queue.length, 0);
    assert.equal(c.value.step, 0, 'zera ao sair');
  });

  it('step ignora vídeo único e respeita o intervalo', () => {
    const { m, advance } = make();
    m.add('R', 'p1', 'Ana', V(1));
    advance(1000);
    const a = m.step('R', 'p2', 1);
    assert.ok(a.ok);
    assert.equal(a.value.step, 0);
    m.add('R2', 'p1', 'Ana', PL);
    advance(1000);
    assert.ok(m.step('R2', 'p2', 1).ok);
    const quick = m.step('R2', 'p2', 1);
    assert.equal(quick.ok, false);
  });
});
