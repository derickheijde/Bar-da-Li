import { randomBytes, randomInt } from 'node:crypto';
import {
  EMOTE_COOLDOWN_MS,
  HALL_MAX_MEMBERS,
  HALL_SPAWNS,
  HALL_SPEED,
  HALL_TABLE_COUNT,
  GAME_LIMITS,
  MAX_PLAYERS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  hallWalkable,
  isEmote,
  isGameId,
  normalizeRoomCode,
  parseAppearance,
  randomAppearance,
  validateNickname,
} from '@boteco/shared';
import type { Appearance, EmotePayload, ErrorCode, HallMember, HallPos, HallTable, HallView, ReservedInfo } from '@boteco/shared';
import type { PlayerRecord, Result, RoomManager, RoomRecord } from './rooms.ts';

/**
 * Salão: um "bar" com várias mesas, onde cabem até HALL_MAX_MEMBERS pessoas.
 * Cada mesa com jogo é uma sala (RoomRecord) do RoomManager, com as regras de sempre; o salão só
 * decide quem pode sentar onde. Lógica pura, sem Socket.IO.
 */

export interface MemberRecord {
  id: string;
  token: string;
  nickname: string;
  look: Appearance;
  socketId: string | null;
  connected: boolean;
  disconnectedAt: number | null;
  joinedAt: number;
  /** Mesa em que está sentado e a ficha da sala/jogador correspondentes. */
  table: number | null;
  roomCode: string | null;
  roomToken: string | null;
  playerId: string | null;
  /** Onde está no salão (parado enquanto sentado), para onde olha e quando andou pela última vez. */
  x: number;
  y: number;
  fx: number;
  fy: number;
  movedAt: number;
  /** Distância (px) que ainda pode andar: cresce com o tempo, gasta a cada passo aceito. Absorve pacotes que chegam colados após atraso de rede. */
  moveCredit: number;
  lastEmoteAt: number;
  /** Está no chat de voz do salão. */
  inVoice: boolean;
}

export interface HallRecord {
  code: string;
  hostId: string;
  members: MemberRecord[];
  /** Código da sala de cada mesa (null = mesa livre). */
  tables: Array<string | null>;
  createdAt: number;
  lastActivity: number;
  /** Contador das provocações do salão. */
  emoteSeq: number;
  /** Só nas Mesas Reservadas: nome e cadeado. O código é fixo e a reserva vive em reserved.ts. */
  reserved?: ReservedInfo;
}

export interface HallManagerOptions {
  now?: () => number;
  /** Quanto tempo alguém desconectado mantém o lugar no salão. */
  graceMs?: number;
  /** Quanto tempo um salão vazio de gente conectada continua existindo. */
  idleMs?: number;
  maxHalls?: number;
}

const fail = (code: ErrorCode, message: string): { ok: false; code: ErrorCode; message: string } => ({ ok: false, code, message });

export class HallManager {
  private readonly halls = new Map<string, HallRecord>();
  private readonly byToken = new Map<string, { hall: HallRecord; member: MemberRecord }>();
  private readonly bySocket = new Map<string, string>();
  private readonly now: () => number;
  private readonly graceMs: number;
  private readonly idleMs: number;
  private readonly maxHalls: number;

  private readonly rooms: RoomManager;
  /** Códigos de Mesas Reservadas (não podem ser sorteados para salões comuns). */
  isReservedCode: (code: string) => boolean = () => false;

  constructor(rooms: RoomManager, opts: HallManagerOptions = {}) {
    this.rooms = rooms;
    this.now = opts.now ?? Date.now;
    this.graceMs = opts.graceMs ?? 120_000;
    this.idleMs = opts.idleMs ?? 10 * 60_000;
    this.maxHalls = opts.maxHalls ?? 500;
  }

  get size(): number {
    return this.halls.size;
  }

  all(): HallRecord[] {
    return [...this.halls.values()];
  }

  get(code: string): HallRecord | undefined {
    return this.halls.get(code);
  }

  getByToken(token: string): { hall: HallRecord; member: MemberRecord } | undefined {
    return this.byToken.get(token);
  }

  /** Salão e mesa a que uma sala pertence. */
  byRoomCode(roomCode: string): HallRecord | undefined {
    for (const h of this.halls.values()) if (h.tables.includes(roomCode)) return h;
    return undefined;
  }

  // ---------------------------------------------------------------- entrada

  create(nicknameRaw: unknown, socketId: string, look?: unknown, fixed?: { code: string; info: ReservedInfo }): Result<{ hall: HallRecord; member: MemberRecord }> {
    const nick = validateNickname(nicknameRaw);
    if (!nick.ok) return fail('INVALID_NICKNAME', nick.message);
    if (this.halls.size >= this.maxHalls) return fail('SERVER_BUSY', 'O servidor está cheio no momento. Tente novamente em instantes.');
    const t = this.now();
    if (fixed && this.halls.has(fixed.code)) return fail('INVALID_INPUT', 'Esta mesa já está aberta.');
    const hall: HallRecord = {
      code: fixed?.code ?? this.generateCode(),
      hostId: '',
      members: [],
      tables: Array.from({ length: HALL_TABLE_COUNT }, () => null),
      createdAt: t,
      lastActivity: t,
      emoteSeq: 0,
      ...(fixed ? { reserved: fixed.info } : {}),
    };
    this.halls.set(hall.code, hall);
    const member = this.addMember(hall, nick.value, socketId, look);
    hall.hostId = member.id;
    return { ok: true, value: { hall, member } };
  }

  join(codeRaw: unknown, nicknameRaw: unknown, socketId: string, look?: unknown): Result<{ hall: HallRecord; member: MemberRecord }> {
    const code = normalizeRoomCode(codeRaw);
    const hall = code ? this.halls.get(code) : undefined;
    if (!hall) return fail('HALL_NOT_FOUND', 'Salão não encontrado. Confira o link ou o código.');
    this.reconcile(hall);
    if (hall.members.length >= HALL_MAX_MEMBERS) {
      return fail('HALL_FULL', `O salão está cheio (máximo de ${HALL_MAX_MEMBERS} pessoas).`);
    }
    const nick = validateNickname(nicknameRaw);
    if (!nick.ok) return fail('INVALID_NICKNAME', nick.message);
    const lowered = nick.value.toLocaleLowerCase('pt-BR');
    if (hall.members.some((m) => m.nickname.toLocaleLowerCase('pt-BR') === lowered)) {
      return fail('NICKNAME_TAKEN', 'Já existe alguém com esse apelido no salão.');
    }
    const member = this.addMember(hall, nick.value, socketId, look);
    // Mesa reservada reaberta: quem chega primeiro vira o anfitrião.
    if (!hall.members.some((m) => m.id === hall.hostId)) hall.hostId = member.id;
    return { ok: true, value: { hall, member } };
  }

  /** Mesa reservada: garante que o salão vivo existe (vazio, se ninguém abriu ainda) e atualiza nome/cadeado. */
  ensureFixed(code: string, info: ReservedInfo): HallRecord | null {
    let hall = this.halls.get(code);
    if (!hall) {
      if (this.halls.size >= this.maxHalls) return null;
      const t = this.now();
      hall = { code, hostId: '', members: [], tables: Array.from({ length: HALL_TABLE_COUNT }, () => null), createdAt: t, lastActivity: t, emoteSeq: 0, reserved: info };
      this.halls.set(code, hall);
    } else hall.reserved = info;
    return hall;
  }

  /** Pessoas dentro do salão vivo desse código (0 se não está aberto). */
  occupancy(code: string): number {
    return this.halls.get(code)?.members.length ?? 0;
  }

  /** Retoma a vaga pelo token (recarregar a página, queda de rede). */
  resume(token: unknown, socketId: string): Result<{ hall: HallRecord; member: MemberRecord; replacedSocketId: string | null }> {
    if (typeof token !== 'string' || token.length === 0 || token.length > 128) return fail('SESSION_INVALID', 'Sessão inválida.');
    const entry = this.byToken.get(token);
    if (!entry) return fail('SESSION_INVALID', 'Sua sessão expirou ou o salão não existe mais.');
    const { hall, member } = entry;
    const previous = member.socketId;
    if (previous && previous !== socketId) this.bySocket.delete(previous);
    member.socketId = socketId;
    member.connected = true;
    member.disconnectedAt = null;
    this.bySocket.set(socketId, token);
    hall.lastActivity = this.now();
    this.reconcile(hall);
    return { ok: true, value: { hall, member, replacedSocketId: previous && previous !== socketId ? previous : null } };
  }

  // ---------------------------------------------------------------- saída

  /** Um socket caiu: a pessoa continua no salão por um tempo. Devolve o salão afetado. */
  disconnect(socketId: string): HallRecord | null {
    const token = this.bySocket.get(socketId);
    if (!token) return null;
    this.bySocket.delete(socketId);
    const entry = this.byToken.get(token);
    if (!entry || entry.member.socketId !== socketId) return null;
    entry.member.connected = false;
    entry.member.inVoice = false; // sem conexão não há voz; ao voltar, entra de novo
    entry.member.socketId = null;
    entry.member.disconnectedAt = this.now();
    entry.hall.lastActivity = this.now();
    return entry.hall;
  }

  /**
   * Tira a pessoa do salão (quem chama já cuidou de levantá-la da mesa).
   * Devolve o salão, ou null se ficou vazio e foi apagado.
   */
  leave(token: unknown): Result<{ hall: HallRecord | null; member: MemberRecord }> {
    const entry = typeof token === 'string' ? this.byToken.get(token) : undefined;
    if (!entry) return fail('NOT_IN_HALL', 'Você não está em nenhum salão.');
    const { hall, member } = entry;
    this.removeMember(hall, member);
    if (hall.members.length === 0) {
      this.halls.delete(hall.code);
      return { ok: true, value: { hall: null, member } };
    }
    if (hall.hostId === member.id) hall.hostId = hall.members[0]!.id;
    return { ok: true, value: { hall, member } };
  }

  // ---------------------------------------------------------------- mesas

  /**
   * Senta numa mesa. Mesa livre: abre um jogo novo (`gameId`). Mesa em espera: entra nela.
   * Devolve a sala da mesa e a ficha do jogador nela.
   */
  sit(token: unknown, tableRaw: unknown, gameIdRaw: unknown): Result<{ hall: HallRecord; member: MemberRecord; room: RoomRecord; player: PlayerRecord }> {
    const entry = typeof token === 'string' ? this.byToken.get(token) : undefined;
    if (!entry) return fail('NOT_IN_HALL', 'Você não está em nenhum salão.');
    const { hall, member } = entry;
    this.reconcile(hall);
    if (typeof tableRaw !== 'number' || !Number.isInteger(tableRaw) || tableRaw < 0 || tableRaw >= HALL_TABLE_COUNT) {
      return fail('BAD_TABLE', 'Essa mesa não existe.');
    }
    if (member.table !== null) return fail('ALREADY_IN_ROOM', 'Você já está sentado numa mesa.');
    if (!member.socketId) return fail('PLAYER_DISCONNECTED', 'Sem conexão.');

    const code = hall.tables[tableRaw] ?? null;
    let res: Result<{ room: RoomRecord; player: PlayerRecord }>;
    if (code === null) {
      if (!isGameId(gameIdRaw)) return fail('INVALID_INPUT', 'Escolha o jogo da mesa.');
      res = this.rooms.createRoom(member.nickname, member.socketId, gameIdRaw, member.look);
    } else {
      const room = this.rooms.get(code);
      if (room && room.status !== 'lobby') return fail('TABLE_BUSY', 'Esta mesa já está jogando.');
      if (room && room.players.length >= GAME_LIMITS[room.gameId].max) return fail('ROOM_FULL', 'Esta mesa está cheia.');
      res = this.rooms.joinRoom(code, member.nickname, member.socketId, member.look);
    }
    if (!res.ok) return res;

    const { room, player } = res.value;
    hall.tables[tableRaw] = room.code;
    member.table = tableRaw;
    member.roomCode = room.code;
    member.roomToken = player.token;
    member.playerId = player.id;
    hall.lastActivity = this.now();
    return { ok: true, value: { hall, member, room, player } };
  }

  /** Troca o personagem (e o da mesa, se a partida ainda não começou). */
  setLook(token: unknown, look: unknown): Result<{ hall: HallRecord; member: MemberRecord; seated: boolean }> {
    const entry = typeof token === 'string' ? this.byToken.get(token) : undefined;
    if (!entry) return fail('NOT_IN_HALL', 'Você não está em nenhum salão.');
    const parsed = parseAppearance(look);
    if (!parsed) return fail('INVALID_LOOK', 'Aparência inválida.');
    const { hall, member } = entry;
    member.look = parsed;
    hall.lastActivity = this.now();
    let seated = false;
    if (member.roomToken) {
      const r = this.rooms.setLook(member.roomToken, parsed);
      seated = r.ok; // só vale antes da partida; no salão o novo visual aparece mesmo assim
    }
    return { ok: true, value: { hall, member, seated } };
  }

  // ---------------------------------------------------------------- andar

  /**
   * Confere um passo de quem anda: precisa estar em pé, o destino precisa ser chão livre e a
   * distância cabe na velocidade permitida. Aceito → move; recusado → o chamador manda a posição certa.
   */
  move(token: unknown, x: unknown, y: unknown): { ok: boolean; hall: HallRecord; member: MemberRecord } | null {
    const entry = typeof token === 'string' ? this.byToken.get(token) : undefined;
    if (!entry) return null;
    const { hall, member } = entry;
    if (typeof x !== 'number' || typeof y !== 'number') return { ok: false, hall, member };
    const t = this.now();
    const dt = member.movedAt === 0 ? 100 : Math.min(1500, Math.max(0, t - member.movedAt));
    member.movedAt = t;
    member.moveCredit = Math.min(HALL_SPEED * 1.5 * 1.6, member.moveCredit + (HALL_SPEED * dt) / 1000 * 1.6);
    if (member.table !== null) return { ok: false, hall, member };
    const dist = Math.hypot(x - member.x, y - member.y);
    const allowed = member.moveCredit + 8;
    if (!hallWalkable(x, y) || dist > allowed) return { ok: false, hall, member };
    if (dist > 0.5) {
      member.fx = (x - member.x) / dist;
      member.fy = (y - member.y) / dist;
    }
    member.x = x;
    member.y = y;
    member.moveCredit = Math.max(0, member.moveCredit - dist);
    hall.lastActivity = t;
    return { ok: true, hall, member };
  }

  positions(hall: HallRecord): HallPos[] {
    return hall.members.map((m) => ({ id: m.id, x: Math.round(m.x), y: Math.round(m.y), fx: Math.round(m.fx * 100) / 100, fy: Math.round(m.fy * 100) / 100 }));
  }

  /** Valida uma provocação em emoji no salão e devolve o que deve ser enviado a todos. */
  emote(token: unknown, emoji: unknown, toId: unknown): Result<{ hall: HallRecord; emote: EmotePayload }> {
    const entry = typeof token === 'string' ? this.byToken.get(token) : undefined;
    if (!entry) return fail('NOT_IN_HALL', 'Você não está em nenhum salão.');
    const { hall, member } = entry;
    if (!isEmote(emoji)) return fail('INVALID_EMOTE', 'Emoji não permitido.');
    let target: string | null = null;
    if (toId !== undefined && toId !== null) {
      const t = typeof toId === 'string' ? hall.members.find((m) => m.id === toId) : undefined;
      if (!t || t.id === member.id) return fail('INVALID_EMOTE', 'Alvo inválido.');
      target = t.id;
    }
    const now = this.now();
    if (now - member.lastEmoteAt < EMOTE_COOLDOWN_MS) return fail('RATE_LIMITED', 'Calma! Espere um instante para provocar de novo.');
    member.lastEmoteAt = now;
    hall.lastActivity = now;
    hall.emoteSeq += 1;
    return { ok: true, value: { hall, emote: { fromId: member.id, toId: target, emoji, n: hall.emoteSeq } } };
  }

  // ---------------------------------------------------------------- voz

  /** Entra na voz. Devolve quem já estava (para quem entra ligar para eles). */
  voiceJoin(token: unknown): Result<{ hall: HallRecord; member: MemberRecord; peers: string[] }> {
    const entry = typeof token === 'string' ? this.byToken.get(token) : undefined;
    if (!entry) return fail('NOT_IN_HALL', 'Você não está em nenhum salão.');
    const { hall, member } = entry;
    const peers = hall.members.filter((m) => m.inVoice && m.connected && m.id !== member.id).map((m) => m.id);
    member.inVoice = true;
    hall.lastActivity = this.now();
    return { ok: true, value: { hall, member, peers } };
  }

  voiceLeave(token: unknown): Result<{ hall: HallRecord }> {
    const entry = typeof token === 'string' ? this.byToken.get(token) : undefined;
    if (!entry) return fail('NOT_IN_HALL', 'Você não está em nenhum salão.');
    entry.member.inVoice = false;
    return { ok: true, value: { hall: entry.hall } };
  }

  voiceIds(hall: HallRecord): string[] {
    return hall.members.filter((m) => m.inVoice && m.connected).map((m) => m.id);
  }

  /** Quem deve receber um sinal de voz de `token` para `toId` (os dois precisam estar na voz, no mesmo salão). */
  voiceTarget(token: unknown, toId: unknown): { from: MemberRecord; to: MemberRecord } | null {
    const entry = typeof token === 'string' ? this.byToken.get(token) : undefined;
    if (!entry || !entry.member.inVoice || typeof toId !== 'string') return null;
    const to = entry.hall.members.find((m) => m.id === toId);
    if (!to || !to.inVoice || !to.connected || !to.socketId || to.id === entry.member.id) return null;
    return { from: entry.member, to };
  }

  // ---------------------------------------------------------------- manutenção

  /**
   * Chamar periodicamente. Devolve os salões que mudaram e os apagados, e quem foi tirado do salão
   * (para o chamador levantá-los das mesas).
   */
  sweep(): { changed: string[]; removed: string[]; expired: MemberRecord[] } {
    const changed: string[] = [];
    const removed: string[] = [];
    const expired: MemberRecord[] = [];
    const t = this.now();
    for (const hall of [...this.halls.values()]) {
      const gone = hall.members.filter((m) => !m.connected && m.disconnectedAt !== null && t - m.disconnectedAt >= this.graceMs);
      for (const m of gone) {
        this.removeMember(hall, m);
        expired.push(m);
      }
      if (hall.members.length === 0) {
        this.halls.delete(hall.code);
        removed.push(hall.code);
        continue;
      }
      if (gone.length > 0) {
        if (gone.some((m) => m.id === hall.hostId)) hall.hostId = hall.members[0]!.id;
        changed.push(hall.code);
      }
      const anyoneHere = hall.members.some((m) => m.connected);
      if (!anyoneHere && t - hall.lastActivity > this.idleMs) {
        for (const m of [...hall.members]) {
          this.removeMember(hall, m);
          expired.push(m);
        }
        this.halls.delete(hall.code);
        removed.push(hall.code);
        const i = changed.indexOf(hall.code);
        if (i >= 0) changed.splice(i, 1);
      }
    }
    return { changed, removed, expired };
  }

  // ---------------------------------------------------------------- visão pública

  /** Acerta o que ficou velho: mesas cujas salas sumiram e pessoas que já não estão na sala da mesa. */
  reconcile(hall: HallRecord): void {
    for (let i = 0; i < hall.tables.length; i++) {
      const code = hall.tables[i];
      if (code === null) continue;
      const room = this.rooms.get(code);
      if (!room || room.players.every((p) => p.abandoned)) hall.tables[i] = null;
    }
    for (const m of hall.members) {
      if (m.table === null) continue;
      const code = hall.tables[m.table];
      const room = code ? this.rooms.get(code) : undefined;
      const seated = room && code === m.roomCode && room.players.some((p) => p.id === m.playerId && !p.abandoned);
      if (!seated) {
        m.table = null;
        m.roomCode = null;
        m.roomToken = null;
        m.playerId = null;
      }
    }
  }

  view(hall: HallRecord): HallView {
    this.reconcile(hall);
    const members: HallMember[] = hall.members.map((m) => ({
      id: m.id,
      nickname: m.nickname,
      look: m.look,
      connected: m.connected,
      table: m.table,
      isHost: m.id === hall.hostId,
    }));
    const tables: HallTable[] = hall.tables.map((code, index) => {
      const room = code ? this.rooms.get(code) : undefined;
      if (!room) return { index, gameId: null, status: 'free', memberIds: [], hostId: null, maxPlayers: MAX_PLAYERS };
      const byPlayer = new Map(hall.members.filter((m) => m.playerId).map((m) => [m.playerId!, m.id]));
      const ids = room.players.filter((p) => !p.abandoned).map((p) => byPlayer.get(p.id)).filter((x): x is string => !!x);
      return {
        index,
        gameId: room.gameId,
        status: room.status,
        memberIds: ids,
        hostId: byPlayer.get(room.hostId) ?? null,
        maxPlayers: GAME_LIMITS[room.gameId].max,
      };
    });
    return { code: hall.code, maxMembers: HALL_MAX_MEMBERS, members, tables, ...(hall.reserved ? { reserved: hall.reserved } : {}) };
  }

  // ---------------------------------------------------------------- internos

  private addMember(hall: HallRecord, nickname: string, socketId: string, look?: unknown): MemberRecord {
    const t = this.now();
    const member: MemberRecord = {
      id: randomBytes(6).toString('hex'),
      token: randomBytes(24).toString('hex'),
      nickname,
      look: parseAppearance(look) ?? randomAppearance(() => randomInt(1_000_000) / 1_000_000),
      socketId,
      connected: true,
      disconnectedAt: null,
      joinedAt: t,
      table: null,
      roomCode: null,
      roomToken: null,
      playerId: null,
      ...this.spawnFor(hall),
      fx: 0,
      fy: 1,
      movedAt: 0,
      moveCredit: 0,
      lastEmoteAt: 0,
      inVoice: false,
    };
    hall.members.push(member);
    hall.lastActivity = t;
    this.byToken.set(member.token, { hall, member });
    this.bySocket.set(socketId, member.token);
    return member;
  }

  /** Primeiro ponto de chegada que ninguém está ocupando. */
  private spawnFor(hall: HallRecord): { x: number; y: number } {
    const free = HALL_SPAWNS.find((s) => !hall.members.some((m) => Math.hypot(m.x - s.x, m.y - s.y) < 30));
    return free ? { x: free.x, y: free.y } : { ...HALL_SPAWNS[hall.members.length % HALL_SPAWNS.length]! };
  }

  private removeMember(hall: HallRecord, member: MemberRecord): void {
    hall.members = hall.members.filter((m) => m !== member);
    this.byToken.delete(member.token);
    if (member.socketId && this.bySocket.get(member.socketId) === member.token) this.bySocket.delete(member.socketId);
    hall.lastActivity = this.now();
  }

  private generateCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
      if (!this.halls.has(code) && !this.isReservedCode(code)) return code;
    }
  }
}
