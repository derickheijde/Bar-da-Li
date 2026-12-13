import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { HALL_MAX_MEMBERS } from '@boteco/shared';
import { HallManager } from './hall.ts';
import { RoomManager } from './rooms.ts';

function setup() {
  let t = 1_000_000;
  const rooms = new RoomManager({ now: () => t });
  const halls = new HallManager(rooms, { now: () => t, graceMs: 1000, idleMs: 5000 });
  let n = 0;
  const enter = (code: string | null, nick: string) => {
    const sock = `s${n++}`;
    const r = code === null ? halls.create(nick, sock) : halls.join(code, nick, sock);
    assert.ok(r.ok, JSON.stringify(r));
    return { ...r.value, sock };
  };
  return { rooms, halls, enter, advance: (ms: number) => (t += ms) };
}

describe('salão', () => {
  it('cria, entra por código e recusa apelido repetido e o 7º', () => {
    const { halls, enter } = setup();
    const a = enter(null, 'Ana');
    const code = a.hall.code;
    enter(code, 'Bia');
    const dup = halls.join(code, 'bia', 'x');
    assert.equal(dup.ok, false);
    assert.equal(!dup.ok && dup.code, 'NICKNAME_TAKEN');
    for (let i = 0; i < HALL_MAX_MEMBERS - 2; i++) enter(code, `P${i}`);
    const full = halls.join(code, 'Sobra', 'y');
    assert.equal(!full.ok && full.code, 'HALL_FULL');
    assert.equal(halls.join('ZZZZZ', 'Zé', 'w').ok, false);
  });

  it('mesa livre abre jogo; outros sentam na mesma; mesa jogando recusa; mesas independentes', () => {
    const { halls, rooms, enter } = setup();
    const a = enter(null, 'Ana');
    const b = enter(a.hall.code, 'Bia');
    const c = enter(a.hall.code, 'Cai');
    const d = enter(a.hall.code, 'Duda');
    assert.ok(halls.sit(a.member.token, 0, 'uno').ok);
    assert.equal(halls.sit(a.member.token, 1, 'uno').ok, false, 'já sentado');
    assert.ok(halls.sit(b.member.token, 0, undefined).ok, 'entra na mesa em espera sem escolher jogo');
    assert.ok(halls.sit(c.member.token, 1, 'presidente').ok);
    const bad = halls.sit(d.member.token, 9, 'uno');
    assert.equal(!bad.ok && bad.code, 'BAD_TABLE');
    const noGame = halls.sit(d.member.token, 2, 'xadrez');
    assert.equal(noGame.ok, false);

    const v = halls.view(a.hall);
    assert.equal(v.tables[0]!.status, 'lobby');
    assert.equal(v.tables[0]!.gameId, 'uno');
    assert.equal(v.tables[0]!.memberIds.length, 2);
    assert.equal(v.tables[1]!.gameId, 'presidente');
    assert.equal(v.tables[2]!.status, 'free');
    assert.equal(v.members.find((m) => m.id === a.member.id)!.table, 0);

    // a mesa 0 começa: ninguém mais senta
    const r0 = rooms.get(a.hall.tables[0]!)!;
    assert.ok(rooms.start(a.member.token === '' ? '' : halls.getByToken(a.member.token)!.member.roomToken).ok);
    assert.equal(r0.status, 'playing');
    const late = halls.sit(d.member.token, 0, undefined);
    assert.equal(!late.ok && late.code, 'TABLE_BUSY');
    assert.ok(halls.sit(d.member.token, 2, 'uno').ok, 'outra mesa continua livre');
  });

  it('quem levanta (sai da sala) libera o lugar e a mesa vazia fica livre', () => {
    const { halls, rooms, enter } = setup();
    const a = enter(null, 'Ana');
    const s = halls.sit(a.member.token, 3, 'uno');
    assert.ok(s.ok);
    assert.ok(rooms.leave(a.member.roomToken).ok);
    const v = halls.view(a.hall);
    assert.equal(v.tables[3]!.status, 'free');
    assert.equal(v.members[0]!.table, null);
    assert.ok(halls.sit(a.member.token, 3, 'presidente').ok, 'pode abrir outro jogo no mesmo lugar');
  });

  it('desconectado mantém o lugar um tempo, depois sai; salão vazio some; retomar funciona', () => {
    const { halls, enter, advance } = setup();
    const a = enter(null, 'Ana');
    const b = enter(a.hall.code, 'Bia');
    halls.disconnect(b.sock);
    advance(500);
    const re = halls.resume(b.member.token, 'novo');
    assert.ok(re.ok);
    assert.equal(re.ok && re.value.member.connected, true);
    halls.disconnect('novo');
    advance(1500);
    const sw = halls.sweep();
    assert.deepEqual(sw.changed, [a.hall.code]);
    assert.equal(sw.expired[0]!.nickname, 'Bia');
    assert.equal(halls.resume(b.member.token, 'x').ok, false);
    halls.disconnect(a.sock);
    advance(1500);
    halls.sweep(); // Ana sai pela tolerância
    assert.equal(halls.size, 0);
  });

  it('leave: o anfitrião do salão passa para o próximo', () => {
    const { halls, enter } = setup();
    const a = enter(null, 'Ana');
    const b = enter(a.hall.code, 'Bia');
    const r = halls.leave(a.member.token);
    assert.ok(r.ok);
    assert.equal(halls.view(halls.get(a.hall.code)!).members[0]!.isHost, true);
    assert.equal(halls.view(halls.get(a.hall.code)!).members[0]!.id, b.member.id);
  });

  it('setLook atualiza o salão e, antes da partida, a mesa', () => {
    const { halls, enter } = setup();
    const a = enter(null, 'Ana');
    halls.sit(a.member.token, 0, 'uno');
    const look = { ...a.member.look, skin: (a.member.look.skin + 1) % 6 };
    const r = halls.setLook(a.member.token, look);
    assert.ok(r.ok);
    assert.equal(a.member.look.skin, look.skin);
    assert.equal(halls.setLook(a.member.token, { x: 1 }).ok, false);
  });

  it('andar: aceita passo dentro da velocidade, recusa teletransporte, parede e quem está sentado', () => {
    const { halls, enter, advance } = setup();
    const a = enter(null, 'Ana');
    const b = enter(a.hall.code, 'Bia');
    assert.notDeepEqual([a.member.x, a.member.y], [b.member.x, b.member.y], 'chegam em pontos diferentes');
    const sx = a.member.x;
    const sy = a.member.y;
    advance(100);
    const ok = halls.move(a.member.token, sx + 10, sy);
    assert.equal(ok?.ok, true);
    assert.equal(a.member.x, sx + 10);
    assert.ok(a.member.fx > 0.9, 'olha para onde andou');
    advance(100);
    assert.equal(halls.move(a.member.token, sx + 400, sy)?.ok, false, 'teletransporte');
    assert.equal(a.member.x, sx + 10, 'não saiu do lugar');
    advance(1000);
    assert.equal(halls.move(a.member.token, 500, 90)?.ok, false, 'dentro do balcão');
    advance(100);
    assert.equal(halls.move(a.member.token, Number.NaN, 3)?.ok, false);
    assert.equal(halls.move('token-falso', 1, 1), null);
    // rede com atraso: passos que chegam juntos depois de uma pausa não são recusados
    const bx = a.member.x;
    const by = a.member.y;
    advance(700);
    assert.equal(halls.move(a.member.token, bx + 60, by)?.ok, true, 'depois da pausa, o passo maior cabe');
    advance(5);
    assert.equal(halls.move(a.member.token, bx + 80, by)?.ok, true, 'pacote colado no anterior também');
    halls.sit(a.member.token, 0, 'uno');
    advance(100);
    assert.equal(halls.move(a.member.token, a.member.x + 5, a.member.y)?.ok, false, 'sentado não anda');
    const pos = halls.positions(a.hall);
    assert.equal(pos.length, 2);
  });

  it('provocação no salão: valida emoji e alvo, respeita o intervalo e conta a sequência', () => {
    const { halls, enter, advance } = setup();
    const a = enter(null, 'Ana');
    const b = enter(a.hall.code, 'Bia');
    const r1 = halls.emote(a.member.token, '😏', b.member.id);
    assert.ok(r1.ok);
    assert.deepEqual(r1.ok && [r1.value.emote.fromId, r1.value.emote.toId, r1.value.emote.n], [a.member.id, b.member.id, 1]);
    assert.equal(halls.emote(a.member.token, '😏', null).ok, false, 'intervalo');
    advance(2000);
    const r2 = halls.emote(a.member.token, '🍺', null);
    assert.ok(r2.ok && r2.value.emote.toId === null && r2.value.emote.n === 2);
    advance(2000);
    assert.equal(halls.emote(a.member.token, '💩', null).ok, false, 'emoji fora da lista');
    assert.equal(halls.emote(a.member.token, '😏', a.member.id).ok, false, 'não provoca a si mesmo');
    assert.equal(halls.emote(a.member.token, '😏', 'fantasma').ok, false);
    assert.equal(halls.emote('x', '😏', null).ok, false);
  });

  it('voz: entrar lista quem já está, sinal só entre quem está na voz, queda tira da voz', () => {
    const { halls, enter } = setup();
    const a = enter(null, 'Ana');
    const b = enter(a.hall.code, 'Bia');
    const c = enter(a.hall.code, 'Cai');
    const ja = halls.voiceJoin(a.member.token);
    assert.deepEqual(ja.ok && ja.value.peers, []);
    const jb = halls.voiceJoin(b.member.token);
    assert.deepEqual(jb.ok && jb.value.peers, [a.member.id]);
    assert.ok(halls.voiceTarget(b.member.token, a.member.id));
    assert.equal(halls.voiceTarget(b.member.token, c.member.id), null, 'Cai não está na voz');
    assert.equal(halls.voiceTarget(c.member.token, a.member.id), null, 'Cai não entrou na voz');
    assert.equal(halls.voiceTarget(b.member.token, b.member.id), null, 'não para si mesmo');
    assert.equal(halls.voiceTarget(b.member.token, 'fantasma'), null);
    assert.equal(halls.voiceJoin('x').ok, false);
    assert.deepEqual(halls.voiceIds(a.hall).sort(), [a.member.id, b.member.id].sort());
    halls.disconnect(b.sock);
    assert.deepEqual(halls.voiceIds(a.hall), [a.member.id], 'desconectado sai da voz');
    assert.equal(halls.voiceTarget(a.member.token, b.member.id), null);
    halls.voiceLeave(a.member.token);
    assert.deepEqual(halls.voiceIds(a.hall), []);
  });
});
