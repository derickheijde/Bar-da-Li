/**
 * Tipos e constantes compartilhados entre servidor e cliente.
 * Somente sintaxe "apagável" (sem enums): o Node executa este arquivo direto.
 */

/** Nome do jogo (aparece nas telas do jogo). */
export const GAME_NAME = 'UNO — Regras do Bar';
/** Nome do lugar: o salão do bar, de onde se escolhe o jogo (futuro hub de jogos). */
export const HUB_NAME = 'Bar da Li';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

export const ROOM_CODE_LENGTH = 5;
/** Sem I, O, 0 e 1 para evitar confusão ao ditar o código. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Prazo, medido pelo servidor, para denunciar a falta de UNO (seção 13). */
export const UNO_WINDOW_MS = 3000;

/** Tempo de desconexão a partir do qual o anfitrião pode remover um jogador da partida (item 15). */
export const REMOVE_AFTER_MS = 60_000;

export const NICKNAME_MAX_LENGTH = 16;
export const AVATAR_COUNT = 12;

/** Jogos que o Bar da Li oferece. */
export type GameId = 'uno' | 'presidente' | 'xadrez' | 'telefone';
export const GAME_IDS: readonly GameId[] = ['uno', 'presidente', 'xadrez', 'telefone'];

/** Mínimo e máximo de jogadores de cada jogo. */
export const GAME_LIMITS: Readonly<Record<GameId, { min: number; max: number }>> = {
  uno: { min: 2, max: 6 },
  presidente: { min: 2, max: 6 },
  xadrez: { min: 2, max: 2 },
  telefone: { min: 2, max: 12 },
};
export const isGameId = (v: unknown): v is GameId => typeof v === 'string' && (GAME_IDS as readonly string[]).includes(v);

export type RoomStatus = 'lobby' | 'playing' | 'finished';

export type ErrorCode =
  | 'INVALID_INPUT'
  | 'INVALID_NICKNAME'
  | 'NICKNAME_TAKEN'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'GAME_IN_PROGRESS'
  | 'SESSION_INVALID'
  | 'ALREADY_IN_ROOM'
  | 'NOT_IN_ROOM'
  | 'NOT_HOST'
  | 'NOT_ENOUGH_PLAYERS'
  | 'PLAYER_DISCONNECTED'
  | 'WRONG_STATE'
  | 'RATE_LIMITED'
  | 'SERVER_BUSY'
  | 'TIMEOUT'
  // jogo
  | 'GAME_NOT_ACTIVE'
  | 'NOT_YOUR_TURN'
  | 'CARD_NOT_IN_HAND'
  | 'INVALID_PLAY'
  | 'CANNOT_DRAW'
  | 'CANNOT_PASS'
  | 'COLOR_REQUIRED'
  | 'INVALID_COLOR'
  | 'NOT_IMPLEMENTED'
  | 'DUPLICATE_ACTION'
  | 'INVALID_REPORT'
  | 'NOTHING_TO_ANNOUNCE'
  | 'UNO_WINDOW'
  | 'INVALID_STEAL'
  | 'NOT_REMOVABLE'
  | 'INVALID_LOOK'
  | 'INVALID_EMOTE'
  | 'INVALID_LINK'
  | 'QUEUE_FULL'
  | 'PASSWORD_REQUIRED'
  | 'WRONG_PASSWORD'
  | 'INVALID_TABLE_NAME'
  | 'INVALID_PASSWORD'
  | 'TABLE_NAME_TAKEN'
  | 'NOT_OWNER'
  | 'HALL_NOT_FOUND'
  | 'HALL_FULL'
  | 'NOT_IN_HALL'
  | 'BAD_TABLE'
  | 'TABLE_BUSY';

/** Dados públicos de um jogador. Nunca inclui o token de sessão. */
export interface PublicPlayer {
  id: string;
  nickname: string;
  avatar: number;
  /** Aparência do personagem (corpo, pele, cabelo e roupa). */
  look: Appearance;
  connected: boolean;
  /** Há quanto tempo (ms) está desconectado; null se está conectado. */
  offlineMs: number | null;
  isHost: boolean;
}

/** Visão pública da sala, enviada a todos os participantes. */
export interface RoomView {
  code: string;
  /** Qual jogo esta sala joga (definido na criação). */
  gameId: GameId;
  status: RoomStatus;
  hostId: string;
  players: PublicPlayer[];
  minPlayers: number;
  maxPlayers: number;
  /** Quantidade de baralhos que a partida usaria com os jogadores atuais. */
  deckCount: 1 | 2;
  /** Modo do UNO (o anfitrião escolhe no lobby). Sempre 'standard' em outros jogos. */
  mode: GameMode;
  /** Xadrez: com ou sem relógio (só nas salas de xadrez). */
  clock: ChessClockMode;
}

/** Identidade de sessão do jogador. O token é secreto e fica só no navegador dele. */
export interface SessionInfo {
  token: string;
  playerId: string;
  roomCode: string;
}

export interface JoinedPayload {
  session: SessionInfo;
  room: RoomView;
}

export type Ack<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; code: ErrorCode; message: string };

import type { Color, GameMode, GameView, StealKind } from './game.ts';
import type { PresView } from './presidente.ts';
import type { ChessAction, ChessClockMode, ChessView } from './chess.ts';
import type { TelAction, TelView } from './telefone.ts';

/** Payload do cliente: a ação do xadrez sem o `actionId` obrigatório do tipo (ele vai junto). */
export type ChessActionPayload = ChessAction;
import type { Appearance, EmotePayload } from './character.ts';
import type { MediaState } from './media.ts';
import type { HallJoinedPayload, HallPos, HallView } from './hall.ts';
import type { ReservedList } from './reserved.ts';
import type { VoiceIceServer, VoiceSignal } from './voice.ts';

export interface ClientToServerEvents {
  'game:play': (
    payload: { actionId: string; cardIds: string[]; chosenColors?: Color[] },
    ack: (res: Ack) => void,
  ) => void;
  'game:draw': (payload: { actionId: string }, ack: (res: Ack) => void) => void;
  'game:pass': (payload: { actionId: string }, ack: (res: Ack) => void) => void;
  'game:uno': (payload: { actionId: string }, ack: (res: Ack) => void) => void;
  'game:report': (payload: { actionId: string; targetId: string }, ack: (res: Ack) => void) => void;
  /** Xadrez: uma ação (lance, desistir, empate). O servidor valida tudo. */
  'chess:act': (payload: ChessActionPayload, ack: (res: Ack) => void) => void;
  /** Telefone Sem Fio: enviar frase/desenho, trocar sugestões, avançar a revelação. */
  'tel:act': (payload: TelAction, ack: (res: Ack) => void) => void;
  'pres:play': (payload: { actionId: string; cardIds: string[] }, ack: (res: Ack) => void) => void;
  'pres:pass': (payload: { actionId: string }, ack: (res: Ack) => void) => void;
  /** O Presidente/Vice-presidente devolve cartas de sua escolha na troca. */
  'pres:give': (payload: { actionId: string; cardIds: string[] }, ack: (res: Ack) => void) => void;
  /** O anfitrião começa a próxima partida (depois do resultado). */
  'pres:next': (payload: { actionId: string }, ack: (res: Ack) => void) => void;
  /** Salão: cria um salão novo (você é o primeiro a entrar). */
  'hall:create': (payload: { nickname: string; look?: Appearance }, ack: (res: Ack<HallJoinedPayload>) => void) => void;
  /** Salão: entra pelo código do link. */
  'hall:join': (payload: { code: string; nickname: string; look?: Appearance; password?: string }, ack: (res: Ack<HallJoinedPayload>) => void) => void;
  /** Mesas Reservadas: lista as mesas fixas (nome, cadeado, quantos estão dentro). */
  'reserved:list': (ack: (res: Ack<ReservedList>) => void) => void;
  /** Mesas Reservadas: reserva uma mesa (salão fixo) e já entra nela. A chave de dono vem uma única vez. */
  'reserved:create': (payload: { name: string; password?: string; nickname: string; look?: Appearance }, ack: (res: Ack<HallJoinedPayload & { ownerKey: string }>) => void) => void;
  /** Mesas Reservadas: o dono muda o nome e/ou a senha (`password: null` deixa pública). */
  'reserved:update': (payload: { code: string; ownerKey: string; name?: string; password?: string | null }, ack: (res: Ack) => void) => void;
  /** Mesas Reservadas: o dono apaga a mesa para sempre. */
  'reserved:delete': (payload: { code: string; ownerKey: string }, ack: (res: Ack) => void) => void;
  /** Salão: retoma a sessão depois de recarregar a página ou perder a conexão. */
  'hall:resume': (payload: { token: string }, ack: (res: Ack<HallJoinedPayload>) => void) => void;
  /** Salão: sai do salão (e levanta da mesa, se estiver sentado). */
  'hall:leave': (ack: (res: Ack) => void) => void;
  /** Salão: senta numa mesa. Mesa livre: `gameId` abre um jogo novo; mesa em espera: entra nela. */
  'hall:sit': (payload: { table: number; gameId?: GameId }, ack: (res: Ack<JoinedPayload>) => void) => void;
  /** Salão: informa onde o seu boneco está (até ~10 vezes por segundo). O servidor confere colisão e velocidade. */
  'hall:move': (payload: { x: number; y: number }) => void;
  /** Voz: entra no chat de voz do salão. Devolve os servidores de rede e quem já está na voz (você liga para eles). */
  'voice:join': (ack: (res: Ack<{ iceServers: VoiceIceServer[]; peers: string[] }>) => void) => void;
  'voice:leave': (ack: (res: Ack) => void) => void;
  /** Voz: repassa a `to` (alguém do salão que está na voz) o que é preciso para conectar o áudio. */
  'voice:signal': (payload: { to: string; data: VoiceSignal }) => void;
  /** Salão: provocação em emoji (para alguém do salão ou para todos). */
  'hall:emote': (payload: { emoji: string; toId?: string | null }, ack: (res: Ack) => void) => void;
  /** Salão: troca o seu personagem (vale também na mesa, se a partida ainda não começou). */
  'hall:look': (payload: { look: Appearance }, ack: (res: Ack) => void) => void;
  'room:create': (
    payload: { nickname: string; gameId?: GameId; look?: Appearance },
    ack: (res: Ack<JoinedPayload>) => void,
  ) => void;
  'room:join': (
    payload: { code: string; nickname: string; look?: Appearance },
    ack: (res: Ack<JoinedPayload>) => void,
  ) => void;
  /** Troca a aparência do seu personagem (só fora de uma partida em andamento). */
  'player:look': (payload: { look: Appearance }, ack: (res: Ack) => void) => void;
  /** Provocação em emoji (para alguém ou para todos). */
  'table:emote': (payload: { emoji: string; toId?: string | null }, ack: (res: Ack) => void) => void;
  /** BarTube: coloca um link (vídeo ou playlist do YouTube) no fim da fila da sala. */
  'media:add': (payload: { url: string }, ack: (res: Ack) => void) => void;
  /** Pula para o próximo da fila. `uid` evita pular duas vezes quando dois jogadores clicam juntos. */
  'media:next': (payload: { uid?: number }, ack: (res: Ack) => void) => void;
  /** Para tudo e zera a fila. */
  /** Pula só a faixa atual de uma playlist (o item continua na fila). */
  'media:step': (payload: { uid: number }, ack: (res: Ack) => void) => void;
  'media:stop': (ack: (res: Ack) => void) => void;
  /** O player de alguém terminou (ou não conseguiu tocar) o item `uid`: avança a fila. */
  'media:ended': (payload: { uid: number }, ack?: (res: Ack) => void) => void;
  'room:resume': (payload: { token: string }, ack: (res: Ack<JoinedPayload>) => void) => void;
  'room:leave': (ack: (res: Ack) => void) => void;
  'room:start': (ack: (res: Ack) => void) => void;
  /** Modo Hardcore do UNO: todas as ações de roubo e denúncia (o servidor valida tudo). */
  'game:hc': (
    payload:
      | { actionId: string; kind: 'steal_arm' | 'steal_disarm' | 'offer_cancel' | 'give_back' }
      | { actionId: string; kind: 'steal_play'; cardIds: string[]; chosenColors?: Color[] }
      | { actionId: string; kind: 'hide'; cardIds: string[] }
      | { actionId: string; kind: 'offer'; toId: string }
      | { actionId: string; kind: 'offer_answer'; accept: boolean }
      | { actionId: string; kind: 'offer_send'; cardId: string }
      | { actionId: string; kind: 'accuse'; targetId: string; claim: StealKind },
    ack: (res: Ack) => void,
  ) => void;
  /** O anfitrião escolhe o modo do UNO no lobby. */
  'room:mode': (payload: { mode: GameMode }, ack: (res: Ack) => void) => void;
  'room:clock': (payload: { clock: ChessClockMode }, ack: (res: Ack) => void) => void;
  /** Depois do fim da partida, o anfitrião volta todos para o lobby (jogar novamente). */
  'room:lobby': (ack: (res: Ack) => void) => void;
  /** O anfitrião remove da partida um jogador desconectado há mais de 60 s. */
  'room:remove': (payload: { playerId: string }, ack: (res: Ack) => void) => void;
}

export interface ServerToClientEvents {
  'room:update': (room: RoomView) => void;
  /** Posição de todo mundo no salão (várias vezes por segundo enquanto alguém anda). */
  'hall:moves': (positions: HallPos[]) => void;
  /** O servidor recusou um passo: o seu boneco volta para esta posição. */
  'hall:correct': (pos: { x: number; y: number }) => void;
  /** Estado do salão (quem está, onde está sentado, estado das mesas). */
  'hall:update': (hall: HallView) => void;
  /** Visão privada da partida: cada jogador recebe a sua. */
  'game:state': (view: GameView) => void;
  /** Visão privada do Presidente: cada jogador recebe a sua. */
  'pres:state': (view: PresView) => void;
  'chess:state': (view: ChessView) => void;
  'tel:state': (view: TelView) => void;
  /** Estado da fila do BarTube (enviado a quem entra e a cada mudança). */
  'media:state': (state: MediaState) => void;
  /** Quem está no chat de voz (ids de quem está no salão). */
  'voice:state': (ids: string[]) => void;
  /** Sinal de conexão de voz vindo de `from`. */
  'voice:signal': (payload: { from: string; data: VoiceSignal }) => void;
  /** Alguém fez uma provocação em emoji no salão (os ids são de quem está no salão). */
  'hall:emote': (e: EmotePayload) => void;
  /** Alguém fez uma provocação em emoji. */
  'table:emote': (e: EmotePayload) => void;
  /** Outra aba/dispositivo assumiu esta mesma sessão. */
  'session:replaced': () => void;
}
