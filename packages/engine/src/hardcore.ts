import { COLORS, HARDCORE_PENALTY, evaluatePlay, isWildKind } from '@boteco/shared';
import type { Card, Color, FidgetKind, GameAction, HardcoreReportItem, StealKind } from '@boteco/shared';
import { secureRng } from './cards.ts';
import type { Rng } from './cards.ts';
import {
  afterHandShrank,
  confirmWin,
  contextOf,
  doPlay,
  drawCards,
  isFrozen,
  moveTurn,
  topCard,
} from './game.ts';
import type { ActionResult, GameEvent, GameState } from './game.ts';

/**
 * Modo Hardcore do UNO ("Regras do Bar"): roubos e denúncias de roubo.
 *
 * Tudo aqui é regra pura sobre o mesmo `GameState` do UNO normal (`state.hc` é null no modo normal).
 * Três roubos:
 *  - `wrong_card`: com ROUBAR ativo, jogar carta(s) que não valem, na ordem que quiser (efeitos valem);
 *  - `hide`: com ROUBAR ativo, esconder cartas da mão ("na bunda") até o fim da partida;
 *  - `pass`: com ROUBAR ativo, passar uma carta para outro jogador (que aceita sem saber qual, ou denuncia).
 * Quem é denunciado corretamente compra 2 e a carta volta à mão dele; denúncia errada: quem denunciou compra 2.
 * Os outros têm até o PRÓXIMO turno do ladrão para denunciar; depois disso o roubo conta como sucesso.
 */

export interface Theft {
  id: number;
  thiefId: string;
  kind: StealKind;
  /** Cartas jogadas, escondidas ou passadas. */
  cards: Card[];
  /** Topo da mesa que a jogada enganou (só carta errada). */
  against: Card | null;
  /** Cor ativa antes da jogada (para desfazer o topo se for pego com a carta ainda no topo). */
  colorBefore: Color | null;
  /** Quem recebeu a carta (só passar). */
  partnerId: string | null;
  /** `pending` = ainda dá para denunciar; `success` = passou o prazo; `caught` = pego; `returned` = o receptor devolveu. */
  status: 'pending' | 'success' | 'caught' | 'returned';
  /** Quem já foi pego por este roubo (no "passar" podem ser os dois). */
  caughtIds: string[];
  /** `state.turn` quando aconteceu: o prazo só vence em um turno posterior do ladrão. */
  createdTurn: number;
}

export interface HcOffer {
  id: number;
  thiefId: string;
  toId: string;
  stage: 'asking' | 'choosing';
}

export interface HcGiveBack {
  id: number;
  theftId: number;
  fromId: string;
  toId: string;
  card: Card;
}

export interface HcState {
  armed: string[];
  /** Cartas escondidas por jogador (fora da mão; não valem para vencer). */
  stash: Record<string, Card[]>;
  thefts: Theft[];
  nextId: number;
  offer: HcOffer | null;
  giveBack: HcGiveBack | null;
  lastFidget: { playerId: string; kind: FidgetKind; seq: number } | null;
  lastAccusation: { accuserId: string; targetId: string; claim: StealKind; correct: boolean; seq: number } | null;
}

export function newHardcore(playerIds: readonly string[]): HcState {
  const stash: Record<string, Card[]> = {};
  for (const id of playerIds) stash[id] = [];
  return { armed: [], stash, thefts: [], nextId: 1, offer: null, giveBack: null, lastFidget: null, lastAccusation: null };
}

const err = (message: string): ActionResult => ({ ok: false, code: 'INVALID_STEAL', message });

/** Quantas cartas estão no esconderijo de todos (para conferir o total de cartas). */
export function stashedCount(state: GameState): number {
  if (!state.hc) return 0;
  return Object.values(state.hc.stash).reduce((n, list) => n + list.length, 0);
}

// ------------------------------------------------------------------ despacho

export function applyHardcoreAction(state: GameState, playerId: string, action: GameAction, rng: Rng = secureRng): ActionResult {
  const hc = state.hc;
  if (!hc) return err('Este não é o modo Hardcore.');
  const index = state.players.findIndex((p) => p.id === playerId);
  switch (action.type) {
    case 'steal_arm':
      return arm(state, hc, playerId, rng);
    case 'steal_disarm':
      hc.armed = hc.armed.filter((id) => id !== playerId);
      return { ok: true, events: [] };
    case 'steal_play':
      return stealPlay(state, hc, index, action.cardIds, action.chosenColors);
    case 'hide':
      return hide(state, hc, index, action.cardIds);
    case 'offer':
      return offer(state, hc, playerId, action.toId);
    case 'offer_cancel':
      return cancelOffer(state, hc, playerId);
    case 'offer_answer':
      return answerOffer(state, hc, playerId, action.accept, rng);
    case 'offer_send':
      return sendOffer(state, hc, playerId, action.cardId);
    case 'give_back':
      return giveBack(state, hc, playerId);
    case 'accuse':
      return accuse(state, hc, playerId, action.targetId, action.claim, rng);
    default:
      return err('Ação desconhecida.');
  }
}

// ------------------------------------------------------------------ ROUBAR

function arm(state: GameState, hc: HcState, playerId: string, rng: Rng): ActionResult {
  if (hc.armed.includes(playerId)) return err('ROUBAR já está ativo.');
  hc.armed.push(playerId);
  // Trejeito de despiste: pensar, coçar a cabeça, olhar para os lados ou (pouco) nada.
  const r = rng();
  const kind: FidgetKind = r < 0.28 ? 'think' : r < 0.56 ? 'scratch' : r < 0.84 ? 'look' : 'none';
  hc.lastFidget = { playerId, kind, seq: (hc.lastFidget?.seq ?? 0) + 1 };
  return { ok: true, events: [{ type: 'fidget', playerId, kind }] };
}

function record(state: GameState, hc: HcState, t: Omit<Theft, 'id' | 'status' | 'caughtIds' | 'createdTurn'>): Theft {
  const theft: Theft = { ...t, id: hc.nextId++, status: 'pending', caughtIds: [], createdTurn: state.turn };
  hc.thefts.push(theft);
  return theft;
}

function stealPlay(state: GameState, hc: HcState, index: number, cardIds: unknown, chosenColors: unknown): ActionResult {
  const player = state.players[index]!;
  if (!hc.armed.includes(player.id)) return err('Aperte ROUBAR antes.');
  if (index !== state.currentIndex) return { ok: false, code: 'NOT_YOUR_TURN', message: 'Não é a sua vez.' };
  if (isFrozen(state)) return { ok: false, code: 'UNO_WINDOW', message: 'Aguarde: a denúncia de UNO está em andamento.' };
  if (!Array.isArray(cardIds) || cardIds.length === 0 || cardIds.length > 16 || !cardIds.every((id) => typeof id === 'string')) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Selecione uma carta.' };
  }
  if (new Set(cardIds).size !== cardIds.length) return { ok: false, code: 'INVALID_PLAY', message: 'A mesma carta foi selecionada mais de uma vez.' };
  const cards: Card[] = [];
  for (const id of cardIds as string[]) {
    const c = player.hand.find((x) => x.id === id);
    if (!c) return { ok: false, code: 'CARD_NOT_IN_HAND', message: 'Essa carta não está na sua mão.' };
    cards.push(c);
  }

  // Jogada que vale de verdade: segue o fluxo normal (o ROUBAR foi só despiste).
  const legal = evaluatePlay(contextOf(state), cards, (chosenColors as unknown[] | undefined) ?? []);
  if (legal.ok) {
    hc.armed = hc.armed.filter((id) => id !== player.id);
    return doPlay(state, index, cardIds, chosenColors);
  }
  if (state.pending) return err('Com compra acumulada não dá para roubar: responda com uma carta permitida ou compre.');

  // Cores dos coringas, na ordem das cartas.
  const wilds = cards.filter((c) => isWildKind(c.kind)).length;
  const colors = (chosenColors as unknown[] | undefined) ?? [];
  if (colors.length < wilds) return { ok: false, code: 'COLOR_REQUIRED', message: 'Escolha a cor de cada coringa.' };
  if (colors.length > wilds || !colors.every((c) => (COLORS as readonly unknown[]).includes(c))) {
    return { ok: false, code: 'INVALID_COLOR', message: 'Cor inválida.' };
  }

  // --- validado: aplica cada carta em ordem (os efeitos valem) ---
  const events: GameEvent[] = [];
  const against = topCard(state);
  const colorBefore = state.activeColor;
  hc.armed = hc.armed.filter((id) => id !== player.id);
  const alreadyDeclared = state.unoDeclared.includes(player.id);
  state.unoDeclared = state.unoDeclared.filter((id) => id !== player.id);

  let color: Color = state.activeColor;
  let direction = state.direction;
  let steps = 1;
  let penalty = 0;
  let k = 0;
  for (const c of cards) {
    if (isWildKind(c.kind)) color = colors[k++] as Color;
    else color = c.color!;
    if (c.kind === 'skip') steps += 1;
    else if (c.kind === 'reverse') direction = direction === 1 ? -1 : 1;
    else if (c.kind === 'draw2') penalty += 2;
    else if (c.kind === 'wild4') penalty += 4;
  }

  player.hand = player.hand.filter((c) => !cardIds.includes(c.id));
  state.discardPile.push(...cards);
  state.activeColor = color;
  state.hasDrawn = false;
  state.unoWindows = state.unoWindows.filter((w) => w.playerId !== player.id);
  state.lastPlay = { playerId: player.id, count: cards.length, seq: (state.lastPlay?.seq ?? 0) + 1 };
  events.push({ type: 'played', playerId: player.id, cards, chosenColor: cards[0]!.color === null ? color : null });
  record(state, hc, { thiefId: player.id, kind: 'wrong_card', cards, against, colorBefore, partnerId: null });
  if (direction !== state.direction) {
    state.direction = direction;
    events.push({ type: 'direction', direction });
  }
  if (penalty > 0) {
    state.pending = { total: penalty, senderId: player.id };
    state.pendingTop = cards[cards.length - 1]!;
  }
  moveTurn(state, steps, events);
  afterHandShrank(state, player.id, alreadyDeclared, events);
  return { ok: true, events };
}

function hide(state: GameState, hc: HcState, index: number, cardIds: unknown): ActionResult {
  const player = state.players[index]!;
  if (!hc.armed.includes(player.id)) return err('Aperte ROUBAR antes.');
  if (!Array.isArray(cardIds) || cardIds.length === 0 || cardIds.length > 16 || !cardIds.every((id) => typeof id === 'string')) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Selecione as cartas a esconder.' };
  }
  if (new Set(cardIds).size !== cardIds.length) return err('Carta repetida.');
  const cards: Card[] = [];
  for (const id of cardIds as string[]) {
    const c = player.hand.find((x) => x.id === id);
    if (!c) return { ok: false, code: 'CARD_NOT_IN_HAND', message: 'Essa carta não está na sua mão.' };
    cards.push(c);
  }
  hc.armed = hc.armed.filter((id) => id !== player.id);
  const alreadyDeclared = state.unoDeclared.includes(player.id);
  player.hand = player.hand.filter((c) => !cardIds.includes(c.id));
  (hc.stash[player.id] ??= []).push(...cards);
  record(state, hc, { thiefId: player.id, kind: 'hide', cards, against: null, colorBefore: null, partnerId: null });
  // Movimento rápido e discreto da mão (público, mas fácil de deixar passar).
  hc.lastFidget = { playerId: player.id, kind: 'hide', seq: (hc.lastFidget?.seq ?? 0) + 1 };
  const events: GameEvent[] = [{ type: 'fidget', playerId: player.id, kind: 'hide' }];
  afterHandShrank(state, player.id, alreadyDeclared, events);
  confirmWin(state, events);
  return { ok: true, events };
}

// ------------------------------------------------------------------ passar carta

function offer(state: GameState, hc: HcState, playerId: string, toId: unknown): ActionResult {
  if (!hc.armed.includes(playerId)) return err('Aperte ROUBAR antes.');
  if (typeof toId !== 'string' || toId === playerId || !state.players.some((p) => p.id === toId)) return err('Escolha outro jogador.');
  if (hc.offer) return err('Já há uma carta sendo passada: aguarde.');
  const me = state.players.find((p) => p.id === playerId)!;
  if (me.hand.length === 0) return err('Você não tem cartas.');
  hc.armed = hc.armed.filter((id) => id !== playerId);
  hc.offer = { id: hc.nextId++, thiefId: playerId, toId, stage: 'asking' };
  return { ok: true, events: [{ type: 'offer_made', toId }] };
}

function cancelOffer(state: GameState, hc: HcState, playerId: string): ActionResult {
  if (!hc.offer || hc.offer.thiefId !== playerId) return err('Não há carta sendo passada por você.');
  hc.offer = null;
  return { ok: true, events: [] };
}

/** O servidor chama quando o prazo da oferta acaba: some sem punição. */
export function expireOffer(state: GameState, offerId: number): void {
  if (state.hc?.offer?.id === offerId) state.hc.offer = null;
}

function answerOffer(state: GameState, hc: HcState, playerId: string, accept: unknown, rng: Rng): ActionResult {
  const o = hc.offer;
  if (!o || o.toId !== playerId || o.stage !== 'asking') return err('Ninguém está tentando passar uma carta para você.');
  if (accept === true) {
    o.stage = 'choosing';
    return { ok: true, events: [] };
  }
  // Recusou = denunciou: o ladrão foi pego antes de passar a carta e compra 2.
  hc.offer = null;
  const thiefIndex = state.players.findIndex((p) => p.id === o.thiefId);
  const events: GameEvent[] = [];
  if (thiefIndex >= 0) {
    const theft = record(state, hc, { thiefId: o.thiefId, kind: 'pass', cards: [], against: null, colorBefore: null, partnerId: playerId });
    theft.status = 'caught';
    theft.caughtIds.push(o.thiefId);
    const drawn = drawCards(state, thiefIndex, HARDCORE_PENALTY, rng, events);
    events.push({ type: 'drew', playerId: o.thiefId, count: drawn.length });
  }
  hc.lastAccusation = { accuserId: playerId, targetId: o.thiefId, claim: 'pass', correct: true, seq: (hc.lastAccusation?.seq ?? 0) + 1 };
  confirmWin(state, events);
  return { ok: true, events };
}

function sendOffer(state: GameState, hc: HcState, playerId: string, cardId: unknown): ActionResult {
  const o = hc.offer;
  if (!o || o.thiefId !== playerId || o.stage !== 'choosing') return err('A outra pessoa ainda não aceitou a carta.');
  const from = state.players.find((p) => p.id === playerId)!;
  const to = state.players.find((p) => p.id === o.toId);
  const card = typeof cardId === 'string' ? from.hand.find((c) => c.id === cardId) : undefined;
  if (!card || !to) return { ok: false, code: 'CARD_NOT_IN_HAND', message: 'Essa carta não está na sua mão.' };
  const alreadyDeclared = state.unoDeclared.includes(from.id);
  const toDeclared = state.unoDeclared.includes(to.id);
  void toDeclared;
  from.hand = from.hand.filter((c) => c.id !== card.id);
  to.hand.push(card);
  // quem ganhou carta deixa de ser denunciável por UNO
  state.unoDeclared = state.unoDeclared.filter((id) => id !== to.id);
  state.unoWindows = state.unoWindows.filter((w) => w.playerId !== to.id);
  hc.offer = null;
  const theft = record(state, hc, { thiefId: from.id, kind: 'pass', cards: [card], against: null, colorBefore: null, partnerId: to.id });
  hc.giveBack = { id: hc.nextId++, theftId: theft.id, fromId: from.id, toId: to.id, card };
  const events: GameEvent[] = [];
  afterHandShrank(state, from.id, alreadyDeclared, events);
  confirmWin(state, events);
  return { ok: true, events };
}

function giveBack(state: GameState, hc: HcState, playerId: string): ActionResult {
  const g = hc.giveBack;
  if (!g || g.toId !== playerId) return err('Não há carta para devolver.');
  const to = state.players.find((p) => p.id === g.toId);
  const from = state.players.find((p) => p.id === g.fromId);
  hc.giveBack = null;
  const theft = hc.thefts.find((t) => t.id === g.theftId);
  if (!to || !from || !to.hand.some((c) => c.id === g.card.id)) return { ok: true, events: [] };
  const toDeclared = state.unoDeclared.includes(to.id);
  to.hand = to.hand.filter((c) => c.id !== g.card.id);
  from.hand.push(g.card);
  state.unoDeclared = state.unoDeclared.filter((id) => id !== from.id);
  state.unoWindows = state.unoWindows.filter((w) => w.playerId !== from.id);
  state.winnerQueue = state.winnerQueue.filter((id) => id !== from.id);
  if (theft && theft.status === 'pending') theft.status = 'returned';
  const events: GameEvent[] = [];
  afterHandShrank(state, to.id, toDeclared, events);
  confirmWin(state, events);
  return { ok: true, events };
}

/** O servidor chama quando o prazo de devolver acaba. */
export function expireGiveBack(state: GameState, id: number): void {
  if (state.hc?.giveBack?.id === id) state.hc.giveBack = null;
}

// ------------------------------------------------------------------ denúncia

/** Acha uma carta em qualquer lugar (descarte, monte, mão ou esconderijo) e a tira de lá. */
function takeCard(state: GameState, hc: HcState, id: string): Card | null {
  let i = state.discardPile.findIndex((c) => c.id === id);
  if (i >= 0) return state.discardPile.splice(i, 1)[0]!;
  i = state.drawPile.findIndex((c) => c.id === id);
  if (i >= 0) return state.drawPile.splice(i, 1)[0]!;
  for (const p of state.players) {
    i = p.hand.findIndex((c) => c.id === id);
    if (i >= 0) return p.hand.splice(i, 1)[0]!;
  }
  for (const list of Object.values(hc.stash)) {
    i = list.findIndex((c) => c.id === id);
    if (i >= 0) return list.splice(i, 1)[0]!;
  }
  return null;
}

function accuse(state: GameState, hc: HcState, accuserId: string, targetId: unknown, claim: unknown, rng: Rng): ActionResult {
  if (typeof targetId !== 'string' || targetId === accuserId || !state.players.some((p) => p.id === targetId)) {
    return { ok: false, code: 'INVALID_REPORT', message: 'Escolha outro jogador para denunciar.' };
  }
  if (claim !== 'wrong_card' && claim !== 'hide' && claim !== 'pass') {
    return { ok: false, code: 'INVALID_REPORT', message: 'Escolha o tipo de roubo.' };
  }
  const kind = claim as StealKind;
  const events: GameEvent[] = [];

  // Recusar a oferta de passar carta é o mesmo que denunciar quem a ofereceu.
  if (kind === 'pass' && hc.offer && hc.offer.toId === accuserId && hc.offer.thiefId === targetId && hc.offer.stage === 'asking') {
    return answerOffer(state, hc, accuserId, false, rng);
  }

  const theft = hc.thefts.find((t) => {
    if (t.kind !== kind || t.caughtIds.includes(targetId)) return false;
    if (kind === 'pass') {
      return (t.status === 'pending' || t.status === 'caught') && (t.thiefId === targetId || t.partnerId === targetId) && t.cards.length > 0;
    }
    return t.status === 'pending' && t.thiefId === targetId;
  });

  const targetIndex = state.players.findIndex((p) => p.id === targetId);
  let correct = false;
  if (theft) {
    correct = true;
    theft.caughtIds.push(targetId);
    if (theft.status === 'pending') theft.status = 'caught';
    const thief = state.players.find((p) => p.id === theft.thiefId)!;
    if (theft.caughtIds.length === 1) {
      // A carta (ou cartas) volta à mão de quem roubou.
      if (kind === 'wrong_card') {
        const wasTop = theft.cards.some((c) => state.discardPile[state.discardPile.length - 1]?.id === c.id);
        for (const c of theft.cards) {
          const back = takeCard(state, hc, c.id);
          if (back) thief.hand.push(back);
        }
        if (wasTop && theft.colorBefore) state.activeColor = theft.colorBefore;
        if (state.discardPile.length === 0) state.discardPile.push(theft.against!); // defesa: nunca deixa a mesa sem topo
      } else if (kind === 'hide') {
        const list = hc.stash[thief.id] ?? [];
        for (const c of theft.cards) {
          const i = list.findIndex((x) => x.id === c.id);
          if (i >= 0) thief.hand.push(list.splice(i, 1)[0]!);
        }
      } else {
        for (const c of theft.cards) {
          const holder = state.players.find((p) => p.hand.some((x) => x.id === c.id));
          const holderDeclared = holder ? state.unoDeclared.includes(holder.id) : false;
          const back = takeCard(state, hc, c.id);
          if (back) thief.hand.push(back);
          if (holder && holder.id !== thief.id) afterHandShrank(state, holder.id, holderDeclared, events);
        }
        if (hc.giveBack?.theftId === theft.id) hc.giveBack = null;
      }
      state.unoDeclared = state.unoDeclared.filter((id) => id !== thief.id);
      state.unoWindows = state.unoWindows.filter((w) => w.playerId !== thief.id);
      state.winnerQueue = state.winnerQueue.filter((id) => id !== thief.id || thief.hand.length === 0);
    }
    const drawn = drawCards(state, targetIndex, HARDCORE_PENALTY, rng, events);
    events.push({ type: 'drew', playerId: targetId, count: drawn.length });
    // Denúncia certa depois do fim: a partida volta ao estado anterior.
    if (state.phase === 'finished') {
      state.phase = 'playing';
      state.winnerId = null;
      state.hasDrawn = false;
      events.push({ type: 'resumed' });
    }
  } else {
    // Denúncia errada (tipo errado, pessoa errada ou nada a denunciar): quem denunciou compra 2.
    const accuserIndex = state.players.findIndex((p) => p.id === accuserId);
    const drawn = drawCards(state, accuserIndex, HARDCORE_PENALTY, rng, events);
    events.push({ type: 'drew', playerId: accuserId, count: drawn.length });
  }
  hc.lastAccusation = { accuserId, targetId, claim: kind, correct, seq: (hc.lastAccusation?.seq ?? 0) + 1 };
  events.push({ type: 'accusation', accuserId, targetId, claim: kind, correct });
  confirmWin(state, events);
  return { ok: true, events };
}

// ------------------------------------------------------------------ prazo e relatório

/** Chamado quando a vez de `playerId` começa: os roubos dele que ninguém denunciou viram sucesso. */
export function onTurnBegan(state: GameState): void {
  const hc = state.hc;
  if (!hc) return;
  const id = state.players[state.currentIndex]?.id;
  for (const t of hc.thefts) {
    if (t.thiefId === id && t.status === 'pending' && t.createdTurn < state.turn) t.status = 'success';
  }
}

/** Todos os roubos que deram certo (e ainda não foram desfeitos), para a tela final. */
export function hardcoreReport(state: GameState): HardcoreReportItem[] {
  if (!state.hc) return [];
  return state.hc.thefts
    .filter((t) => (t.status === 'pending' || t.status === 'success') && t.cards.length > 0)
    .map((t) => ({ thiefId: t.thiefId, kind: t.kind, cards: t.cards, against: t.against, partnerId: t.partnerId }));
}

/** Tira um jogador que saiu: o esconderijo dele volta ao monte (nenhuma carta se perde). */
export function removeFromHardcore(state: GameState, playerId: string): Card[] {
  const hc = state.hc;
  if (!hc) return [];
  const back = hc.stash[playerId] ?? [];
  delete hc.stash[playerId];
  hc.armed = hc.armed.filter((id) => id !== playerId);
  hc.thefts = hc.thefts.filter((t) => t.thiefId !== playerId && t.partnerId !== playerId);
  if (hc.offer && (hc.offer.thiefId === playerId || hc.offer.toId === playerId)) hc.offer = null;
  if (hc.giveBack && (hc.giveBack.fromId === playerId || hc.giveBack.toId === playerId)) hc.giveBack = null;
  return back;
}
