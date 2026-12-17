import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { Server } from 'socket.io';
import { HALL_MAX_MEMBERS, HARDCORE_OFFER_MS, UNO_WINDOW_MS, isGameId, normalizeRoomCode, parseVoiceSignal, validateNickname } from '@boteco/shared';
import type { Socket } from 'socket.io';
import type {
  Ack,
  ClientToServerEvents,
  ErrorCode,
  Color,
  GameAction,
  GameId,
  HallJoinedPayload,
  JoinedPayload,
  VoiceIceServer,
  MediaState,
  ChessAction,
  TelAction,
  PresAction,
  ServerToClientEvents,
  StealKind,
} from '@boteco/shared';
import {
  applyAction,
  applyChessAction,
  applyTelAction,
  createTelefone,
  getTelView,
  msUntilTelTick,
  removeTelPlayer,
  tickTelefone,
  applyPresAction,
  closeUnoWindow,
  createChess,
  createGame,
  createPresidente,
  expireGiveBack,
  expireOffer,
  getChessView,
  getPlayerView,
  getPresView,
  msUntilFlag,
  removeChessPlayer,
  removePlayer,
  removePresPlayer,
  tickChess,
} from '@boteco/engine';
import type { ChessState, GameState, PresState, TelState } from '@boteco/engine';
import { HallManager } from './hall.ts';
import { ReservedManager, createStoreFromEnv } from './reserved.ts';
import type { HallRecord } from './hall.ts';
import { RoomManager } from './rooms.ts';
import type { PlayerRecord, Result, RoomRecord } from './rooms.ts';
import { MediaManager, youtubeTitle } from './media.ts';
import { UnoClock } from './unoClock.ts';

type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

const PORT = Number(process.env.PORT ?? 3001);
const CLIENT_DIST = resolve(process.env.CLIENT_DIST ?? join(import.meta.dirname, '../../client/dist'));
const CORS_ORIGIN = process.env.CORS_ORIGIN; // vazio = mesma origem (recomendado)

const rooms = new RoomManager({
  removeAfterMs: Number(process.env.DISCONNECT_REMOVE_MS) || undefined,
});
/** Salões: cada um tem várias mesas; cada mesa com jogo é uma sala acima. */
const halls = new HallManager(rooms);
/** Mesas Reservadas (salões fixos): guardadas no Upstash (UPSTASH_REDIS_REST_URL/TOKEN), em disco (DATA_DIR) ou em arquivo local. */
const reserved = new ReservedManager(createStoreFromEnv(process.env));
halls.isReservedCode = (code) => reserved.has(code);
void reserved.load().then((ok) => {
  if (ok) console.log(`Mesas reservadas carregadas: ${reserved.size} (${reserved.persistent ? 'armazenamento permanente' : 'armazenamento temporário: somem ao reiniciar'})`);
});
/** Uma partida (estado autoritativo) por sala em andamento. Só existe no servidor. */
const games = new Map<string, GameState>();
/** Partidas do Presidente (uma por sala cujo jogo é o Presidente). */
const presGames = new Map<string, PresState>();
/** Partidas de xadrez (uma por sala cujo jogo é o xadrez). */
const chessGames = new Map<string, ChessState>();
/** Partidas do Telefone Sem Fio (uma por sala cujo jogo é o telefone). */
const telGames = new Map<string, TelState>();
/** Temporizadores de fim de etapa do Telefone Sem Fio (um por sala). */
const telTimers = new Map<string, ReturnType<typeof setTimeout>>();
/** Fila do BarTube de cada salão (só na memória): continua tocando quando uma partida começa. */
const media = new MediaManager({ fetchTitle: youtubeTitle });
/** Vencedor da última partida de cada sala: ele começa a próxima ("jogar de novo"). */
const lastWinners = new Map<string, string>();
/** Temporizadores da bandeira do relógio de xadrez (um por sala). */
const chessFlags = new Map<string, ReturnType<typeof setTimeout>>();
/** Relógio das janelas de UNO (3 s): só o servidor mede o tempo. */
const unoClock = new UnoClock();
/** Modo Hardcore: prazo para responder/escolher numa oferta de passar carta (5 s) e para devolver a carta recebida (3 s). */
const hcOfferClock = new UnoClock({ durationMs: HARDCORE_OFFER_MS });
const hcBackClock = new UnoClock({ durationMs: UNO_WINDOW_MS });

// ------------------------------------------------------------------ HTTP estático

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

async function serveStatic(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');

  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('ok');
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end();
    return;
  }

  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    res.end();
    return;
  }

  // Impede "../" e caminhos fora da pasta do cliente.
  let file = normalize(join(CLIENT_DIST, pathname));
  if (file !== CLIENT_DIST && !file.startsWith(CLIENT_DIST + sep)) {
    res.writeHead(403);
    res.end();
    return;
  }

  try {
    let info = await stat(file);
    if (info.isDirectory()) {
      file = join(file, 'index.html');
      info = await stat(file);
    }
  } catch {
    // Rotas do app (ex.: /?sala=ABCDE) caem no index.html; arquivos com extensão ausentes dão 404.
    if (extname(pathname) !== '') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Não encontrado');
      return;
    }
    file = join(CLIENT_DIST, 'index.html');
  }

  try {
    const body = await readFile(file);
    const isHashedAsset = pathname.startsWith('/assets/');
    res.writeHead(200, {
      'Content-Type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Cache-Control': isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Cliente ainda não foi compilado. Rode "npm run build".');
  }
}

const httpServer = createServer((req, res) => {
  serveStatic(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
});

// ------------------------------------------------------------------ Socket.IO

const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  maxHttpBufferSize: 160_000, // só o desenho do Telefone Sem Fio chega perto disso (cleanStrokes limita a 8 mil pontos)
  pingInterval: 10_000,
  pingTimeout: 10_000,
  cors: CORS_ORIGIN ? { origin: CORS_ORIGIN.split(',') } : undefined,
});

const channel = (code: string) => `room:${code}`;
const hallChannel = (code: string) => `hall:${code}`;

media.onChange = (code, state) => {
  io.to(hallChannel(code)).emit('media:state', state);
};

const hallSigs = new Map<string, string>();

/** Servidores de rede para o chat de voz: STUN público e, se configurado, TURN (variáveis TURN_URLS, TURN_USERNAME, TURN_CREDENTIAL). */
function iceServers(): VoiceIceServer[] {
  const list: VoiceIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  const urls = (process.env.TURN_URLS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (urls.length > 0) list.push({ urls, username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL });
  return list;
}

function broadcastVoice(hall: HallRecord): void {
  io.to(hallChannel(hall.code)).emit('voice:state', halls.voiceIds(hall));
}

/** Salões em que alguém andou desde o último envio (as posições saem a ~10 por segundo). */
const movedHalls = new Set<string>();

function broadcastHall(hall: HallRecord): void {
  const view = halls.view(hall);
  hallSigs.set(hall.code, JSON.stringify(view));
  io.to(hallChannel(hall.code)).emit('hall:update', view);
}

function broadcast(room: RoomRecord): void {
  io.to(channel(room.code)).emit('room:update', rooms.view(room));
  const hall = halls.byRoomCode(room.code);
  if (hall) broadcastHall(hall); // quem está só no salão vê a mesa mudar
}

/** Envia a um jogador a SUA visão da partida (nunca a de outro). */
function sendGameTo(socketId: string | null, room: RoomRecord, game: GameState, playerId: string): void {
  if (!socketId) return;
  const view = getPlayerView(game, playerId, {
    unoMsLeft: (windowId) => unoClock.msLeft(room.code, windowId),
    hcMsLeft: (id) => hcOfferClock.msLeft(room.code, id) || hcBackClock.msLeft(room.code, id),
  });
  if (view) io.to(socketId).emit('game:state', view);
}

function sendGameToAll(room: RoomRecord): void {
  const game = games.get(room.code);
  if (!game) return;
  for (const p of room.players) {
    if (!p.abandoned) sendGameTo(p.socketId, room, game, p.id);
  }
}

/**
 * Chamar depois de QUALQUER mudança no estado da partida: reconcilia o relógio das janelas de
 * UNO, registra o fim da partida e envia a cada jogador a sua visão atualizada.
 */
function settle(room: RoomRecord): void {
  const game = games.get(room.code);
  if (!game) return;

  const wasPlaying = room.status === 'playing';
  if (game.phase === 'finished') {
    rooms.markFinished(room);
    unoClock.clearRoom(room.code);
    hcOfferClock.clearRoom(room.code);
    hcBackClock.clearRoom(room.code);
    if (game.winnerId) lastWinners.set(room.code, game.winnerId);
  } else {
    hcOfferClock.sync(room.code, game.hc?.offer ? [game.hc.offer.id] : [], (id) => {
      const live = games.get(room.code);
      const liveRoom = rooms.get(room.code);
      if (!live || !liveRoom) return;
      expireOffer(live, id);
      settle(liveRoom);
    });
    hcBackClock.sync(room.code, game.hc?.giveBack ? [game.hc.giveBack.id] : [], (id) => {
      const live = games.get(room.code);
      const liveRoom = rooms.get(room.code);
      if (!live || !liveRoom) return;
      expireGiveBack(live, id);
      settle(liveRoom);
    });
    unoClock.sync(
      room.code,
      game.unoWindows.map((w) => w.id),
      (windowId) => {
        const live = games.get(room.code);
        const liveRoom = rooms.get(room.code);
        if (!live || !liveRoom) return;
        closeUnoWindow(live, windowId); // fim do prazo de 3 s
        settle(liveRoom);
      },
    );
  }
  if (wasPlaying && room.status !== 'playing') broadcast(room);
  sendGameToAll(room);
}

/** Envia a um jogador a SUA visão do Presidente (nunca a de outro). */
function sendPresTo(socketId: string | null, game: PresState, playerId: string): void {
  if (!socketId) return;
  const view = getPresView(game, playerId);
  if (view) io.to(socketId).emit('pres:state', view);
}

function sendPresToAll(room: RoomRecord): void {
  const game = presGames.get(room.code);
  if (!game) return;
  for (const p of room.players) {
    if (!p.abandoned) sendPresTo(p.socketId, game, p.id);
  }
}

/** Depois de QUALQUER mudança no Presidente: registra o fim do jogo e envia as visões. */
function settlePres(room: RoomRecord): void {
  const game = presGames.get(room.code);
  if (!game) return;
  const wasPlaying = room.status === 'playing';
  if (game.phase === 'gameOver') {
    rooms.markFinished(room);
    if (game.winnerId) lastWinners.set(room.code, game.winnerId);
  }
  if (wasPlaying && room.status !== 'playing') broadcast(room);
  sendPresToAll(room);
}

/** Envia a um jogador a SUA visão do xadrez. */
function sendChessTo(socketId: string | null, game: ChessState, playerId: string): void {
  if (!socketId) return;
  const view = getChessView(game, playerId);
  if (view) io.to(socketId).emit('chess:state', view);
}

/** Agenda o instante em que a bandeira do lado da vez cai (o servidor é quem manda no relógio). */
function scheduleChessFlag(room: RoomRecord, game: ChessState): void {
  const old = chessFlags.get(room.code);
  if (old) clearTimeout(old);
  chessFlags.delete(room.code);
  const left = msUntilFlag(game, Date.now());
  if (left === null) return;
  const timer = setTimeout(() => {
    chessFlags.delete(room.code);
    const g = chessGames.get(room.code);
    if (!g || g !== game) return;
    tickChess(g, Date.now());
    if ((g.phase as string) === 'finished' || msUntilFlag(g, Date.now()) !== null) settleChess(room);
  }, left + 25);
  chessFlags.set(room.code, timer);
}

/** Depois de QUALQUER mudança no xadrez: registra o fim da partida e envia as visões. */
function settleChess(room: RoomRecord): void {
  const game = chessGames.get(room.code);
  if (!game) return;
  const wasPlaying = room.status === 'playing';
  if (game.phase === 'finished') rooms.markFinished(room);
  scheduleChessFlag(room, game);
  if (wasPlaying && room.status !== 'playing') broadcast(room);
  for (const p of room.players) if (!p.abandoned) sendChessTo(p.socketId, game, p.id);
}

/** Envia a um jogador a SUA visão do Telefone Sem Fio (só o que ele pode ver agora). */
function sendTelTo(socketId: string | null, game: TelState, playerId: string): void {
  if (!socketId) return;
  const view = getTelView(game, playerId);
  if (view) io.to(socketId).emit('tel:state', view);
}

/** Agenda o fechamento da etapa (prazo + tolerância): o servidor é quem manda no tempo. */
function scheduleTel(room: RoomRecord, game: TelState): void {
  const old = telTimers.get(room.code);
  if (old) clearTimeout(old);
  telTimers.delete(room.code);
  const left = msUntilTelTick(game, Date.now());
  if (left === null) return;
  const timer = setTimeout(() => {
    telTimers.delete(room.code);
    const g = telGames.get(room.code);
    if (!g || g !== game) return;
    tickTelefone(g, Date.now());
    settleTel(room);
  }, left + 25);
  telTimers.set(room.code, timer);
}

/** Depois de QUALQUER mudança no Telefone Sem Fio: registra o fim e envia as visões. */
function settleTel(room: RoomRecord): void {
  const game = telGames.get(room.code);
  if (!game) return;
  const wasPlaying = room.status === 'playing';
  if (game.phase === 'finished') rooms.markFinished(room);
  scheduleTel(room, game);
  if (wasPlaying && room.status !== 'playing') broadcast(room);
  for (const p of room.players) if (!p.abandoned) sendTelTo(p.socketId, game, p.id);
}

/** Reconcilia a partida da sala, seja qual for o jogo. */
function settleRoom(room: RoomRecord): void {
  if (room.gameId === 'telefone') settleTel(room);
  else if (room.gameId === 'xadrez') settleChess(room);
  else if (room.gameId === 'presidente') settlePres(room);
  else settle(room);
}

function dropGame(code: string, forgetWinner = true): void {
  games.delete(code);
  presGames.delete(code);
  chessGames.delete(code);
  telGames.delete(code);
  const telTimer = telTimers.get(code);
  if (telTimer) clearTimeout(telTimer);
  telTimers.delete(code);
  const flag = chessFlags.get(code);
  if (flag) clearTimeout(flag);
  chessFlags.delete(code);
  if (forgetWinner) lastWinners.delete(code);
  unoClock.clearRoom(code);
  hcOfferClock.clearRoom(code);
  hcBackClock.clearRoom(code);
}

function failure(code: ErrorCode, message: string): Extract<Ack, { ok: false }> {
  return { ok: false, code, message };
}

function reply<T extends object>(ack: unknown, res: Ack<T>): void {
  if (typeof ack === 'function') (ack as (r: Ack<T>) => void)(res);
}

/** Limite simples por socket: 30 eventos a cada 10 s. */
function makeLimiter(max = Number(process.env.RATE_LIMIT_MAX) || 30, windowMs = 10_000) {
  let windowStart = Date.now();
  let count = 0;
  return () => {
    const t = Date.now();
    if (t - windowStart > windowMs) {
      windowStart = t;
      count = 0;
    }
    return ++count <= max;
  };
}

/** De onde vem a conexão (por trás do proxy do Render vale o primeiro IP do x-forwarded-for). */
function originOf(socket: GameSocket): string {
  const fwd = socket.handshake.headers['x-forwarded-for'];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim();
  return first || socket.handshake.address || 'desconhecido';
}

function tokenOf(socket: GameSocket): string | null {
  const t = socket.data.token as unknown;
  return typeof t === 'string' ? t : null;
}

function bind(socket: GameSocket, room: RoomRecord, player: PlayerRecord): JoinedPayload {
  socket.data.token = player.token;
  void socket.join(channel(room.code));
  return {
    session: { token: player.token, playerId: player.id, roomCode: room.code },
    room: rooms.view(room),
  };
}

function hallTokenOf(socket: GameSocket): string | null {
  const t = socket.data.hallToken as unknown;
  return typeof t === 'string' ? t : null;
}

function bindHall(socket: GameSocket, hall: HallRecord, memberToken: string, memberId: string, table: JoinedPayload | null): HallJoinedPayload {
  socket.data.hallToken = memberToken;
  void socket.join(hallChannel(hall.code));
  socket.emit('media:state', media.state(hall.code)); // quem entra já recebe o que está tocando
  socket.emit('hall:moves', halls.positions(hall));
  socket.emit('voice:state', halls.voiceIds(hall));
  movedHalls.add(hall.code);
  return { session: { token: memberToken, memberId, code: hall.code }, hall: halls.view(hall), table };
}

/** Levanta da mesa: a vaga some (ou vira abandono, no meio da partida) e o motor ajusta o jogo. */
function leaveSeat(token: string): { ok: boolean; code?: string; message?: string; errorCode?: ErrorCode } {
  const entry = rooms.getByToken(token);
  const code = entry?.room.code;
  const playerId = entry?.player.id;
  const hall = code ? halls.byRoomCode(code) : undefined;
  const res = rooms.leave(token);
  if (!res.ok) return { ok: false, errorCode: res.code, message: res.message };
  const room = res.value.room;
  if (!room) {
    if (code) dropGame(code);
    if (hall) broadcastHall(hall);
    return { ok: true, code };
  }
  // Abandono no meio da partida: a mão volta ao monte e a vez é ajustada pelo motor.
  const game = games.get(room.code);
  if (game && playerId) removePlayer(game, playerId);
  const pres = presGames.get(room.code);
  if (pres && playerId) removePresPlayer(pres, playerId);
  const chess = chessGames.get(room.code);
  if (chess && playerId) removeChessPlayer(chess, playerId);
  const tel = telGames.get(room.code);
  if (tel && playerId) removeTelPlayer(tel, playerId);
  broadcast(room);
  settleRoom(room);
  return { ok: true, code };
}

/** Quem volta no meio da partida recebe de novo a sua mão e o estado da mesa. */
function resendGameState(socket: GameSocket, room: RoomRecord, player: PlayerRecord): void {
  const game = games.get(room.code);
  if (game) sendGameTo(socket.id, room, game, player.id);
  const pres = presGames.get(room.code);
  if (pres) sendPresTo(socket.id, pres, player.id);
  const chess = chessGames.get(room.code);
  if (chess) sendChessTo(socket.id, chess, player.id);
  const tel = telGames.get(room.code);
  if (tel) sendTelTo(socket.id, tel, player.id);
}

function unbind(socket: GameSocket, code: string): void {
  socket.data.token = null;
  void socket.leave(channel(code));
}

io.on('connection', (socket: GameSocket) => {
  const allowed = makeLimiter();
  socket.data.token = null;
  socket.data.hallToken = null;

  /** Executa o handler só se o socket não estourou o limite. */
  const guard =
    <A extends unknown[]>(handler: (...args: A) => void) =>
    (...args: A): void => {
      const ack = args[args.length - 1];
      if (!allowed()) {
        reply(ack, failure('RATE_LIMITED', 'Muitas ações em pouco tempo. Calma aí!'));
        return;
      }
      try {
        handler(...args);
      } catch (err) {
        console.error('[erro no handler]', err);
        reply(ack, failure('INVALID_INPUT', 'Não foi possível processar a ação.'));
      }
    };

  const respondJoined = (ack: unknown, result: Result<{ room: RoomRecord; player: PlayerRecord }>) => {
    if (!result.ok) return reply(ack, failure(result.code, result.message));
    const { room, player } = result.value;
    const payload = bind(socket, room, player);
    reply(ack, { ok: true, ...payload });
    broadcast(room);
  };

  socket.on(
    'room:create',
    guard((payload: { nickname: string; gameId?: GameId; look?: unknown }, ack: unknown) => {
      if (tokenOf(socket)) return reply(ack, failure('ALREADY_IN_ROOM', 'Você já está em uma sala.'));
      const gameId: GameId = isGameId(payload?.gameId) ? payload.gameId : 'uno';
      respondJoined(ack, rooms.createRoom(payload?.nickname, socket.id, gameId, payload?.look));
    }),
  );

  socket.on(
    'room:join',
    guard((payload: { code: string; nickname: string; look?: unknown }, ack: unknown) => {
      if (tokenOf(socket)) return reply(ack, failure('ALREADY_IN_ROOM', 'Você já está em uma sala.'));
      respondJoined(ack, rooms.joinRoom(payload?.code, payload?.nickname, socket.id, payload?.look));
    }),
  );

  socket.on(
    'player:look',
    guard((payload: { look: unknown }, ack: unknown) => {
      const token = tokenOf(socket);
      if (!token) return reply(ack, failure('NOT_IN_ROOM', 'Você não está em nenhuma sala.'));
      const res = rooms.setLook(token, payload?.look);
      if (!res.ok) return reply(ack, failure(res.code, res.message));
      reply(ack, { ok: true });
      broadcast(res.value.room);
    }),
  );

  socket.on(
    'table:emote',
    guard((payload: { emoji: unknown; toId?: unknown }, ack: unknown) => {
      const token = tokenOf(socket);
      if (!token) return reply(ack, failure('NOT_IN_ROOM', 'Você não está em nenhuma sala.'));
      const res = rooms.emote(token, payload?.emoji, payload?.toId);
      if (!res.ok) return reply(ack, failure(res.code, res.message));
      reply(ack, { ok: true });
      io.to(channel(res.value.room.code)).emit('table:emote', res.value.emote);
    }),
  );

  // ---------------------------------------------------------------- salão

  const respondHall = (ack: unknown, res: Result<{ hall: HallRecord; member: { id: string; token: string } }>) => {
    if (!res.ok) return reply(ack, failure(res.code, res.message));
    const { hall, member } = res.value;
    reply(ack, { ok: true, ...bindHall(socket, hall, member.token, member.id, null) });
    broadcastHall(hall);
  };

  socket.on(
    'hall:create',
    guard((payload: { nickname: string; look?: unknown }, ack: unknown) => {
      if (hallTokenOf(socket)) return reply(ack, failure('ALREADY_IN_ROOM', 'Você já está em um salão.'));
      respondHall(ack, halls.create(payload?.nickname, socket.id, payload?.look));
    }),
  );

  socket.on(
    'hall:join',
    guard((payload: { code: string; nickname: string; look?: unknown; password?: unknown }, ack: unknown) => {
      if (hallTokenOf(socket)) return reply(ack, failure('ALREADY_IN_ROOM', 'Você já está em um salão.'));
      const code = normalizeRoomCode(payload?.code);
      // Mesa reservada: confere a senha e (re)abre o salão se estiver fechado.
      if (code && reserved.has(code)) {
        const access = reserved.checkAccess(code, payload?.password);
        if (!access.ok) return reply(ack, failure(access.code, access.message));
        const info = reserved.info(code)!;
        if (!halls.ensureFixed(code, info)) return reply(ack, failure('SERVER_BUSY', 'O servidor está cheio no momento. Tente novamente em instantes.'));
        const res = halls.join(code, payload?.nickname, socket.id, payload?.look);
        if (res.ok) reserved.touch(code);
        return respondHall(ack, res);
      }
      respondHall(ack, halls.join(payload?.code, payload?.nickname, socket.id, payload?.look));
    }),
  );

  socket.on(
    'reserved:list',
    guard((ack: unknown) => {
      const tables = reserved.list((c) => halls.occupancy(c), HALL_MAX_MEMBERS);
      reply(ack, { ok: true, tables, persistent: reserved.persistent });
    }),
  );

  socket.on(
    'reserved:create',
    guard((payload: { name: string; password?: unknown; nickname: string; look?: unknown }, ack: unknown) => {
      void (async () => {
        if (hallTokenOf(socket)) return reply(ack, failure('ALREADY_IN_ROOM', 'Você já está em um salão.'));
        // Confere o apelido antes de gastar uma reserva.
        const nick = validateNickname(payload?.nickname);
        if (!nick.ok) return reply(ack, failure('INVALID_NICKNAME', nick.message));
        const origin = originOf(socket);
        const made = await reserved.create(payload?.name, payload?.password, origin, (c) => halls.get(c) !== undefined);
        if (!made.ok) return reply(ack, failure(made.code, made.message));
        const { record, ownerKey } = made.value;
        const res = halls.create(nick.value, socket.id, payload?.look, { code: record.code, info: { name: record.name, locked: record.passHash !== null } });
        if (!res.ok) {
          await reserved.remove(record.code, ownerKey);
          return reply(ack, failure(res.code, res.message));
        }
        const { hall, member } = res.value;
        reply(ack, { ok: true, ...bindHall(socket, hall, member.token, member.id, null), ownerKey });
        broadcastHall(hall);
      })();
    }),
  );

  socket.on(
    'reserved:update',
    guard((payload: { code: string; ownerKey: string; name?: unknown; password?: unknown }, ack: unknown) => {
      void (async () => {
        const code = normalizeRoomCode(payload?.code);
        if (!code) return reply(ack, failure('HALL_NOT_FOUND', 'Mesa não encontrada.'));
        const res = await reserved.update(code, payload?.ownerKey, { name: payload?.name, password: payload?.password });
        if (!res.ok) return reply(ack, failure(res.code, res.message));
        const hall = halls.get(code);
        if (hall) {
          hall.reserved = reserved.info(code)!;
          broadcastHall(hall);
        }
        reply(ack, { ok: true });
      })();
    }),
  );

  socket.on(
    'reserved:delete',
    guard((payload: { code: string; ownerKey: string }, ack: unknown) => {
      void (async () => {
        const code = normalizeRoomCode(payload?.code);
        if (!code) return reply(ack, failure('HALL_NOT_FOUND', 'Mesa não encontrada.'));
        const res = await reserved.remove(code, payload?.ownerKey);
        if (!res.ok) return reply(ack, failure(res.code, res.message));
        const hall = halls.get(code);
        if (hall) {
          delete hall.reserved; // quem está dentro continua até sair; depois a mesa não volta mais
          broadcastHall(hall);
        }
        reply(ack, { ok: true });
      })();
    }),
  );

  socket.on(
    'hall:resume',
    guard((payload: { token: string }, ack: unknown) => {
      const res = halls.resume(payload?.token, socket.id);
      if (!res.ok) return reply(ack, failure(res.code, res.message));
      const { hall, member, replacedSocketId } = res.value;
      if (replacedSocketId) {
        // Outra aba/dispositivo estava com esta sessão: avisa e derruba.
        const old = io.sockets.sockets.get(replacedSocketId);
        if (old) {
          old.data.token = null;
          old.data.hallToken = null;
          old.emit('session:replaced');
          old.disconnect(true);
        }
      }
      let table: JoinedPayload | null = null;
      let seat: { room: RoomRecord; player: PlayerRecord } | null = null;
      if (member.roomToken) {
        const rr = rooms.resume(member.roomToken, socket.id);
        if (rr.ok) {
          seat = { room: rr.value.room, player: rr.value.player };
          table = bind(socket, rr.value.room, rr.value.player);
        }
      }
      reply(ack, { ok: true, ...bindHall(socket, hall, member.token, member.id, table) });
      broadcastHall(hall);
      if (seat) {
        broadcast(seat.room);
        resendGameState(socket, seat.room, seat.player);
      }
    }),
  );

  socket.on(
    'hall:sit',
    guard((payload: { table: number; gameId?: GameId }, ack: unknown) => {
      const token = hallTokenOf(socket);
      if (!token) return reply(ack, failure('NOT_IN_HALL', 'Você não está em nenhum salão.'));
      const res = halls.sit(token, payload?.table, payload?.gameId);
      if (!res.ok) return reply(ack, failure(res.code, res.message));
      const { room, player } = res.value;
      reply(ack, { ok: true, ...bind(socket, room, player) });
      broadcast(room);
    }),
  );

  // Andar manda muitos eventos pequenos: tem limite próprio (25 por segundo), fora do geral.
  const moveAllowed = makeLimiter(250, 10_000);
  socket.on('hall:move', (payload: { x?: unknown; y?: unknown }) => {
    if (!moveAllowed()) return;
    try {
      const token = hallTokenOf(socket);
      const res = token ? halls.move(token, payload?.x, payload?.y) : null;
      if (!res) return;
      if (res.ok) movedHalls.add(res.hall.code);
      else {
        // corrige só quem passou do limite (a posição de rotina nunca puxa o boneco de volta)
        socket.emit('hall:correct', { x: Math.round(res.member.x), y: Math.round(res.member.y) });
      }
    } catch (err) {
      console.error('[erro no hall:move]', err);
    }
  });

  socket.on(
    'voice:join',
    guard((ack: unknown) => {
      const token = hallTokenOf(socket);
      if (!token) return reply(ack, failure('NOT_IN_HALL', 'Você não está em nenhum salão.'));
      const res = halls.voiceJoin(token);
      if (!res.ok) return reply(ack, failure(res.code, res.message));
      reply(ack, { ok: true, iceServers: iceServers(), peers: res.value.peers });
      broadcastVoice(res.value.hall);
    }),
  );

  socket.on(
    'voice:leave',
    guard((ack: unknown) => {
      const token = hallTokenOf(socket);
      if (!token) return reply(ack, failure('NOT_IN_HALL', 'Você não está em nenhum salão.'));
      const res = halls.voiceLeave(token);
      if (!res.ok) return reply(ack, failure(res.code, res.message));
      reply(ack, { ok: true });
      broadcastVoice(res.value.hall);
    }),
  );

  // Sinais de voz (ofertas e caminhos de rede) são vários e miúdos: limite próprio, fora do geral.
  const voiceAllowed = makeLimiter(400, 10_000);
  socket.on('voice:signal', (payload: { to?: unknown; data?: unknown }) => {
    if (!voiceAllowed()) return;
    try {
      const token = hallTokenOf(socket);
      const data = parseVoiceSignal(payload?.data);
      const target = token && data ? halls.voiceTarget(token, payload?.to) : null;
      if (!target || !data || !target.to.socketId) return;
      io.to(target.to.socketId).emit('voice:signal', { from: target.from.id, data });
    } catch (err) {
      console.error('[erro no voice:signal]', err);
    }
  });

  socket.on(
    'hall:emote',
    guard((payload: { emoji: unknown; toId?: unknown }, ack: unknown) => {
      const token = hallTokenOf(socket);
      if (!token) return reply(ack, failure('NOT_IN_HALL', 'Você não está em nenhum salão.'));
      const res = halls.emote(token, payload?.emoji, payload?.toId);
      if (!res.ok) return reply(ack, failure(res.code, res.message));
      reply(ack, { ok: true });
      io.to(hallChannel(res.value.hall.code)).emit('hall:emote', res.value.emote);
    }),
  );

  socket.on(
    'hall:look',
    guard((payload: { look: unknown }, ack: unknown) => {
      const token = hallTokenOf(socket);
      if (!token) return reply(ack, failure('NOT_IN_HALL', 'Você não está em nenhum salão.'));
      const res = halls.setLook(token, payload?.look);
      if (!res.ok) return reply(ack, failure(res.code, res.message));
      reply(ack, { ok: true });
      broadcastHall(res.value.hall);
      const rc = res.value.member.roomCode;
      const room = rc ? rooms.get(rc) : undefined;
      if (room && res.value.seated) broadcast(room);
    }),
  );

  socket.on(
    'hall:leave',
    guard((ack: unknown) => {
      const token = hallTokenOf(socket);
      const entry = token ? halls.getByToken(token) : undefined;
      if (!token || !entry) return reply(ack, failure('NOT_IN_HALL', 'Você não está em nenhum salão.'));
      const roomToken = entry.member.roomToken;
      if (roomToken) {
        const rc = entry.member.roomCode;
        leaveSeat(roomToken);
        if (rc) unbind(socket, rc);
      }
      const res = halls.leave(token);
      if (!res.ok) return reply(ack, failure(res.code, res.message));
      void socket.leave(hallChannel(entry.hall.code));
      socket.data.hallToken = null;
      reply(ack, { ok: true });
      if (res.value.hall) {
        broadcastHall(res.value.hall);
        broadcastVoice(res.value.hall);
      }
      else media.clear(entry.hall.code);
    }),
  );

  /** BarTube: todo mundo do salão pode colocar links na fila, pular ou parar. */
  const mediaEntry = (ack: unknown) => {
    const token = hallTokenOf(socket);
    const entry = token ? halls.getByToken(token) : undefined;
    if (!entry) {
      reply(ack, failure('NOT_IN_HALL', 'Você não está em nenhum salão.'));
      return null;
    }
    return { code: entry.hall.code, id: entry.member.id, nickname: entry.member.nickname };
  };
  const mediaReply = (ack: unknown, code: string, res: Result<MediaState>) => {
    if (!res.ok) return reply(ack, failure(res.code, res.message));
    reply(ack, { ok: true });
    io.to(hallChannel(code)).emit('media:state', res.value);
  };

  socket.on(
    'media:add',
    guard((payload: { url: unknown }, ack: unknown) => {
      const entry = mediaEntry(ack);
      if (!entry) return;
      mediaReply(ack, entry.code, media.add(entry.code, entry.id, entry.nickname, payload?.url));
    }),
  );

  socket.on(
    'media:next',
    guard((payload: { uid?: unknown }, ack: unknown) => {
      const entry = mediaEntry(ack);
      if (!entry) return;
      const uid = typeof payload?.uid === 'number' ? payload.uid : undefined;
      mediaReply(ack, entry.code, media.next(entry.code, entry.id, uid));
    }),
  );

  socket.on(
    'media:step',
    guard((payload: { uid?: unknown }, ack: unknown) => {
      const entry = mediaEntry(ack);
      if (!entry) return;
      mediaReply(ack, entry.code, media.step(entry.code, entry.id, payload?.uid));
    }),
  );

  socket.on(
    'media:stop',
    guard((ack: unknown) => {
      const entry = mediaEntry(ack);
      if (!entry) return;
      mediaReply(ack, entry.code, media.stop(entry.code, entry.id));
    }),
  );

  socket.on(
    'media:ended',
    guard((payload: { uid?: unknown }, ack?: unknown) => {
      const token = hallTokenOf(socket);
      const entry = token ? halls.getByToken(token) : undefined;
      if (!entry) return;
      const res = media.ended(entry.hall.code, payload?.uid);
      if (res.changed) io.to(hallChannel(entry.hall.code)).emit('media:state', res.state);
      reply(ack, { ok: true });
    }),
  );

  socket.on(
    'room:resume',
    guard((payload: { token: string }, ack: unknown) => {
      const res = rooms.resume(payload?.token, socket.id);
      if (!res.ok) return reply(ack, failure(res.code, res.message));

      const { room, player, replacedSocketId } = res.value;
      if (replacedSocketId) {
        // Outra aba/dispositivo estava com esta sessão: avisa e derruba.
        const old = io.sockets.sockets.get(replacedSocketId);
        if (old) {
          old.data.token = null;
          old.emit('session:replaced');
          old.disconnect(true);
        }
      }
      const joined = bind(socket, room, player);
      reply(ack, { ok: true, ...joined });
      broadcast(room);
      resendGameState(socket, room, player);
    }),
  );

  socket.on(
    'room:leave',
    guard((ack: unknown) => {
      const token = tokenOf(socket);
      if (!token) return reply(ack, failure('NOT_IN_ROOM', 'Você não está em nenhuma sala.'));
      const entry = rooms.getByToken(token);
      const code = entry?.room.code;
      const res = leaveSeat(token);
      if (!res.ok) return reply(ack, failure(res.errorCode ?? 'NOT_IN_ROOM', res.message ?? 'Não foi possível sair.'));
      if (code) unbind(socket, code);
      reply(ack, { ok: true });
    }),
  );

  socket.on(
    'room:start',
    guard((ack: unknown) => {
      const token = tokenOf(socket);
      if (!token) return reply(ack, failure('NOT_IN_ROOM', 'Você não está em nenhuma sala.'));
      const res = rooms.start(token);
      if (!res.ok) return reply(ack, failure(res.code, res.message));

      // A ordem dos jogadores na sala é a ordem dos assentos na mesa.
      const room = res.value.room;
      const seated = room.players.filter((p) => !p.abandoned).map((p) => p.id);
      const firstPlayerId = lastWinners.get(room.code) ?? null;
      if (room.gameId === 'telefone') {
        telGames.set(room.code, createTelefone(seated));
      } else if (room.gameId === 'xadrez') {
        // Jo-Ken-Po decide quem escolhe a cor; o relógio (se houver) só corre depois disso.
        const [a, b] = seated as [string, string];
        chessGames.set(room.code, createChess(a, b, { rps: true, clock: room.clock === 'classic' }));
      } else if (room.gameId === 'presidente') {
        presGames.set(room.code, createPresidente(seated, { firstPlayerId }));
      } else {
        games.set(room.code, createGame(seated, { firstPlayerId, mode: room.gameId === 'uno' ? room.mode : 'standard' }));
      }
      reply(ack, { ok: true });
      broadcast(room);
      settleRoom(room);
    }),
  );

  socket.on(
    'room:lobby',
    guard((ack: unknown) => {
      const token = tokenOf(socket);
      if (!token) return reply(ack, failure('NOT_IN_ROOM', 'Você não está em nenhuma sala.'));
      const res = rooms.returnToLobby(token);
      if (!res.ok) return reply(ack, failure(res.code, res.message));
      dropGame(res.value.room.code, false); // o vencedor continua guardado: ele começa a próxima
      reply(ack, { ok: true });
      broadcast(res.value.room);
    }),
  );

  socket.on(
    'room:remove',
    guard((payload: { playerId: string }, ack: unknown) => {
      const token = tokenOf(socket);
      if (!token) return reply(ack, failure('NOT_IN_ROOM', 'Você não está em nenhuma sala.'));
      const res = rooms.removeDisconnected(token, payload?.playerId);
      if (!res.ok) return reply(ack, failure(res.code, res.message));

      // A mão do removido volta ao monte e a vez é ajustada pelo motor.
      const { room, removedId } = res.value;
      const game = games.get(room.code);
      if (game) removePlayer(game, removedId);
      const pres = presGames.get(room.code);
      if (pres) removePresPlayer(pres, removedId);
      const chess = chessGames.get(room.code);
      if (chess) removeChessPlayer(chess, removedId);
      const tel = telGames.get(room.code);
      if (tel) removeTelPlayer(tel, removedId);
      reply(ack, { ok: true });
      broadcast(room);
      settleRoom(room);
    }),
  );

  /** Aplica uma ação de jogo. O servidor valida tudo; o cliente só pede. */
  const runGame = (ack: unknown, action: GameAction): void => {
    const token = tokenOf(socket);
    const entry = token ? rooms.getByToken(token) : undefined;
    if (!entry) return reply(ack, failure('NOT_IN_ROOM', 'Você não está em nenhuma sala.'));

    const { room, player } = entry;
    const game = games.get(room.code);
    if (!game || room.status !== 'playing') {
      return reply(ack, failure('WRONG_STATE', 'Não há partida em andamento.'));
    }

    const res = applyAction(game, player.id, action);
    if (!res.ok) return reply(ack, failure(res.code, res.message));

    reply(ack, { ok: true });
    settle(room);
  };

  socket.on(
    'game:play',
    guard((payload: { actionId: string; cardIds: string[]; chosenColors?: Color[] }, ack: unknown) => {
      runGame(ack, {
        type: 'play',
        actionId: payload?.actionId,
        cardIds: payload?.cardIds,
        chosenColors: payload?.chosenColors,
      });
    }),
  );

  socket.on(
    'game:draw',
    guard((payload: { actionId: string }, ack: unknown) => {
      runGame(ack, { type: 'draw', actionId: payload?.actionId });
    }),
  );

  socket.on(
    'game:pass',
    guard((payload: { actionId: string }, ack: unknown) => {
      runGame(ack, { type: 'pass', actionId: payload?.actionId });
    }),
  );

  socket.on(
    'game:uno',
    guard((payload: { actionId: string }, ack: unknown) => {
      runGame(ack, { type: 'uno', actionId: payload?.actionId });
    }),
  );

  socket.on(
    'room:mode',
    guard((payload: { mode?: unknown }, ack: unknown) => {
      const token = tokenOf(socket);
      if (!token) return reply(ack, failure('NOT_IN_ROOM', 'Você não está em nenhuma sala.'));
      const res = rooms.setMode(token, payload?.mode);
      if (!res.ok) return reply(ack, failure(res.code, res.message));
      reply(ack, { ok: true });
      broadcast(res.value.room);
    }),
  );

  /** Modo Hardcore: roubos e denúncias. A denúncia ainda vale na tela de vitória. */
  socket.on(
    'room:clock',
    guard((payload: { clock?: unknown }, ack: unknown) => {
      const token = tokenOf(socket);
      if (!token) return reply(ack, failure('NOT_IN_ROOM', 'Você não está em nenhuma sala.'));
      const res = rooms.setClock(token, payload?.clock);
      if (!res.ok) return reply(ack, failure(res.code, res.message));
      reply(ack, { ok: true });
      broadcast(res.value.room);
    }),
  );

  socket.on(
    'game:hc',
    guard((payload: Record<string, unknown>, ack: unknown) => {
      const token = tokenOf(socket);
      const entry = token ? rooms.getByToken(token) : undefined;
      if (!entry) return reply(ack, failure('NOT_IN_ROOM', 'Você não está em nenhuma sala.'));
      const { room, player } = entry;
      const game = games.get(room.code);
      const kind = payload?.kind;
      const lateOk = kind === 'accuse' && room.status === 'finished';
      if (!game || (room.status !== 'playing' && !lateOk)) {
        return reply(ack, failure('WRONG_STATE', 'Não há partida em andamento.'));
      }
      const actionId = payload?.actionId as string;
      let action: GameAction;
      switch (kind) {
        case 'steal_arm':
        case 'steal_disarm':
        case 'offer_cancel':
        case 'give_back':
          action = { type: kind, actionId };
          break;
        case 'steal_play':
          action = { type: 'steal_play', actionId, cardIds: payload.cardIds as string[], chosenColors: payload.chosenColors as Color[] | undefined };
          break;
        case 'hide':
          action = { type: 'hide', actionId, cardIds: payload.cardIds as string[] };
          break;
        case 'offer':
          action = { type: 'offer', actionId, toId: payload.toId as string };
          break;
        case 'offer_answer':
          action = { type: 'offer_answer', actionId, accept: payload.accept === true };
          break;
        case 'offer_send':
          action = { type: 'offer_send', actionId, cardId: payload.cardId as string };
          break;
        case 'accuse':
          action = { type: 'accuse', actionId, targetId: payload.targetId as string, claim: payload.claim as StealKind };
          break;
        default:
          return reply(ack, failure('INVALID_INPUT', 'Ação desconhecida.'));
      }
      const res = applyAction(game, player.id, action);
      if (!res.ok) return reply(ack, failure(res.code, res.message));
      if (res.events.some((e) => e.type === 'resumed')) {
        rooms.markResumed(room);
        broadcast(room);
      }
      reply(ack, { ok: true });
      settle(room);
    }),
  );

  socket.on(
    'game:report',
    guard((payload: { actionId: string; targetId: string }, ack: unknown) => {
      runGame(ack, { type: 'report', actionId: payload?.actionId, targetId: payload?.targetId });
    }),
  );

  /** Aplica uma ação do Presidente. O servidor valida tudo; o cliente só pede. */
  const runPres = (ack: unknown, action: PresAction): void => {
    const token = tokenOf(socket);
    const entry = token ? rooms.getByToken(token) : undefined;
    if (!entry) return reply(ack, failure('NOT_IN_ROOM', 'Você não está em nenhuma sala.'));

    const { room, player } = entry;
    const game = presGames.get(room.code);
    if (!game || room.gameId !== 'presidente' || room.status !== 'playing') {
      return reply(ack, failure('WRONG_STATE', 'Não há partida em andamento.'));
    }
    // Só o anfitrião começa a próxima partida (como o "Jogar novamente").
    if (action.type === 'next' && room.hostId !== player.id) {
      return reply(ack, failure('NOT_HOST', 'Só o anfitrião começa a próxima partida.'));
    }

    const res = applyPresAction(game, player.id, action);
    if (!res.ok) return reply(ack, failure(res.code, res.message));

    reply(ack, { ok: true });
    settlePres(room);
  };

  socket.on(
    'pres:play',
    guard((payload: { actionId: string; cardIds: string[] }, ack: unknown) => {
      runPres(ack, { type: 'play', actionId: payload?.actionId, cardIds: payload?.cardIds });
    }),
  );

  socket.on(
    'pres:pass',
    guard((payload: { actionId: string }, ack: unknown) => {
      runPres(ack, { type: 'pass', actionId: payload?.actionId });
    }),
  );

  socket.on(
    'pres:give',
    guard((payload: { actionId: string; cardIds: string[] }, ack: unknown) => {
      runPres(ack, { type: 'give', actionId: payload?.actionId, cardIds: payload?.cardIds });
    }),
  );

  socket.on(
    'pres:next',
    guard((payload: { actionId: string }, ack: unknown) => {
      runPres(ack, { type: 'next', actionId: payload?.actionId });
    }),
  );

  /** Ação do xadrez (lance, desistir, empate). O servidor valida tudo; o cliente só pede. */
  socket.on(
    'chess:act',
    guard((payload: ChessAction, ack: unknown) => {
      const token = tokenOf(socket);
      const entry = token ? rooms.getByToken(token) : undefined;
      if (!entry) return reply(ack, failure('NOT_IN_ROOM', 'Você não está em nenhuma sala.'));
      const { room, player } = entry;
      const game = chessGames.get(room.code);
      if (!game || room.gameId !== 'xadrez' || room.status !== 'playing') {
        return reply(ack, failure('WRONG_STATE', 'Não há partida em andamento.'));
      }
      const res = applyChessAction(game, player.id, payload);
      if (!res.ok) return reply(ack, failure(res.code, res.message));
      reply(ack, { ok: true });
      settleChess(room);
    }),
  );

  /** Ação do Telefone Sem Fio (enviar frase ou desenho, trocar sugestões, avançar a revelação). */
  socket.on(
    'tel:act',
    guard((payload: TelAction, ack: unknown) => {
      const token = tokenOf(socket);
      const entry = token ? rooms.getByToken(token) : undefined;
      if (!entry) return reply(ack, failure('NOT_IN_ROOM', 'Você não está em nenhuma sala.'));
      const { room, player } = entry;
      const game = telGames.get(room.code);
      if (!game || room.gameId !== 'telefone' || room.status !== 'playing') {
        return reply(ack, failure('WRONG_STATE', 'Não há partida em andamento.'));
      }
      const res = applyTelAction(game, player.id, payload);
      if (!res.ok) return reply(ack, failure(res.code, res.message));
      reply(ack, { ok: true });
      settleTel(room);
    }),
  );

  socket.on('disconnect', () => {
    const room = rooms.disconnect(socket.id);
    if (room) broadcast(room);
    const hall = halls.disconnect(socket.id);
    if (hall) {
      broadcastHall(hall);
      broadcastVoice(hall);
    }
  });
});

const moveFlusher = setInterval(() => {
  for (const code of movedHalls) {
    const hall = halls.get(code);
    if (hall) io.to(hallChannel(code)).emit('hall:moves', halls.positions(hall));
  }
  movedHalls.clear();
}, 100);
moveFlusher.unref();

// Libera vagas expiradas e descarta salas abandonadas.
const sweeper = setInterval(() => {
  for (const code of rooms.sweep()) {
    const room = rooms.get(code);
    if (room) broadcast(room);
  }
  // Quem ficou muito tempo desconectado sai do salão (e da mesa); salões vazios somem com a fila.
  const sw = halls.sweep();
  for (const m of sw.expired) if (m.roomToken) leaveSeat(m.roomToken);
  void reserved.sweep();
  if (!reserved.isReady) void reserved.load();
  for (const code of sw.removed) {
    media.clear(code);
    hallSigs.delete(code);
  }
  for (const code of sw.changed) {
    const hall = halls.get(code);
    if (hall) {
      broadcastHall(hall);
      broadcastVoice(hall);
    }
  }
  // Mesas que sumiram (sala descartada) ou mudaram sem aviso: mantém o salão em dia.
  for (const hall of halls.all()) {
    const sig = JSON.stringify(halls.view(hall));
    if (hallSigs.get(hall.code) !== sig) broadcastHall(hall);
  }
  // Partidas de salas que deixaram de existir.
  for (const code of [...games.keys(), ...presGames.keys(), ...chessGames.keys(), ...telGames.keys()]) {
    if (!rooms.get(code)) dropGame(code);
  }
  for (const code of lastWinners.keys()) {
    if (!rooms.get(code)) lastWinners.delete(code);
  }
}, 5_000);
sweeper.unref();

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`Bar da Li (UNO, Presidente, Xadrez e Telefone Sem Fio) no ar: http://localhost:${PORT} (cliente em ${CLIENT_DIST})`);
});

function shutdown(): void {
  console.log('Encerrando…');
  clearInterval(sweeper);
  clearInterval(moveFlusher);
  unoClock.clearAll();
  void io.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3_000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
