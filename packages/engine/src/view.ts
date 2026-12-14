import type { GameView, HardcoreView } from '@boteco/shared';
import { hardcoreReport } from './hardcore.ts';
import { currentPlayer, isFrozen, playableCards, topCard } from './game.ts';
import type { GameState } from './game.ts';

export interface ViewOptions {
  /** Tempo restante (ms) de uma janela de UNO. O relógio é do servidor; o motor não tem. */
  unoMsLeft?: (windowId: number) => number;
  /** Tempo restante (ms) de uma oferta de passar carta ou da janela de devolver (modo Hardcore). */
  hcMsLeft?: (id: number) => number;
}

/**
 * Visão de UM jogador: dados públicos + a própria mão.
 * Não inclui as mãos dos outros nem o conteúdo/ordem do monte de compra.
 */
export function getPlayerView(
  state: GameState,
  playerId: string,
  options: ViewOptions = {},
): GameView | null {
  const index = state.players.findIndex((p) => p.id === playerId);
  if (index < 0) return null;
  const me = state.players[index]!;

  const frozen = isFrozen(state);
  const myTurn = state.phase === 'playing' && index === state.currentIndex;
  const playable = myTurn ? playableCards(state, index).map((c) => c.id) : [];

  return {
    you: me.id,
    phase: state.phase,
    players: state.players.map((p) => ({ id: p.id, handCount: p.hand.length })),
    currentPlayerId: currentPlayer(state).id,
    direction: state.direction,
    topCard: topCard(state),
    activeColor: state.activeColor,
    drawPileCount: state.drawPile.length,
    discardCount: state.discardPile.length,
    hand: [...me.hand],
    playableCardIds: playable,
    canDraw: myTurn && !frozen && !state.hasDrawn,
    canPass: myTurn && !frozen && state.pending === null && state.hasDrawn,
    hasDrawn: myTurn && state.hasDrawn,
    discardHistory: [...state.discardPile],
    lastPlay: state.lastPlay ? { ...state.lastPlay } : null,
    lastReport: state.lastReport ? { ...state.lastReport } : null,
    pending: state.pending ? { total: state.pending.total, senderId: state.pending.senderId } : null,
    unoWindows: state.unoWindows.map((w) => ({
      playerId: w.playerId,
      msLeft: options.unoMsLeft?.(w.id) ?? 0,
    })),
    frozen,
    winnerId: state.winnerId,
    turn: state.turn,
    mode: state.mode,
    hc: hardcoreViewOf(state, me.id, options),
  };
}

/** O que o modo Hardcore mostra a UM jogador: o que é dele (esconderijo, ofertas) e o que é público. */
function hardcoreViewOf(state: GameState, playerId: string, options: ViewOptions): HardcoreView | null {
  const hc = state.hc;
  if (!hc) return null;
  const left = (id: number): number => options.hcMsLeft?.(id) ?? 0;
  const o = hc.offer;
  const g = hc.giveBack;
  return {
    armed: hc.armed.includes(playerId),
    stash: [...(hc.stash[playerId] ?? [])],
    incomingOffer: o && o.toId === playerId && o.stage === 'asking' ? { fromId: o.thiefId, msLeft: left(o.id) } : null,
    outgoingOffer: o && o.thiefId === playerId ? { toId: o.toId, stage: o.stage, msLeft: left(o.id) } : null,
    giveBack: g && g.toId === playerId ? { fromId: g.fromId, card: g.card, msLeft: left(g.id) } : null,
    lastFidget: hc.lastFidget ? { ...hc.lastFidget } : null,
    lastAccusation: hc.lastAccusation ? { ...hc.lastAccusation } : null,
    report: state.phase === 'finished' ? hardcoreReport(state) : null,
  };
}
