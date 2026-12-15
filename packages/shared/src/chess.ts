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
  | 'abandon';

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
};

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
  phase: 'playing' | 'finished';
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
  | { type: 'claim_draw'; actionId: string };

export const squareName = (sq: number): string => `${'abcdefgh'[sq & 7]}${(sq >> 3) + 1}`;
