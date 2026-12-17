import type { Appearance } from './character.ts';
import type { GameId, JoinedPayload, RoomStatus } from './types.ts';
import type { ReservedInfo } from './reserved.ts';

/** Quantas pessoas cabem no salão ao mesmo tempo. */
export const HALL_MAX_MEMBERS = 12;
/** Quantas mesas o salão tem. */
export const HALL_TABLE_COUNT = 5;

/** Alguém dentro do salão (sentado numa mesa ou não). */
export interface HallMember {
  id: string;
  nickname: string;
  look: Appearance;
  connected: boolean;
  /** Mesa em que está sentado (0 a HALL_TABLE_COUNT-1) ou null. */
  table: number | null;
  /** Quem criou o salão. */
  isHost: boolean;
}

/** Onde alguém está no salão e para onde olha (quem está sentado usa o assento da mesa). */
export interface HallPos {
  id: string;
  x: number;
  y: number;
  fx: number;
  fy: number;
}

export type HallTableStatus = 'free' | RoomStatus;

export interface HallTable {
  index: number;
  gameId: GameId | null;
  status: HallTableStatus;
  /** Quem está sentado, na ordem dos assentos (ids de HallMember). */
  memberIds: string[];
  /** Anfitrião da mesa (quem abriu o jogo), ou null. */
  hostId: string | null;
  maxPlayers: number;
}

/** Visão pública do salão, enviada a todos que estão nele. */
export interface HallView {
  code: string;
  maxMembers: number;
  members: HallMember[];
  tables: HallTable[];
  /** Só nas Mesas Reservadas (salão fixo): nome e se tem senha. */
  reserved?: ReservedInfo;
}

/** Identidade de quem está no salão. O token é secreto e fica só no navegador. */
export interface HallSession {
  token: string;
  memberId: string;
  code: string;
}

export interface HallJoinedPayload {
  session: HallSession;
  hall: HallView;
  /** Mesa em que a pessoa estava sentada (ao retomar a sessão), ou null. */
  table: JoinedPayload | null;
}
