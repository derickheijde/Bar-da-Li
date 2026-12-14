import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import type { GameAction, StealKind } from '@boteco/shared';
import { applyAction, countCards, createGame, getPlayerView, topCard } from './index.ts';
import type { GameState } from './index.ts';
import { d2, expectFail, filler, num, ok, rev, seeded, skip, table, w4 } from './testing.ts';

let n = 0;
const id = () => `h${++n}`;
const arm = (): GameAction => ({ type: 'steal_arm', actionId: id() });
const stealPlay = (cardIds: string[], chosenColors?: never[]): GameAction => ({ type: 'steal_play', actionId: id(), cardIds, ...(chosenColors ? { chosenColors } : {}) });
const hide = (cardIds: string[]): GameAction => ({ type: 'hide', actionId: id(), cardIds });
const offer = (toId: string): GameAction => ({ type: 'offer', actionId: id(), toId });
const answer = (accept: boolean): GameAction => ({ type: 'offer_answer', actionId: id(), accept });
const send = (cardId: string): GameAction => ({ type: 'offer_send', actionId: id(), cardId });
const giveBack = (): GameAction => ({ type: 'give_back', actionId: id() });
const accuse = (targetId: string, claim: StealKind): GameAction => ({ type: 'accuse', actionId: id(), targetId, claim });
const passTurn = (): GameAction => ({ type: 'pass', actionId: id() });
/** Passar exige comprar antes. */
const drawThenPass = (g: GameState, who: string) => {
  ok(applyAction(g, who, { type: 'draw', actionId: id() }));
  return applyAction(g, who, passTurn());
};

function hard(nPlayers: number, o: Parameters<typeof table>[1] = {}): GameState {
  const g = table(nPlayers, o);
  const fresh = createGame(g.players.map((p) => p.id), { rng: seeded(9), mode: 'hardcore' });
  g.mode = 'hardcore';
  g.hc = fresh.hc;
  return g;
}
const hand = (g: GameState, i: number) => g.players[i]!.hand;

describe('Hardcore: ROUBAR', () => {
  it('só existe no modo hardcore', () => {
    const g = table(3);
    expectFail(applyAction(g, 'p0', arm()), 'INVALID_STEAL');
  });

  it('apertar ROUBAR faz um trejeito público e não revela roubo', () => {
    const g = hard(3);
    const ev = ok(applyAction(g, 'p0', arm()));
    assert.ok(ev.some((e) => e.type === 'fidget'));
    const v = getPlayerView(g, 'p1')!;
    assert.equal(v.hc!.armed, false);
    assert.equal(getPlayerView(g, 'p0')!.hc!.armed, true);
    expectFail(applyAction(g, 'p0', arm()), 'INVALID_STEAL');
  });

  it('com ROUBAR, carta que vale joga normalmente (despiste, sem roubo)', () => {
    const c = num('yellow', 7);
    const g = hard(3, { hands: { 0: [c, ...filler(2)] } });
    ok(applyAction(g, 'p0', arm()));
    ok(applyAction(g, 'p0', stealPlay([c.id])));
    assert.equal(g.hc!.thefts.length, 0);
    assert.equal(topCard(g).id, c.id);
  });

  it('sem ROUBAR ativo não dá para jogar errado', () => {
    const bad = num('red', 2);
    const g = hard(3, { hands: { 0: [bad, ...filler(2)] } });
    expectFail(applyAction(g, 'p0', stealPlay([bad.id])), 'INVALID_STEAL');
  });
});

describe('Hardcore: jogar carta errada', () => {
  it('várias cartas, ordem livre, efeitos valem; vira sucesso na próxima vez do ladrão', () => {
    const a = num('blue', 3);
    const b = num('yellow', 4);
    const r = rev('red');
    const g = hard(3, { top: num('green', 9), hands: { 0: [a, b, r, ...filler(2)] } });
    const total = countCards(g);
    ok(applyAction(g, 'p0', arm()));
    ok(applyAction(g, 'p0', stealPlay([a.id, b.id, r.id])));
    assert.equal(topCard(g).id, r.id);
    assert.equal(g.activeColor, 'red');
    assert.equal(g.direction, -1, 'o inversor valeu');
    assert.equal(g.hc!.thefts[0]!.kind, 'wrong_card');
    assert.equal(g.hc!.thefts[0]!.status, 'pending');
    assert.equal(countCards(g), total);
    // a vez dá a volta até p0 sem denúncia
    assert.equal(g.players[g.currentIndex]!.id, 'p2');
    ok(drawThenPass(g, 'p2'));
    ok(drawThenPass(g, 'p1'));
    assert.equal(g.players[g.currentIndex]!.id, 'p0');
    assert.equal(g.hc!.thefts[0]!.status, 'success');
  });

  it('+2 roubado cria compra acumulada; coringa roubado exige a cor', () => {
    const x = d2('red');
    const g = hard(3, { top: num('green', 9), hands: { 0: [x, ...filler(2)] } });
    ok(applyAction(g, 'p0', arm()));
    ok(applyAction(g, 'p0', stealPlay([x.id])));
    assert.equal(g.pending!.total, 2);
    assert.equal(g.pendingTop!.id, x.id);

    const wd = w4();
    const g2 = hard(3, { top: num('green', 9), hands: { 0: [wd, ...filler(2)] } });
    // +4 é jogável sobre qualquer carta, então vira jogada legítima: exige cor como sempre
    ok(applyAction(g2, 'p0', arm()));
    expectFail(applyAction(g2, 'p0', stealPlay([wd.id])), 'COLOR_REQUIRED');
  });

  it('denúncia certa: carta volta, o ladrão compra 2 e pode jogar de novo; topo desfeito', () => {
    const bad = num('red', 2);
    const top = num('green', 9);
    const g = hard(3, { top, hands: { 0: [bad, ...filler(3)] } });
    ok(applyAction(g, 'p0', arm()));
    ok(applyAction(g, 'p0', stealPlay([bad.id])));
    const total = countCards(g);
    ok(applyAction(g, 'p1', accuse('p0', 'wrong_card')));
    assert.ok(hand(g, 0).some((c) => c.id === bad.id));
    assert.equal(hand(g, 0).length, 6, '3 na mão + carta devolvida + 2 da penalidade');
    assert.equal(topCard(g).id, top.id);
    assert.equal(g.activeColor, 'green');
    assert.equal(g.hc!.thefts[0]!.status, 'caught');
    assert.equal(countCards(g), total);
  });

  it('denúncia errada (tipo trocado) faz quem denunciou comprar 2', () => {
    const bad = num('red', 2);
    const g = hard(3, { top: num('green', 9), hands: { 0: [bad, ...filler(3)] } });
    ok(applyAction(g, 'p0', arm()));
    ok(applyAction(g, 'p0', stealPlay([bad.id])));
    const before = hand(g, 1).length;
    ok(applyAction(g, 'p1', accuse('p0', 'hide')));
    assert.equal(hand(g, 1).length, before + 2);
    assert.equal(g.hc!.thefts[0]!.status, 'pending', 'o roubo continua denunciável');
    ok(applyAction(g, 'p2', accuse('p0', 'wrong_card')));
    assert.equal(g.hc!.thefts[0]!.status, 'caught');
  });

  it('denunciar quem não roubou: quem denunciou compra 2', () => {
    const g = hard(3);
    const before = hand(g, 2).length;
    ok(applyAction(g, 'p2', accuse('p0', 'wrong_card')));
    assert.equal(hand(g, 2).length, before + 2);
  });

  it('depois do prazo (vez do ladrão) não dá mais para pegar', () => {
    const bad = num('red', 2);
    const g = hard(3, { top: num('green', 9), hands: { 0: [bad, ...filler(3)] } });
    ok(applyAction(g, 'p0', arm()));
    ok(applyAction(g, 'p0', stealPlay([bad.id])));
    ok(drawThenPass(g, 'p1'));
    ok(drawThenPass(g, 'p2'));
    const before = hand(g, 1).length;
    ok(applyAction(g, 'p1', accuse('p0', 'wrong_card')));
    assert.equal(hand(g, 1).length, before + 2, 'tarde demais: denúncia errada');
  });
});

describe('Hardcore: esconder carta', () => {
  it('a carta sai da mão, não conta e aparece só para o dono; sucesso aparece no relatório', () => {
    const c = num('blue', 5);
    const g = hard(3, { hands: { 0: [c, ...filler(2)] } });
    const total = countCards(g);
    ok(applyAction(g, 'p0', arm()));
    const ev = ok(applyAction(g, 'p0', hide([c.id])));
    assert.ok(ev.some((e) => e.type === 'fidget' && e.kind === 'hide'));
    assert.equal(hand(g, 0).length, 2);
    assert.deepEqual(getPlayerView(g, 'p0')!.hc!.stash.map((x) => x.id), [c.id]);
    assert.deepEqual(getPlayerView(g, 'p1')!.hc!.stash, []);
    assert.equal(countCards(g), total);
  });

  it('pego: a carta volta e ele compra 2', () => {
    const c = num('blue', 5);
    const g = hard(3, { hands: { 0: [c, ...filler(3)] } });
    ok(applyAction(g, 'p0', arm()));
    ok(applyAction(g, 'p0', hide([c.id])));
    ok(applyAction(g, 'p1', accuse('p0', 'hide')));
    assert.equal(hand(g, 0).length, 3 + 1 + 2);
    assert.equal(g.hc!.stash['p0']!.length, 0);
  });

  it('esconder tudo zera a mão e vence; denúncia na tela de vitória desfaz tudo', () => {
    const a = num('blue', 5);
    const g = hard(3, { hands: { 0: [a] } });
    ok(applyAction(g, 'p0', arm()));
    ok(applyAction(g, 'p0', hide([a.id])));
    // janela de UNO (0 cartas): o dono aperta UNO para fechar
    ok(applyAction(g, 'p0', { type: 'uno', actionId: id() }));
    assert.equal(g.phase, 'finished');
    assert.equal(g.winnerId, 'p0');
    assert.equal(getPlayerView(g, 'p1')!.hc!.report!.length, 1);
    assert.equal(getPlayerView(g, 'p1')!.hc!.report![0]!.kind, 'hide');
    ok(applyAction(g, 'p1', accuse('p0', 'hide')));
    assert.equal(g.phase, 'playing');
    assert.equal(g.winnerId, null);
    assert.equal(hand(g, 0).length, 1 + 2);
  });

  it('denúncia errada na tela de vitória só custa 2 cartas', () => {
    const a = num('blue', 5);
    const g = hard(3, { hands: { 0: [a] } });
    ok(applyAction(g, 'p0', arm()));
    ok(applyAction(g, 'p0', hide([a.id])));
    ok(applyAction(g, 'p0', { type: 'uno', actionId: id() }));
    assert.equal(g.phase, 'finished');
    ok(applyAction(g, 'p1', accuse('p2', 'wrong_card')));
    assert.equal(g.phase, 'finished');
  });
});

describe('Hardcore: passar carta', () => {
  it('fluxo completo: oferta, aceite, envio, devolução', () => {
    const c = w4();
    const g = hard(3, { hands: { 0: [c, ...filler(2)], 1: [num('red', 1)] } });
    ok(applyAction(g, 'p0', arm()));
    ok(applyAction(g, 'p0', offer('p1')));
    assert.equal(getPlayerView(g, 'p1')!.hc!.incomingOffer!.fromId, 'p0');
    assert.equal(getPlayerView(g, 'p2')!.hc!.incomingOffer, null);
    expectFail(applyAction(g, 'p0', send(c.id)), 'INVALID_STEAL'); // ainda não aceitou
    expectFail(applyAction(g, 'p2', answer(true)), 'INVALID_STEAL');
    ok(applyAction(g, 'p1', answer(true)));
    ok(applyAction(g, 'p0', send(c.id)));
    assert.equal(hand(g, 1).length, 2);
    assert.equal(getPlayerView(g, 'p1')!.hc!.giveBack!.card.id, c.id);
    ok(applyAction(g, 'p1', giveBack()));
    assert.equal(hand(g, 1).length, 1);
    assert.ok(hand(g, 0).some((x) => x.id === c.id));
    assert.equal(g.hc!.thefts.at(-1)!.status, 'returned');
  });

  it('o escolhido denuncia: o ladrão compra 2 e nada é passado', () => {
    const g = hard(3);
    ok(applyAction(g, 'p0', arm()));
    ok(applyAction(g, 'p0', offer('p1')));
    const before = hand(g, 0).length;
    ok(applyAction(g, 'p1', answer(false)));
    assert.equal(hand(g, 0).length, before + 2);
    assert.equal(g.hc!.offer, null);
  });

  it('denúncia por terceiros: só o acusado compra 2; os dois podem ser acusados', () => {
    const c = num('red', 1);
    const g = hard(4, { hands: { 0: [c, ...filler(2)] } });
    ok(applyAction(g, 'p0', arm()));
    ok(applyAction(g, 'p0', offer('p1')));
    ok(applyAction(g, 'p1', answer(true)));
    ok(applyAction(g, 'p0', send(c.id)));
    const h2 = hand(g, 2).length;
    ok(applyAction(g, 'p2', accuse('p1', 'pass')));
    assert.equal(hand(g, 1).length, 3 + 1 - 1 + 2, 'recebeu 1, perdeu a carta devolvida e comprou 2');
    assert.ok(hand(g, 0).some((x) => x.id === c.id), 'a carta voltou ao ladrão');
    assert.equal(hand(g, 2).length, h2);
    const h0 = hand(g, 0).length;
    ok(applyAction(g, 'p3', accuse('p0', 'pass')));
    assert.equal(hand(g, 0).length, h0 + 2);
    // acusar de novo o mesmo já pego: erro do denunciante
    const h3 = hand(g, 3).length;
    ok(applyAction(g, 'p3', accuse('p0', 'pass')));
    assert.equal(hand(g, 3).length, h3 + 2);
  });

  it('o total de cartas nunca muda', () => {
    const c = num('red', 1);
    const g = hard(3, { hands: { 0: [c, ...filler(2)] } });
    const total = countCards(g);
    ok(applyAction(g, 'p0', arm()));
    ok(applyAction(g, 'p0', offer('p1')));
    ok(applyAction(g, 'p1', answer(true)));
    ok(applyAction(g, 'p0', send(c.id)));
    assert.equal(countCards(g), total);
  });
});
