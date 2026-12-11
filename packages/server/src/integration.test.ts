/**
 * Teste de integração REAL: sobe o servidor como processo separado e joga com
 * clientes Socket.IO de verdade (2 a 6 jogadores), incluindo reconexão.
 * Precisa de `npm install` (socket.io e socket.io-client).
 */
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import type { Ack, Color, EmotePayload, GameView, HallJoinedPayload, HallPos, HallView, JoinedPayload, MediaState, PresView, RoomView } from '@boteco/shared';

const COLORS: Color[] = ['red', 'blue', 'green', 'yellow'];
let server: ChildProcess;
let url = '';

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.listen(0, () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => resolve(port));
    });
    s.on('error', reject);
  });
}

before(async () => {
  const port = await freePort();
  url = `http://localhost:${port}`;
  server = spawn(process.execPath, ['src/index.ts'], {
    cwd: new URL('..', import.meta.url).pathname,
    env: { ...process.env, PORT: String(port), RATE_LIMIT_MAX: '100000' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${url}/healthz`)).ok) return;
    } catch {
      /* ainda subindo */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('servidor não subiu');
});

after(() => {
  server?.kill();
});

class Client {
  socket: Socket;
  view: GameView | null = null;
  pres: PresView | null = null;
  room: RoomView | null = null;
  session: JoinedPayload['session'] | null = null;
  rawMessages: string[] = [];
  private n = 0;

  constructor() {
    this.socket = io(url, { transports: ['websocket'], forceNew: true });
    this.socket.on('game:state', (v: GameView) => {
      this.view = v;
      this.rawMessages.push(JSON.stringify(v));
    });
    this.socket.on('pres:state', (v: PresView) => {
      this.pres = v;
      this.rawMessages.push(JSON.stringify(v));
    });
    this.socket.on('room:update', (r: RoomView) => {
      this.room = r;
      this.rawMessages.push(JSON.stringify(r));
    });
  }

  async ready(): Promise<void> {
    if (this.socket.connected) return;
    await new Promise<void>((resolve) => this.socket.once('connect', () => resolve()));
  }

  call<T extends object = object>(event: string, payload?: object): Promise<Ack<T>> {
    return new Promise((resolve) => {
      const ack = (r: Ack<T>) => resolve(r);
      if (payload === undefined) this.socket.emit(event, ack);
      else this.socket.emit(event, payload, ack);
    });
  }

  actionId = () => `t${Math.random().toString(36).slice(2)}${++this.n}`;
  close(): void {
    this.socket.close();
  }
}

async function setup(n: number, gameId?: 'uno' | 'presidente'): Promise<Client[]> {
  const cs = Array.from({ length: n }, () => new Client());
  await Promise.all(cs.map((c) => c.ready()));
  const created: Ack<JoinedPayload> = await cs[0]!.call<JoinedPayload>('room:create', { nickname: 'P0', gameId });
  assert.ok(created.ok);
  cs[0]!.session = created.session;
  for (let i = 1; i < n; i++) {
    const r: Ack<JoinedPayload> = await cs[i]!.call<JoinedPayload>('room:join', { code: created.session.roomCode, nickname: `P${i}` });
    assert.ok(r.ok, JSON.stringify(r));
    cs[i]!.session = r.session;
  }
  return cs;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Joga até o fim com bots que só usam jogadas que o servidor informa como possíveis. */
async function playToEnd(cs: Client[], onTick?: (turnCount: number) => Promise<void>): Promise<GameView> {
  for (let step = 0; step < 6000; step++) {
    const views = cs.map((c) => c.view).filter((v): v is GameView => v !== null);
    const any = views[0];
    if (!any) {
      await sleep(20);
      continue;
    }
    if (any.phase === 'finished') return any;
    await onTick?.(step);

    // Janelas de UNO: o dono aperta (às vezes) e, se a mesa está congelada, sempre.
    for (const c of cs) {
      const v = c.view;
      if (v && v.unoWindows.some((w) => w.playerId === v.you) && (v.frozen || Math.random() < 0.6)) {
        await c.call('game:uno', { actionId: c.actionId() });
      }
    }
    const current = cs.find((c) => c.view && c.view.currentPlayerId === c.view.you);
    const v = current?.view;
    if (!current || !v || v.frozen) {
      await sleep(15);
      continue;
    }
    let res: Ack;
    if (v.playableCardIds.length > 0 && !(v.canDraw && Math.random() < 0.1)) {
      const id = v.playableCardIds[Math.floor(Math.random() * v.playableCardIds.length)]!;
      const card = v.hand.find((x) => x.id === id)!;
      res = await current.call('game:play', {
        actionId: current.actionId(),
        cardIds: [id],
        ...(card.color === null ? { chosenColors: [COLORS[Math.floor(Math.random() * 4)]] } : {}),
      });
    } else if (v.canDraw) {
      res = await current.call('game:draw', { actionId: current.actionId() });
    } else {
      res = await current.call('game:pass', { actionId: current.actionId() });
    }
    assert.ok(res.ok, `ação recusada: ${JSON.stringify(res)}`);
    await sleep(5);
  }
  throw new Error('a partida não terminou no limite de passos');
}

describe('partidas reais por Socket.IO', { timeout: 300_000 }, () => {
  for (const n of [2, 3, 4, 5, 6]) {
    it(`${n} jogadores: partida completa, sem vazar cartas dos outros`, async () => {
      const cs = await setup(n);
      try {
        assert.ok((await cs[0]!.call('room:start')).ok);
        await sleep(100);
        const end = await playToEnd(cs);
        assert.equal(end.phase, 'finished');
        assert.ok(end.winnerId);

        // Nenhuma mensagem pode conter o token de outro jogador, nem o conteúdo do monte.
        for (const c of cs) {
          for (const other of cs) {
            if (other === c || !other.session) continue;
            assert.ok(!c.rawMessages.some((m) => m.includes(other.session!.token)), 'vazou token');
          }
          for (const m of c.rawMessages) {
            const v = JSON.parse(m) as Partial<GameView>;
            if (v.hand) {
              assert.ok(!('drawPile' in v) && !('hands' in v), 'vazou monte ou mãos');
              assert.ok(v.players?.every((p) => !('hand' in p) && !('cards' in p)), 'vazou mão de outro jogador');
            }
          }
        }
        // Conservação: mãos + monte + descarte = total do baralho
        const decks = n <= 4 ? 1 : 2;
        const v = cs[0]!.view!;
        const total = v.players.reduce((s, p) => s + p.handCount, 0) + v.drawPileCount + v.discardCount;
        assert.equal(total, 108 * decks);
      } finally {
        cs.forEach((c) => c.close());
      }
    });
  }

  it('reconexão no meio da partida: mesma mão, mesma sala, jogo continua', async () => {
    const cs = await setup(3);
    try {
      assert.ok((await cs[0]!.call('room:start')).ok);
      await sleep(100);
      // Joga um pouco
      let steps = 0;
      await playToEnd(cs, async () => {
        steps++;
        if (steps > 12) throw new Error('STOP');
      }).catch((e: Error) => {
        if (e.message !== 'STOP') throw e;
      });
      const victim = cs[1]!;
      const before = victim.view!;
      const token = victim.session!.token;
      victim.close();
      await sleep(300);

      const back = new Client();
      await back.ready();
      const r: Ack<JoinedPayload> = await back.call<JoinedPayload>('room:resume', { token });
      assert.ok(r.ok, JSON.stringify(r));
      await sleep(300);
      assert.ok(back.view, 'recebeu o estado do jogo ao reconectar');
      assert.equal(back.view!.you, before.you);
      assert.equal(back.view!.hand.length, before.hand.length, 'mesma mão (ninguém jogou por ele)');
      cs[1] = back;
      back.session = r.session;
      const end = await playToEnd(cs);
      assert.equal(end.phase, 'finished');
    } finally {
      cs.forEach((c) => c.close());
    }
  });

  it('token inválido não reconecta; jogar fora da vez é recusado', async () => {
    const cs = await setup(2);
    try {
      const bad = new Client();
      await bad.ready();
      const r = await bad.call('room:resume', { token: 'x'.repeat(40) });
      assert.equal(r.ok, false);
      bad.close();
      assert.ok((await cs[0]!.call('room:start')).ok);
      await sleep(100);
      const notMe = cs.find((c) => c.view && c.view.currentPlayerId !== c.view.you)!;
      const res = await notMe.call('game:draw', { actionId: notMe.actionId() });
      assert.equal(res.ok, false);
    } finally {
      cs.forEach((c) => c.close());
    }
  });
});

describe('Presidente — Regras do Bar (Socket.IO real)', () => {
  const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];

  async function playPresToEnd(cs: Client[]): Promise<PresView> {
    /** Última visão em que cada bot agiu: evita agir duas vezes sobre a mesma (atrasada) visão. */
    const lastActed = new Map<Client, number>();
    for (let step = 0; step < 30000; step++) {
      const v0 = cs[0]!.pres;
      if (!v0) {
        await sleep(20);
        continue;
      }
      if (v0.phase === 'gameOver') return v0;
      if (v0.phase === 'handOver') {
        await cs[0]!.call('pres:next', { actionId: cs[0]!.actionId() });
        await sleep(5);
        continue;
      }
      if (v0.phase === 'exchange') {
        for (const c of cs) {
          const v = c.pres;
          if (v?.exchange?.youGive) {
            await c.call('pres:give', { actionId: c.actionId(), cardIds: (v.exchange.youGive.strongest ? [...v.hand.filter((x) => x.rank)].sort((a, b) => RANKS.indexOf(b.rank!) - RANKS.indexOf(a.rank!)).slice(0, v.exchange.youGive.count) : v.hand.slice(0, v.exchange.youGive.count)).map((x) => x.id) });
          }
        }
        await sleep(5);
        continue;
      }
      const cur = cs.find((c) => c.pres && c.pres.turnId === c.pres.you && c.pres.seq !== lastActed.get(c));
      const v = cur?.pres;
      if (cur && v) lastActed.set(cur, v.seq);
      if (!cur || !v) {
        await sleep(10);
        continue;
      }
      const top = v.table[v.table.length - 1];
      const want = top ? top.count : 1;
      let done = false;
      const ranks = [...new Set(v.hand.filter((x) => x.rank).map((x) => x.rank!))].sort((a, b) => RANKS.indexOf(a) - RANKS.indexOf(b));
      for (const rank of ranks) {
        if (top && RANKS.indexOf(rank) <= RANKS.indexOf(top.rank)) continue;
        const pick = [...v.hand.filter((x) => x.rank === rank), ...v.hand.filter((x) => !x.rank)].slice(0, want);
        if (pick.length < want) continue;
        const r = await cur.call('pres:play', { actionId: cur.actionId(), cardIds: pick.map((x) => x.id) });
        if (r.ok) {
          done = true;
          break;
        }
      }
      if (!done) {
        const seqBefore = v.seq;
        const res = await cur.call('pres:pass', { actionId: cur.actionId() });
        if (!res.ok) {
          // A recusa pode vir de uma visão atrasada (o servidor já andou); só é erro se nada mudou.
          await sleep(30);
          const now = cur.pres;
          const moved = !now || now.seq !== seqBefore || now.turnId !== now.you;
          assert.ok(moved, `passar foi recusado sem a mesa ter mudado: ${JSON.stringify(res)}`);
        }
      }
      await sleep(2);
    }
    throw new Error('o Presidente não terminou');
  }

  for (const n of [2, 4, 6]) {
    it(`${n} jogadores: partida inteira, sem vazar cartas`, async () => {
      const cs = await setup(n, 'presidente');
      try {
        assert.equal(cs[0]!.room?.gameId, 'presidente');
        assert.ok((await cs[0]!.call('room:start')).ok);
        await sleep(150);
        for (const c of cs) assert.equal(c.pres?.hand.length, 11);
        // No começo, nada do que um jogador recebeu contém cartas da mão de outro.
        cs.forEach((a, i) => {
          const text = a.rawMessages.join('\n');
          cs.forEach((b, j) => {
            if (i !== j) for (const card of b.pres!.hand) assert.equal(text.includes(card.id), false, 'carta de outro vazou');
          });
        });
        const end = await playPresToEnd(cs);
        assert.equal(end.phase, 'gameOver');
        assert.ok(end.winnerId);
      } finally {
        cs.forEach((c) => c.close());
      }
    });
  }
});

describe('salão (integração real)', () => {
  class Guest {
    socket: Socket;
    hall: HallView | null = null;
    media: MediaState | null = null;
    game: GameView | null = null;
    moves: HallPos[] = [];
    emote: EmotePayload | null = null;
    voice: string[] = [];
    signals: Array<{ from: string; data: unknown }> = [];
    constructor() {
      this.socket = io(url, { transports: ['websocket'], forceNew: true });
      this.socket.on('hall:moves', (m: HallPos[]) => (this.moves = m));
      this.socket.on('hall:emote', (e: EmotePayload) => (this.emote = e));
      this.socket.on('hall:update', (h: HallView) => (this.hall = h));
      this.socket.on('voice:state', (ids: string[]) => (this.voice = ids));
      this.socket.on('voice:signal', (s: { from: string; data: unknown }) => this.signals.push(s));
      this.socket.on('media:state', (m: MediaState) => (this.media = m));
      this.socket.on('game:state', (v: GameView) => (this.game = v));
    }
    async ready(): Promise<void> {
      if (this.socket.connected) return;
      await new Promise<void>((resolve) => this.socket.once('connect', () => resolve()));
    }
    call<T extends object = object>(event: string, payload?: object): Promise<Ack<T>> {
      return new Promise((resolve) => {
        const ack = (r: Ack<T>) => resolve(r);
        if (payload === undefined) this.socket.emit(event, ack);
        else this.socket.emit(event, payload, ack);
      });
    }
  }

  it('duas mesas independentes; a música continua quando a partida começa; quem entra depois recebe a fila', async () => {
    const a = new Guest();
    const b = new Guest();
    const c = new Guest();
    const d = new Guest();
    try {
      await Promise.all([a.ready(), b.ready(), c.ready(), d.ready()]);
      const made = await a.call<HallJoinedPayload>('hall:create', { nickname: 'Ana' });
      assert.ok(made.ok);
      const code = made.hall.code;
      for (const [g, nick] of [[b, 'Bia'], [c, 'Cai']] as const) {
        const r = await g.call<HallJoinedPayload>('hall:join', { code, nickname: nick });
        assert.ok(r.ok, JSON.stringify(r));
      }

      // Ana abre UNO na mesa 0 e Bia senta; Cai abre Presidente na mesa 1.
      assert.ok((await a.call('hall:sit', { table: 0, gameId: 'uno' })).ok);
      assert.ok((await b.call('hall:sit', { table: 0 })).ok);
      assert.ok((await c.call('hall:sit', { table: 1, gameId: 'presidente' })).ok);

      // A fila do BarTube é do salão.
      const add = await a.call('media:add', { url: 'https://youtu.be/dQw4w9WgXcQ' });
      assert.ok(add.ok, JSON.stringify(add));
      await sleep(150);
      assert.equal(b.media?.queue.length, 1);
      assert.equal(c.media?.queue.length, 1);
      const startedAt = a.media!.startedAt;

      // A partida da mesa 0 começa: a música não para e a mesa 1 continua em espera.
      assert.ok((await a.call('room:start')).ok);
      await sleep(200);
      assert.equal(a.media?.queue.length, 1);
      assert.equal(a.media?.startedAt, startedAt, 'a música não reiniciou');
      assert.equal(c.hall?.tables[0]?.status, 'playing');
      assert.equal(c.hall?.tables[1]?.status, 'lobby');
      assert.equal(c.hall?.tables[0]?.memberIds.length, 2);
      assert.ok(a.game && b.game, 'os dois jogadores da mesa 0 recebem a sua visão');
      assert.equal(c.game, null, 'quem está em outra mesa não recebe a partida');

      // Mesa jogando recusa quem chega; quem entra no salão depois recebe a fila.
      const late = await d.call<HallJoinedPayload>('hall:join', { code, nickname: 'Duda' });
      assert.ok(late.ok);
      await sleep(100);
      assert.equal(d.media?.queue.length, 1, 'quem entra depois recebe o que está tocando');
      const refused = await d.call('hall:sit', { table: 0 });
      assert.equal(refused.ok, false);
      assert.ok((await d.call('hall:sit', { table: 1 })).ok, 'a outra mesa aceita');

      // Todos podem parar a música; sair do salão levanta da mesa.
      assert.ok((await d.call('media:stop')).ok);
      await sleep(100);
      assert.equal(a.media?.queue.length, 0);
      assert.ok((await c.call('hall:leave')).ok);
      await sleep(100);
      assert.equal(a.hall?.members.length, 3);
      assert.equal(a.hall?.tables[1]?.memberIds.length, 1);
    } finally {
      for (const g of [a, b, c, d]) g.socket.close();
    }
  });

  it('retomar a sessão do salão devolve a mesa e a mão', async () => {
    const a = new Guest();
    const b = new Guest();
    try {
      await Promise.all([a.ready(), b.ready()]);
      const made = await a.call<HallJoinedPayload>('hall:create', { nickname: 'Ana' });
      assert.ok(made.ok);
      const joined = await b.call<HallJoinedPayload>('hall:join', { code: made.hall.code, nickname: 'Bia' });
      assert.ok(joined.ok);
      assert.ok((await a.call('hall:sit', { table: 2, gameId: 'uno' })).ok);
      assert.ok((await b.call('hall:sit', { table: 2 })).ok);
      assert.ok((await a.call('room:start')).ok);
      await sleep(150);
      b.socket.close();
      await sleep(150);
      const back = new Guest();
      await back.ready();
      const res = await back.call<HallJoinedPayload>('hall:resume', { token: joined.session.token });
      assert.ok(res.ok, JSON.stringify(res));
      assert.equal(res.table?.room.status, 'playing');
      await sleep(150);
      assert.ok(back.game, 'recebeu a própria mão de volta');
      back.socket.close();
    } finally {
      a.socket.close();
      b.socket.close();
    }
  });

  it('andar: o passo curto vale para todos e o teletransporte é corrigido', async () => {
    const a = new Guest();
    const b = new Guest();
    try {
      await Promise.all([a.ready(), b.ready()]);
      const made = await a.call<HallJoinedPayload>('hall:create', { nickname: 'Ana' });
      assert.ok(made.ok);
      const joined = await b.call<HallJoinedPayload>('hall:join', { code: made.hall.code, nickname: 'Bia' });
      assert.ok(joined.ok);
      await sleep(250);
      const start = a.moves.find((m) => m.id === made.session.memberId)!;
      assert.ok(start, 'recebeu as posições ao entrar');
      a.socket.emit('hall:move', { x: start.x + 12, y: start.y });
      await sleep(300);
      assert.equal(b.moves.find((m) => m.id === made.session.memberId)!.x, start.x + 12, 'Bia vê o passo da Ana');
      a.socket.emit('hall:move', { x: start.x + 400, y: start.y });
      await sleep(300);
      assert.equal(a.moves.find((m) => m.id === made.session.memberId)!.x, start.x + 12, 'teletransporte voltou');
    } finally {
      a.socket.close();
      b.socket.close();
    }
  });

  it('provocação no salão chega a todos, inclusive a quem está sentado', async () => {
    const a = new Guest();
    const b = new Guest();
    try {
      await Promise.all([a.ready(), b.ready()]);
      const made = await a.call<HallJoinedPayload>('hall:create', { nickname: 'Ana' });
      assert.ok(made.ok);
      const joined = await b.call<HallJoinedPayload>('hall:join', { code: made.hall.code, nickname: 'Bia' });
      assert.ok(joined.ok);
      assert.ok((await b.call('hall:sit', { table: 0, gameId: 'uno' })).ok);
      const res = await a.call('hall:emote', { emoji: '😏', toId: joined.session.memberId });
      assert.ok(res.ok, JSON.stringify(res));
      await sleep(150);
      assert.equal(b.emote?.emoji, '😏');
      assert.equal(b.emote?.toId, joined.session.memberId);
      assert.equal(a.emote?.fromId, made.session.memberId);
      const bad = await a.call('hall:emote', { emoji: '💩' });
      assert.equal(bad.ok, false);
    } finally {
      a.socket.close();
      b.socket.close();
    }
  });

  it('voz: entra, recebe a lista, sinais só passam entre quem está na voz', async () => {
    const a = new Guest();
    const b = new Guest();
    const c = new Guest();
    try {
      await Promise.all([a.ready(), b.ready(), c.ready()]);
      const made = await a.call<HallJoinedPayload>('hall:create', { nickname: 'Ana' });
      assert.ok(made.ok);
      const jb = await b.call<HallJoinedPayload>('hall:join', { code: made.hall.code, nickname: 'Bia' });
      const jc = await c.call<HallJoinedPayload>('hall:join', { code: made.hall.code, nickname: 'Cai' });
      assert.ok(jb.ok && jc.ok);
      const ra = await a.call<{ iceServers: unknown[]; peers: string[] }>('voice:join');
      assert.ok(ra.ok && ra.peers.length === 0 && ra.iceServers.length > 0);
      const rb = await b.call<{ iceServers: unknown[]; peers: string[] }>('voice:join');
      assert.ok(rb.ok && rb.peers.length === 1 && rb.peers[0] === made.session.memberId);
      await sleep(150);
      assert.equal(c.voice.length, 2, 'quem está no salão vê quem está na voz');
      const offer = { sdp: { type: 'offer', sdp: 'v=0' } };
      b.socket.emit('voice:signal', { to: made.session.memberId, data: offer });
      c.socket.emit('voice:signal', { to: made.session.memberId, data: offer }); // Cai não está na voz
      b.socket.emit('voice:signal', { to: jc.session.memberId, data: offer }); // Cai não está na voz
      b.socket.emit('voice:signal', { to: made.session.memberId, data: { sdp: { type: 'x', sdp: 'v=0' } } }); // inválido
      await sleep(200);
      assert.equal(a.signals.length, 1);
      assert.equal(a.signals[0]?.from, jb.session.memberId);
      assert.equal(c.signals.length, 0);
      assert.ok((await b.call('voice:leave')).ok);
      await sleep(150);
      assert.deepEqual(a.voice, [made.session.memberId]);
    } finally {
      a.socket.close();
      b.socket.close();
      c.socket.close();
    }
  });
});
