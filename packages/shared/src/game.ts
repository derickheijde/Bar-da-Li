/**
 * Tipos do jogo compartilhados entre motor, servidor e cliente.
 * Somente sintaxe "apagável" (sem enums): o Node executa este arquivo direto.
 */

export const COLORS = ['red', 'blue', 'green', 'yellow'] as const;
export type Color = (typeof COLORS)[number];

/** Nome da cor, no feminino ("cor vermelha"). */
export const COLOR_LABELS: Record<Color, string> = {
  red: 'vermelha',
  blue: 'azul',
  green: 'verde',
  yellow: 'amarela',
};

export type CardKind = 'number' | 'skip' | 'reverse' | 'draw2' | 'wild' | 'wild4';

export interface Card {
  /** Único em toda a partida, mesmo com dois baralhos. Ex.: "d2-red-5-b". */
  id: string;
  kind: CardKind;
  /** null para coringas. */
  color: Color | null;
  /** Só para cartas numéricas (0–9). */
  value: number | null;
}

export type GamePhase = 'playing' | 'finished';

/** Modo do UNO: o de sempre ou o "Hardcore" (roubos e denúncias de roubo). */
export type GameMode = 'standard' | 'hardcore';
export const GAME_MODES: readonly GameMode[] = ['standard', 'hardcore'];
export const isGameMode = (v: unknown): v is GameMode => v === 'standard' || v === 'hardcore';

/** Tipos de roubo do modo Hardcore. */
export type StealKind = 'wrong_card' | 'hide' | 'pass';
export const STEAL_KINDS: readonly StealKind[] = ['wrong_card', 'hide', 'pass'];
export const isStealKind = (v: unknown): v is StealKind => v === 'wrong_card' || v === 'hide' || v === 'pass';
export const STEAL_LABELS: Record<StealKind, string> = {
  wrong_card: 'jogou carta errada no monte',
  hide: 'escondeu carta na bunda',
  pass: 'passou/recebeu carta indevida',
};
/** Cartas que quem foi pego (ou denunciou errado) compra no modo Hardcore. */
export const HARDCORE_PENALTY = 2;
/** Prazo (ms) do jogador escolhido para responder / do ladrão para escolher a carta num "passar carta". */
export const HARDCORE_OFFER_MS = 5_000;

/** Trejeito público do boneco ao apertar ROUBAR (ou ao esconder uma carta). Não revela se houve roubo. */
export type FidgetKind = 'think' | 'scratch' | 'look' | 'none' | 'hide';

/** Um roubo bem-sucedido (ninguém denunciou a tempo), mostrado na tela final a todos. */
export interface HardcoreReportItem {
  thiefId: string;
  kind: StealKind;
  /** Cartas jogadas, escondidas ou passadas. */
  cards: Card[];
  /** Carta de cima da mesa que ele enganou (só "carta errada"). */
  against: Card | null;
  /** Quem recebeu a carta (só "passar carta"). */
  partnerId: string | null;
}

/** O que só o próprio jogador (ou o envolvido) pode saber no modo Hardcore. */
export interface HardcoreView {
  /** ROUBAR está ativo para você. */
  armed: boolean;
  /** Suas cartas escondidas (ninguém mais vê). */
  stash: Card[];
  /** Alguém quer passar uma carta para você: aceitar (sem saber qual) ou denunciar. */
  incomingOffer: { fromId: string; msLeft: number } | null;
  /** Você quer passar uma carta: esperando a resposta ou escolhendo a carta. */
  outgoingOffer: { toId: string; stage: 'asking' | 'choosing'; msLeft: number } | null;
  /** Você recebeu esta carta: pode devolvê-la (como a janela do UNO). */
  giveBack: { fromId: string; card: Card; msLeft: number } | null;
  /** Último trejeito (público, só animação). `seq` muda a cada um. */
  lastFidget: { playerId: string; kind: FidgetKind; seq: number } | null;
  /** Última denúncia de roubo (pública): quem acusou, quem, de quê e se estava certo. */
  lastAccusation: { accuserId: string; targetId: string; claim: StealKind; correct: boolean; seq: number } | null;
  /** Fim da partida: todos os roubos que deram certo. Antes disso é null. */
  report: HardcoreReportItem[] | null;
}

export interface GamePlayerView {
  id: string;
  handCount: number;
}

/**
 * O que UM jogador pode saber da partida: dados públicos + a própria mão.
 * Nunca contém cartas de adversários nem o conteúdo (ou ordem) do monte de compra.
 */
export interface GameView {
  you: string;
  phase: GamePhase;
  /** Na ordem da mesa (sentido horário). */
  players: GamePlayerView[];
  currentPlayerId: string;
  /** 1 = horário, -1 = anti-horário. */
  direction: 1 | -1;
  topCard: Card;
  activeColor: Color;
  drawPileCount: number;
  discardCount: number;
  hand: Card[];
  /** Cartas que podem abrir uma jogada agora (já considerando a compra pendente). */
  playableCardIds: string[];
  /** Pode comprar: uma vez por turno (ou pagar a compra acumulada), tendo ou não carta jogável. */
  canDraw: boolean;
  /** Pode passar a vez (nunca com compra acumulada: ali é preciso responder ou pagar). */
  canPass: boolean;
  /** Você já comprou neste turno (continua podendo jogar ou passar). */
  hasDrawn: boolean;
  /** Todas as cartas jogadas, da mais antiga para a mais recente (a última é o topo). */
  discardHistory: Card[];
  /** Última jogada de cartas (para o aviso "Fulano jogou N cartas"). `seq` muda a cada jogada. */
  lastPlay: { playerId: string; count: number; seq: number } | null;
  /** Compra acumulada: quem está na vez deve responder ou comprar `total` cartas. */
  pending: { total: number; senderId: string } | null;
  /** Última denúncia de UNO bem-sucedida (só para animação: quem denunciou e quem pagou). `seq` muda a cada denúncia. */
  lastReport: { reporterId: string; targetId: string; seq: number } | null;
  /** Janelas de UNO abertas: o dono aperta UNO ou qualquer outro denuncia; vale quem apertar primeiro. */
  unoWindows: { playerId: string; msLeft: number }[];
  /** Jogadas suspensas até a denúncia de UNO de um jogador sem cartas ser resolvida. */
  frozen: boolean;
  winnerId: string | null;
  turn: number;
  mode: GameMode;
  /** Só no modo Hardcore. */
  hc: HardcoreView | null;
}

export type GameAction =
  | { type: 'play'; actionId: string; cardIds: string[]; chosenColors?: Color[] }
  | { type: 'draw'; actionId: string }
  | { type: 'pass'; actionId: string }
  | { type: 'uno'; actionId: string }
  | { type: 'report'; actionId: string; targetId: string }
  // ---- modo Hardcore
  /** Aperta ROUBAR (o boneco faz um trejeito aleatório). */
  | { type: 'steal_arm'; actionId: string }
  | { type: 'steal_disarm'; actionId: string }
  /** Com ROUBAR ativo: joga cartas de qualquer jeito, na ordem escolhida. */
  | { type: 'steal_play'; actionId: string; cardIds: string[]; chosenColors?: Color[] }
  /** Com ROUBAR ativo: esconde cartas da mão. */
  | { type: 'hide'; actionId: string; cardIds: string[] }
  /** Com ROUBAR ativo: quer passar uma carta para `toId`. */
  | { type: 'offer'; actionId: string; toId: string }
  | { type: 'offer_cancel'; actionId: string }
  /** O escolhido responde: aceita (sem saber a carta) ou denuncia. */
  | { type: 'offer_answer'; actionId: string; accept: boolean }
  | { type: 'offer_send'; actionId: string; cardId: string }
  /** Quem recebeu devolve a carta. */
  | { type: 'give_back'; actionId: string }
  | { type: 'accuse'; actionId: string; targetId: string; claim: StealKind };
