import { CLASSIC_CLOCK, RPS_CHOICES, pieceColor, pieceValue } from '@boteco/shared';
import type {
  ChessAction,
  ChessColor,
  ChessEndReason,
  ChessPiece,
  ChessResult,
  ChessView,
  ErrorCode,
  PromotionPiece,
  RpsChoice,
} from '@boteco/shared';

/**
 * Xadrez com as regras oficiais da FIDE: movimentos de todas as peças, roque, en passant, promoção,
 * xeque, xeque-mate, afogamento, empate por acordo, tripla repetição e 50 lances (reivindicados),
 * 5 repetições e 75 lances (automáticos) e material insuficiente. Sem relógio.
 *
 * Casas: 0 = a1 ... 7 = h1, 56 = a8 ... 63 = h8.
 */

type Board = (ChessPiece | null)[];

interface Castle {
  K: boolean;
  Q: boolean;
  k: boolean;
  q: boolean;
}

export interface Pos {
  board: Board;
  turn: ChessColor;
  castle: Castle;
  /** Casa "en passant" (a casa por onde o peão passou) ou -1. */
  ep: number;
  half: number;
  full: number;
}

export interface ChessMove {
  from: number;
  to: number;
  promotion?: PromotionPiece;
  /** Marcações internas. */
  ep?: boolean;
  castle?: 'K' | 'Q';
  double?: boolean;
}

const file = (s: number): number => s & 7;
const rank = (s: number): number => s >> 3;
const sq = (f: number, r: number): number => r * 8 + f;
const isWhite = (p: ChessPiece): boolean => p === p.toUpperCase();
const lower = (p: ChessPiece): string => p.toLowerCase();

const KNIGHT = [
  [1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2],
] as const;
const KING = [
  [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1],
] as const;
const DIAG = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
const ORTHO = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

// ------------------------------------------------------------------ posição

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function parseFen(fen: string): Pos {
  const [placement, turn, castle, ep, half, full] = fen.trim().split(/\s+/);
  const board: Board = Array.from({ length: 64 }, () => null);
  const rows = (placement ?? '').split('/');
  if (rows.length !== 8) throw new Error('FEN inválido');
  rows.forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else board[sq(f++, 7 - i)] = ch as ChessPiece;
    }
  });
  const c = castle ?? '-';
  return {
    board,
    turn: turn === 'b' ? 'b' : 'w',
    castle: { K: c.includes('K'), Q: c.includes('Q'), k: c.includes('k'), q: c.includes('q') },
    ep: ep && ep !== '-' ? sq('abcdefgh'.indexOf(ep[0]!), Number(ep[1]) - 1) : -1,
    half: Number(half ?? 0),
    full: Number(full ?? 1),
  };
}

export function toFen(pos: Pos): string {
  const rows: string[] = [];
  for (let r = 7; r >= 0; r--) {
    let row = '';
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = pos.board[sq(f, r)];
      if (!p) empty++;
      else {
        if (empty) row += empty;
        empty = 0;
        row += p;
      }
    }
    rows.push(row + (empty ? empty : ''));
  }
  const c = `${pos.castle.K ? 'K' : ''}${pos.castle.Q ? 'Q' : ''}${pos.castle.k ? 'k' : ''}${pos.castle.q ? 'q' : ''}` || '-';
  const ep = pos.ep >= 0 ? `${'abcdefgh'[file(pos.ep)]}${rank(pos.ep) + 1}` : '-';
  return `${rows.join('/')} ${pos.turn} ${c} ${ep} ${pos.half} ${pos.full}`;
}

export const startPosition = (): Pos => parseFen(START_FEN);

// ------------------------------------------------------------------ ataques

/** A casa `target` está atacada por alguma peça da cor `by`? */
export function isAttacked(board: Board, target: number, by: ChessColor): boolean {
  const tf = file(target);
  const tr = rank(target);
  const white = by === 'w';
  // peões: um peão branco em (f, r-1) ataca (f±1, r)
  const pr = white ? tr - 1 : tr + 1;
  if (pr >= 0 && pr < 8) {
    for (const df of [-1, 1]) {
      const f = tf + df;
      if (f >= 0 && f < 8 && board[sq(f, pr)] === (white ? 'P' : 'p')) return true;
    }
  }
  for (const [df, dr] of KNIGHT) {
    const f = tf + df;
    const r = tr + dr;
    if (f >= 0 && f < 8 && r >= 0 && r < 8 && board[sq(f, r)] === (white ? 'N' : 'n')) return true;
  }
  for (const [df, dr] of KING) {
    const f = tf + df;
    const r = tr + dr;
    if (f >= 0 && f < 8 && r >= 0 && r < 8 && board[sq(f, r)] === (white ? 'K' : 'k')) return true;
  }
  for (const [df, dr] of DIAG) {
    let f = tf + df;
    let r = tr + dr;
    while (f >= 0 && f < 8 && r >= 0 && r < 8) {
      const p = board[sq(f, r)];
      if (p) {
        if (isWhite(p) === white && (lower(p) === 'b' || lower(p) === 'q')) return true;
        break;
      }
      f += df;
      r += dr;
    }
  }
  for (const [df, dr] of ORTHO) {
    let f = tf + df;
    let r = tr + dr;
    while (f >= 0 && f < 8 && r >= 0 && r < 8) {
      const p = board[sq(f, r)];
      if (p) {
        if (isWhite(p) === white && (lower(p) === 'r' || lower(p) === 'q')) return true;
        break;
      }
      f += df;
      r += dr;
    }
  }
  return false;
}

const kingSquare = (board: Board, color: ChessColor): number => board.indexOf(color === 'w' ? 'K' : 'k');
const other = (c: ChessColor): ChessColor => (c === 'w' ? 'b' : 'w');

export function inCheck(pos: Pos, color: ChessColor = pos.turn): boolean {
  const k = kingSquare(pos.board, color);
  return k >= 0 && isAttacked(pos.board, k, other(color));
}

// ------------------------------------------------------------------ geração de lances

const PROMOS: PromotionPiece[] = ['q', 'r', 'b', 'n'];

function pseudoMoves(pos: Pos): ChessMove[] {
  const { board, turn } = pos;
  const white = turn === 'w';
  const out: ChessMove[] = [];
  for (let from = 0; from < 64; from++) {
    const piece = board[from];
    if (!piece || isWhite(piece) !== white) continue;
    const f = file(from);
    const r = rank(from);
    const kind = lower(piece);

    if (kind === 'p') {
      const dir = white ? 1 : -1;
      const startRank = white ? 1 : 6;
      const lastRank = white ? 7 : 0;
      const push = (to: number, extra: Partial<ChessMove> = {}): void => {
        if (rank(to) === lastRank) for (const promotion of PROMOS) out.push({ from, to, promotion, ...extra });
        else out.push({ from, to, ...extra });
      };
      const one = sq(f, r + dir);
      if (r + dir >= 0 && r + dir < 8 && !board[one]) {
        push(one);
        if (r === startRank) {
          const two = sq(f, r + 2 * dir);
          if (!board[two]) out.push({ from, to: two, double: true });
        }
      }
      for (const df of [-1, 1]) {
        const nf = f + df;
        const nr = r + dir;
        if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
        const to = sq(nf, nr);
        const target = board[to];
        if (target && isWhite(target) !== white) push(to);
        else if (!target && to === pos.ep) out.push({ from, to, ep: true });
      }
    } else if (kind === 'n' || kind === 'k') {
      for (const [df, dr] of kind === 'n' ? KNIGHT : KING) {
        const nf = f + df;
        const nr = r + dr;
        if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
        const to = sq(nf, nr);
        const target = board[to];
        if (!target || isWhite(target) !== white) out.push({ from, to });
      }
      if (kind === 'k') {
        const home = white ? 0 : 7;
        if (from === sq(4, home) && !isAttacked(board, from, other(turn))) {
          const rook = white ? 'R' : 'r';
          const king = white ? 'K' : 'k';
          if (
            (white ? pos.castle.K : pos.castle.k) &&
            board[sq(7, home)] === rook &&
            !board[sq(5, home)] &&
            !board[sq(6, home)] &&
            board[from] === king &&
            !isAttacked(board, sq(5, home), other(turn)) &&
            !isAttacked(board, sq(6, home), other(turn))
          ) {
            out.push({ from, to: sq(6, home), castle: 'K' });
          }
          if (
            (white ? pos.castle.Q : pos.castle.q) &&
            board[sq(0, home)] === rook &&
            !board[sq(1, home)] &&
            !board[sq(2, home)] &&
            !board[sq(3, home)] &&
            !isAttacked(board, sq(3, home), other(turn)) &&
            !isAttacked(board, sq(2, home), other(turn))
          ) {
            out.push({ from, to: sq(2, home), castle: 'Q' });
          }
        }
      }
    } else {
      const dirs = kind === 'b' ? DIAG : kind === 'r' ? ORTHO : [...DIAG, ...ORTHO];
      for (const [df, dr] of dirs) {
        let nf = f + df;
        let nr = r + dr;
        while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
          const to = sq(nf, nr);
          const target = board[to];
          if (!target) out.push({ from, to });
          else {
            if (isWhite(target) !== white) out.push({ from, to });
            break;
          }
          nf += df;
          nr += dr;
        }
      }
    }
  }
  return out;
}

/** Aplica o lance (sem checar legalidade) e devolve a nova posição e a peça capturada. */
export function applyMove(pos: Pos, m: ChessMove): { pos: Pos; captured: ChessPiece | null } {
  const board = pos.board.slice();
  const piece = board[m.from]!;
  const white = isWhite(piece);
  let captured: ChessPiece | null = board[m.to];
  board[m.to] = piece;
  board[m.from] = null;
  if (m.ep) {
    const capSq = sq(file(m.to), rank(m.from));
    captured = board[capSq];
    board[capSq] = null;
  }
  if (m.promotion) board[m.to] = (white ? m.promotion.toUpperCase() : m.promotion) as ChessPiece;
  if (m.castle) {
    const home = rank(m.from);
    if (m.castle === 'K') {
      board[sq(5, home)] = board[sq(7, home)];
      board[sq(7, home)] = null;
    } else {
      board[sq(3, home)] = board[sq(0, home)];
      board[sq(0, home)] = null;
    }
  }
  const castle = { ...pos.castle };
  if (piece === 'K') castle.K = castle.Q = false;
  if (piece === 'k') castle.k = castle.q = false;
  for (const s of [m.from, m.to]) {
    if (s === 0) castle.Q = false;
    if (s === 7) castle.K = false;
    if (s === 56) castle.q = false;
    if (s === 63) castle.k = false;
  }
  const isPawn = lower(piece) === 'p';
  return {
    captured,
    pos: {
      board,
      turn: other(pos.turn),
      castle,
      ep: m.double ? sq(file(m.from), (rank(m.from) + rank(m.to)) >> 1) : -1,
      half: isPawn || captured ? 0 : pos.half + 1,
      full: pos.turn === 'b' ? pos.full + 1 : pos.full,
    },
  };
}

export function legalMoves(pos: Pos): ChessMove[] {
  const out: ChessMove[] = [];
  for (const m of pseudoMoves(pos)) {
    const next = applyMove(pos, m).pos;
    const k = kingSquare(next.board, pos.turn);
    if (k >= 0 && !isAttacked(next.board, k, next.turn)) out.push(m);
  }
  return out;
}

/** Número de posições alcançáveis em `depth` lances (teste de correção do gerador). */
export function perft(pos: Pos, depth: number): number {
  if (depth === 0) return 1;
  const moves = legalMoves(pos);
  if (depth === 1) return moves.length;
  let n = 0;
  for (const m of moves) n += perft(applyMove(pos, m).pos, depth - 1);
  return n;
}

// ------------------------------------------------------------------ notação (SAN)

export function toSan(pos: Pos, m: ChessMove, legal: readonly ChessMove[] = legalMoves(pos)): string {
  const piece = pos.board[m.from]!;
  const kind = lower(piece);
  let text: string;
  if (m.castle) text = m.castle === 'K' ? 'O-O' : 'O-O-O';
  else {
    const capture = pos.board[m.to] !== null || m.ep;
    const dest = `${'abcdefgh'[file(m.to)]}${rank(m.to) + 1}`;
    if (kind === 'p') {
      text = (capture ? `${'abcdefgh'[file(m.from)]}x` : '') + dest;
      if (m.promotion) text += `=${m.promotion.toUpperCase()}`;
    } else {
      const rivals = legal.filter((o) => o.to === m.to && o.from !== m.from && pos.board[o.from] === piece);
      let dis = '';
      if (rivals.length > 0) {
        if (!rivals.some((o) => file(o.from) === file(m.from))) dis = 'abcdefgh'[file(m.from)]!;
        else if (!rivals.some((o) => rank(o.from) === rank(m.from))) dis = String(rank(m.from) + 1);
        else dis = `${'abcdefgh'[file(m.from)]}${rank(m.from) + 1}`;
      }
      text = `${kind.toUpperCase()}${dis}${capture ? 'x' : ''}${dest}`;
    }
  }
  const next = applyMove(pos, m).pos;
  if (inCheck(next)) text += legalMoves(next).length === 0 ? '#' : '+';
  return text;
}

// ------------------------------------------------------------------ fim de jogo (posição)

/** Material insuficiente para dar xeque-mate (posição morta). */
export function insufficientMaterial(board: Board): boolean {
  const minors: { kind: string; square: number }[] = [];
  for (let s = 0; s < 64; s++) {
    const p = board[s];
    if (!p) continue;
    const k = lower(p);
    if (k === 'k') continue;
    if (k === 'n' || k === 'b') minors.push({ kind: k, square: s });
    else return false; // peão, torre ou dama
  }
  if (minors.length <= 1) return true;
  // só bispos, todos em casas da mesma cor
  if (minors.every((m) => m.kind === 'b')) {
    const color = (m: { square: number }): number => (file(m.square) + rank(m.square)) & 1;
    return minors.every((m) => color(m) === color(minors[0]!));
  }
  return false;
}

/** Chave da posição para repetição: tabuleiro, vez, roques e en passant (só se houver captura legal). */
export function positionKey(pos: Pos): string {
  let ep = '-';
  if (pos.ep >= 0 && legalMoves(pos).some((m) => m.ep)) ep = String(pos.ep);
  return `${toFen(pos).split(' ').slice(0, 3).join(' ')} ${ep}`;
}

// ------------------------------------------------------------------ partida

/** Antes da partida: Jo-Ken-Po e escolha da cor pelo vencedor. */
export interface ChessSetup {
  stage: 'rps' | 'choose';
  picks: Record<string, RpsChoice>;
  lastRound: { picks: Record<string, RpsChoice>; winnerId: string | null } | null;
  winnerId: string | null;
}

export interface ChessClock {
  wMs: number;
  bMs: number;
  /** Instante (ms) em que o relógio do lado da vez começou a correr; null = parado. */
  lastAt: number | null;
}

export interface ChessState {
  /** Durante o Jo-Ken-Po as cores são provisórias; valem de fato quando o vencedor escolhe. */
  whiteId: string;
  blackId: string;
  pos: Pos;
  phase: 'setup' | 'playing' | 'finished';
  setup: ChessSetup | null;
  clock: ChessClock | null;
  result: ChessResult | null;
  moves: string[];
  lastMove: { from: number; to: number } | null;
  lastMoveKind: ChessView['lastMoveKind'];
  capturedByWhite: ChessPiece[];
  capturedByBlack: ChessPiece[];
  keys: Record<string, number>;
  drawOffer: string | null;
  seenActionIds: string[];
  ply: number;
}

export function createChess(
  whiteId: string,
  blackId: string,
  options: { fen?: string; rps?: boolean; clock?: boolean; now?: number } = {},
): ChessState {
  const pos = options.fen ? parseFen(options.fen) : startPosition();
  const state: ChessState = {
    whiteId,
    blackId,
    pos,
    phase: options.rps ? 'setup' : 'playing',
    setup: options.rps ? { stage: 'rps', picks: {}, lastRound: null, winnerId: null } : null,
    clock: options.clock
      ? { wMs: CLASSIC_CLOCK.initialMs, bMs: CLASSIC_CLOCK.initialMs, lastAt: options.rps ? null : (options.now ?? Date.now()) }
      : null,
    result: null,
    moves: [],
    lastMove: null,
    lastMoveKind: null,
    capturedByWhite: [],
    capturedByBlack: [],
    keys: {},
    drawOffer: null,
    seenActionIds: [],
    ply: 0,
  };
  state.keys[positionKey(pos)] = 1;
  evaluateEnd(state);
  return state;
}

export type ChessActionResult = { ok: true } | { ok: false; code: ErrorCode; message: string };
const err = (code: ErrorCode, message: string): ChessActionResult => ({ ok: false, code, message });

const idOf = (state: ChessState, color: ChessColor): string => (color === 'w' ? state.whiteId : state.blackId);
const colorOf = (state: ChessState, playerId: string): ChessColor | null =>
  playerId === state.whiteId ? 'w' : playerId === state.blackId ? 'b' : null;

/** O adversário não tem como dar mate nem com a ajuda do jogador sem tempo? (regra de bandeira da FIDE, simplificada) */
function cannotMate(board: Board, color: ChessColor, flaggedColor: ChessColor): boolean {
  const mine: ChessPiece[] = [];
  let flaggedOthers = 0;
  for (const p of board) {
    if (!p) continue;
    if (pieceColor(p) === color) {
      if (lower(p) !== 'k') mine.push(p);
    } else if (lower(p) !== 'k') flaggedOthers++;
  }
  void flaggedColor;
  if (mine.length === 0) return true; // só o rei: nunca dá mate
  // um único cavalo ou bispo só dá mate com a "ajuda" de peças do rival; sem elas, é empate
  if (mine.length === 1 && (lower(mine[0]!) === 'n' || lower(mine[0]!) === 'b') && flaggedOthers === 0) return true;
  return false;
}

function finish(state: ChessState, winnerId: string | null, reason: ChessEndReason): void {
  state.phase = 'finished';
  state.result = { winnerId, reason };
  state.drawOffer = null;
}

/** Desconta do relógio o tempo corrido do lado da vez e declara a queda da bandeira. */
export function tickChess(state: ChessState, now: number): void {
  const c = state.clock;
  if (!c || state.phase !== 'playing' || c.lastAt === null) return;
  const elapsed = Math.max(0, now - c.lastAt);
  c.lastAt = now;
  const side = state.pos.turn;
  if (side === 'w') c.wMs -= elapsed;
  else c.bMs -= elapsed;
  if ((side === 'w' ? c.wMs : c.bMs) <= 0) {
    if (side === 'w') c.wMs = 0;
    else c.bMs = 0;
    const winner = other(side);
    if (cannotMate(state.pos.board, winner, side)) finish(state, null, 'timeoutdraw');
    else finish(state, idOf(state, winner), 'timeout');
  }
}

/** Milissegundos até a bandeira do lado da vez cair (null se não há relógio correndo). */
export function msUntilFlag(state: ChessState, now: number): number | null {
  const c = state.clock;
  if (!c || state.phase !== 'playing' || c.lastAt === null) return null;
  const left = state.pos.turn === 'w' ? c.wMs : c.bMs;
  return Math.max(0, left - Math.max(0, now - c.lastAt));
}

/** Repetição da posição atual (quantas vezes já ocorreu). */
const repetitions = (state: ChessState): number => state.keys[positionKey(state.pos)] ?? 0;

/** Fim automático: mate, afogamento, material insuficiente, 5 repetições, 75 lances. */
function evaluateEnd(state: ChessState): void {
  if (state.phase !== 'playing') return;
  const moves = legalMoves(state.pos);
  if (moves.length === 0) {
    if (inCheck(state.pos)) finish(state, idOf(state, other(state.pos.turn)), 'checkmate');
    else finish(state, null, 'stalemate');
    return;
  }
  if (insufficientMaterial(state.pos.board)) return finish(state, null, 'insufficient');
  if (repetitions(state) >= 5) return finish(state, null, 'fivefold');
  if (state.pos.half >= 150) finish(state, null, 'seventyfive');
}

/** Dá para reivindicar empate agora (tripla repetição ou 50 lances sem captura/peão)? */
export function canClaimDraw(state: ChessState): boolean {
  if (state.phase !== 'playing') return false;
  return repetitions(state) >= 3 || state.pos.half >= 100;
}

function doMove(state: ChessState, playerId: string, a: Extract<ChessAction, { type: 'move' }>): ChessActionResult {
  const color = colorOf(state, playerId);
  if (color !== state.pos.turn) return err('NOT_YOUR_TURN', 'Não é a sua vez.');
  if (!Number.isInteger(a.from) || !Number.isInteger(a.to) || a.from < 0 || a.from > 63 || a.to < 0 || a.to > 63) {
    return err('INVALID_INPUT', 'Casa inválida.');
  }
  const legal = legalMoves(state.pos);
  const candidates = legal.filter((m) => m.from === a.from && m.to === a.to);
  if (candidates.length === 0) return err('INVALID_PLAY', 'Esse lance não é permitido.');
  let move = candidates[0]!;
  if (candidates.some((m) => m.promotion)) {
    if (!a.promotion || !PROMOS.includes(a.promotion)) return err('INVALID_PLAY', 'Escolha a peça da promoção.');
    move = candidates.find((m) => m.promotion === a.promotion)!;
  }

  const san = toSan(state.pos, move, legal);
  const { pos, captured } = applyMove(state.pos, move);
  const mover = state.pos.turn;
  if (captured) (mover === 'w' ? state.capturedByWhite : state.capturedByBlack).push(captured);
  state.lastMoveKind = move.promotion ? 'promotion' : move.castle ? 'castle' : captured ? 'capture' : 'move';
  state.pos = pos;
  state.moves.push(san);
  state.lastMove = { from: move.from, to: move.to };
  state.ply++;
  const key = positionKey(pos);
  state.keys[key] = (state.keys[key] ?? 0) + 1;
  if (state.clock) {
    const c = state.clock;
    const n = mover === 'w' ? (state.ply + 1) / 2 : state.ply / 2; // número do lance do jogador
    const add = CLASSIC_CLOCK.incrementMs + (n === CLASSIC_CLOCK.bonusAtMove ? CLASSIC_CLOCK.bonusMs : 0);
    if (mover === 'w') c.wMs += add;
    else c.bMs += add;
  }
  // A oferta de empate caduca quando o destinatário joga.
  if (state.drawOffer && state.drawOffer !== playerId) state.drawOffer = null;
  evaluateEnd(state);
  return { ok: true };
}

const beats = (a: RpsChoice, b: RpsChoice): boolean =>
  (a === 'rock' && b === 'scissors') || (a === 'scissors' && b === 'paper') || (a === 'paper' && b === 'rock');

function doSetup(state: ChessState, playerId: string, action: ChessAction, now: number): ChessActionResult {
  const setup = state.setup;
  if (!setup) return err('WRONG_STATE', 'A partida já começou.');
  if (action.type === 'rps_pick') {
    if (setup.stage !== 'rps') return err('WRONG_STATE', 'O Jo-Ken-Po já terminou.');
    if (!RPS_CHOICES.includes(action.choice)) return err('INVALID_INPUT', 'Jogada inválida.');
    if (setup.picks[playerId]) return err('INVALID_PLAY', 'Você já escolheu.');
    setup.picks[playerId] = action.choice;
    const a = setup.picks[state.whiteId];
    const b = setup.picks[state.blackId];
    if (a && b) {
      const winnerId = a === b ? null : beats(a, b) ? state.whiteId : state.blackId;
      setup.lastRound = { picks: { [state.whiteId]: a, [state.blackId]: b }, winnerId };
      setup.picks = {};
      if (winnerId) {
        setup.stage = 'choose';
        setup.winnerId = winnerId;
      }
    }
    return { ok: true };
  }
  if (action.type === 'choose_color') {
    if (setup.stage !== 'choose' || setup.winnerId !== playerId) return err('NOT_YOUR_TURN', 'Só quem venceu o Jo-Ken-Po escolhe a cor.');
    if (action.color !== 'w' && action.color !== 'b') return err('INVALID_INPUT', 'Cor inválida.');
    const loser = playerId === state.whiteId ? state.blackId : state.whiteId;
    state.whiteId = action.color === 'w' ? playerId : loser;
    state.blackId = action.color === 'w' ? loser : playerId;
    state.phase = 'playing';
    state.setup = null;
    if (state.clock) state.clock.lastAt = now;
    return { ok: true };
  }
  return err('WRONG_STATE', 'A partida ainda não começou: faça o Jo-Ken-Po.');
}

export function applyChessAction(
  state: ChessState,
  playerId: string,
  action: ChessAction,
  now: number = Date.now(),
): ChessActionResult {
  if (!action || typeof action.actionId !== 'string' || action.actionId.length === 0 || action.actionId.length > 64) {
    return err('INVALID_INPUT', 'Ação inválida.');
  }
  if (state.phase === 'finished') return err('GAME_NOT_ACTIVE', 'A partida terminou.');
  if (state.seenActionIds.includes(action.actionId)) return err('DUPLICATE_ACTION', 'Esta ação já foi processada.');
  const color = colorOf(state, playerId);
  if (!color) return err('INVALID_INPUT', 'Você não está nesta partida.');

  if (state.phase === 'setup') {
    const r = doSetup(state, playerId, action, now);
    if (r.ok) state.seenActionIds.push(action.actionId);
    return r;
  }
  if (action.type === 'rps_pick' || action.type === 'choose_color') return err('WRONG_STATE', 'A partida já começou.');

  tickChess(state, now);
  if ((state.phase as string) === 'finished') return err('GAME_NOT_ACTIVE', 'O tempo acabou.');
  let result: ChessActionResult;
  switch (action.type) {
    case 'move':
      result = doMove(state, playerId, action);
      break;
    case 'resign':
      finish(state, idOf(state, other(color)), 'resign');
      result = { ok: true };
      break;
    case 'offer_draw':
      if (state.drawOffer === playerId) return err('INVALID_PLAY', 'Você já ofereceu empate.');
      if (state.drawOffer) {
        // o adversário já ofereceu: oferecer de volta equivale a aceitar
        finish(state, null, 'agreement');
      } else state.drawOffer = playerId;
      result = { ok: true };
      break;
    case 'answer_draw':
      if (!state.drawOffer || state.drawOffer === playerId) return err('WRONG_STATE', 'Não há oferta de empate para você.');
      if (action.accept) finish(state, null, 'agreement');
      else state.drawOffer = null;
      result = { ok: true };
      break;
    case 'claim_draw':
      if (color !== state.pos.turn) return err('NOT_YOUR_TURN', 'Reivindique o empate na sua vez.');
      if (!canClaimDraw(state)) return err('INVALID_PLAY', 'Ainda não dá para reivindicar empate.');
      finish(state, null, repetitions(state) >= 3 ? 'threefold' : 'fifty');
      result = { ok: true };
      break;
    default:
      return err('INVALID_INPUT', 'Ação desconhecida.');
  }
  if (result.ok) {
    if (state.clock && state.phase === 'playing') state.clock.lastAt = now;
    state.seenActionIds.push(action.actionId);
    if (state.seenActionIds.length > 100) state.seenActionIds.shift();
  }
  return result;
}

/** Quem sai no meio da partida perde por abandono. */
export function removeChessPlayer(state: ChessState, playerId: string): void {
  if (state.phase === 'finished') return;
  const color = colorOf(state, playerId);
  if (color) finish(state, idOf(state, other(color)), 'abandon');
}

export function materialOnBoard(board: Board): number {
  let diff = 0;
  for (const p of board) if (p) diff += (isWhite(p) ? 1 : -1) * pieceValue(p);
  return diff;
}

function clockView(state: ChessState, now: number): NonNullable<ChessView['clock']> {
  const c = state.clock!;
  const running = state.phase === 'playing' && c.lastAt !== null ? state.pos.turn : null;
  const spent = running && c.lastAt !== null ? Math.max(0, now - c.lastAt) : 0;
  return {
    wMs: Math.max(0, c.wMs - (running === 'w' ? spent : 0)),
    bMs: Math.max(0, c.bMs - (running === 'b' ? spent : 0)),
    running,
  };
}

export function getChessView(state: ChessState, playerId: string, now: number = Date.now()): ChessView | null {
  const color = colorOf(state, playerId);
  if (!color) return null;
  const legal: Record<number, number[]> = {};
  if (state.phase === 'playing' && state.pos.turn === color) {
    for (const m of legalMoves(state.pos)) {
      const list = (legal[m.from] ??= []);
      if (!list.includes(m.to)) list.push(m.to);
    }
  }
  const check = inCheck(state.pos);
  return {
    you: playerId,
    yourColor: color,
    whiteId: state.whiteId,
    blackId: state.blackId,
    phase: state.phase,
    setup: state.setup
      ? {
          stage: state.setup.stage,
          youPicked: !!state.setup.picks[playerId],
          opponentPicked: Object.keys(state.setup.picks).some((id) => id !== playerId),
          lastRound: state.setup.lastRound
            ? { picks: { ...state.setup.lastRound.picks }, winnerId: state.setup.lastRound.winnerId }
            : null,
          winnerId: state.setup.winnerId,
        }
      : null,
    clock: state.clock ? clockView(state, now) : null,
    board: state.pos.board.slice(),
    turn: state.pos.turn,
    legal,
    inCheck: check,
    checkSquare: check ? kingSquare(state.pos.board, state.pos.turn) : null,
    lastMove: state.lastMove ? { ...state.lastMove } : null,
    capturedByWhite: [...state.capturedByWhite],
    capturedByBlack: [...state.capturedByBlack],
    materialDiff: materialOnBoard(state.pos.board),
    moves: [...state.moves],
    drawOffer: state.drawOffer ? { fromId: state.drawOffer } : null,
    canClaimDraw: color === state.pos.turn && canClaimDraw(state),
    result: state.result ? { ...state.result } : null,
    ply: state.ply,
    lastMoveKind: state.lastMoveKind,
  };
}

export { pieceColor };
