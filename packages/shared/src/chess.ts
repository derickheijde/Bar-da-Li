/** Xadrez: tipos compartilhados entre motor, servidor e cliente (regras oficiais da FIDE). */

export const CHESS_NAME = 'Xadrez do Bar';

export type ChessColor = 'w' | 'b';
/** Maiúscula = peça branca; minúscula = peça marrom/preta. */
export type ChessPiece = 'P' | 'N' | 'B' | 'R' | 'Q' | 'K' | 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

/** Valores de material (padrão chess.com). O rei não tem valor. */
export const PIECE_VALUES: Readonly<Record<string, number>> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const pieceValue = (piece: ChessPiece): number => PIECE_VALUES[piece.toLowerCase()] ?? 0;
export const pieceColor = (piece: ChessPiece): ChessColor => (piece === piece.toUpperCase() ? 'w' : 'b');

export type ChessEndReason =
  | 'checkmate'
  | 'resign'
  | 'stalemate'
  | 'agreement'
  | 'threefold'
  | 'fivefold'
  | 'fifty'
  | 'seventyfive'
  | 'insufficient'
  | 'abandon'
  | 'timeout'
  | 'timeoutdraw';

export const CHESS_REASON_LABELS: Readonly<Record<ChessEndReason, string>> = {
  checkmate: 'xeque-mate',
  resign: 'desistência',
  stalemate: 'afogamento (rei sem lance legal e fora de xeque)',
  agreement: 'empate por acordo',
  threefold: 'tripla repetição de posição',
  fivefold: 'repetição de posição 5 vezes',
  fifty: 'regra dos 50 lances',
  seventyfive: 'regra dos 75 lances',
  insufficient: 'material insuficiente',
  abandon: 'abandono do adversário',
  timeout: 'tempo esgotado',
  timeoutdraw: 'tempo esgotado, mas o adversário não tem material para dar mate',
};

/** Modo da mesa: sem relógio ou relógio de torneio. */
export type ChessClockMode = 'none' | 'classic';
export const CHESS_CLOCK_MODES: readonly ChessClockMode[] = ['none', 'classic'];
export const isChessClockMode = (v: unknown): v is ChessClockMode => v === 'none' || v === 'classic';

/** Relógio de torneio (FIDE, ritmo clássico): 90 min para os 40 primeiros lances, +30 min depois, +30 s por lance. */
export const CLASSIC_CLOCK = {
  initialMs: 90 * 60_000,
  incrementMs: 30_000,
  bonusAtMove: 40,
  bonusMs: 30 * 60_000,
} as const;

/** Jo-Ken-Po (pedra, papel e tesoura) que decide quem escolhe a cor. */
export type RpsChoice = 'rock' | 'paper' | 'scissors';
export const RPS_CHOICES: readonly RpsChoice[] = ['rock', 'paper', 'scissors'];
export const RPS_LABELS: Readonly<Record<RpsChoice, string>> = { rock: 'Pedra', paper: 'Papel', scissors: 'Tesoura' };
export const RPS_ICONS: Readonly<Record<RpsChoice, string>> = { rock: '✊', paper: '✋', scissors: '✌️' };

export interface ChessSetupView {
  stage: 'rps' | 'choose';
  youPicked: boolean;
  opponentPicked: boolean;
  /** Última rodada revelada (empate ou vitória), com as jogadas de cada um. */
  lastRound: { picks: Record<string, RpsChoice>; winnerId: string | null } | null;
  /** Quem venceu o Jo-Ken-Po e escolhe a cor (só no estágio "choose"). */
  winnerId: string | null;
}

export interface ChessClockView {
  /** Tempo restante (ms) de cada lado no instante em que a visão foi gerada. */
  wMs: number;
  bMs: number;
  /** Lado cujo relógio está correndo agora (null se parado). */
  running: ChessColor | null;
}

export interface ChessResult {
  /** Id do vencedor; null = empate. */
  winnerId: string | null;
  reason: ChessEndReason;
}

/** Casas numeradas 0..63: 0 = a1, 7 = h1, 56 = a8, 63 = h8. */
export interface ChessView {
  you: string;
  yourColor: ChessColor;
  whiteId: string;
  blackId: string;
  phase: 'setup' | 'playing' | 'finished';
  setup: ChessSetupView | null;
  clock: ChessClockView | null;
  board: (ChessPiece | null)[];
  turn: ChessColor;
  /** Casas de destino possíveis por casa de origem (só na sua vez; vazio caso contrário). */
  legal: Record<number, number[]>;
  inCheck: boolean;
  /** Casa do rei em xeque (de quem está na vez), se houver. */
  checkSquare: number | null;
  lastMove: { from: number; to: number } | null;
  /** Peças pretas já capturadas pelas brancas e vice-versa, na ordem em que foram tomadas. */
  capturedByWhite: ChessPiece[];
  capturedByBlack: ChessPiece[];
  /** Material no tabuleiro: brancas menos pretas (positivo = brancas na frente). */
  materialDiff: number;
  /** Lances em notação algébrica (SAN), um por meio-lance. */
  moves: string[];
  drawOffer: { fromId: string } | null;
  /** Dá para reivindicar empate (tripla repetição ou 50 lances) na sua vez. */
  canClaimDraw: boolean;
  result: ChessResult | null;
  /** Contador de meio-lances (para animações no cliente). */
  ply: number;
  lastMoveKind: 'move' | 'capture' | 'castle' | 'promotion' | null;
}

export type ChessAction =
  | { type: 'move'; actionId: string; from: number; to: number; promotion?: PromotionPiece }
  | { type: 'resign'; actionId: string }
  | { type: 'offer_draw'; actionId: string }
  | { type: 'answer_draw'; actionId: string; accept: boolean }
  | { type: 'claim_draw'; actionId: string }
  | { type: 'rps_pick'; actionId: string; choice: RpsChoice }
  | { type: 'choose_color'; actionId: string; color: ChessColor };

export const squareName = (sq: number): string => `${'abcdefgh'[sq & 7]}${(sq >> 3) + 1}`;
