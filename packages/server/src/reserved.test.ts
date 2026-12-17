import { strict as assert } from 'node:assert';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { HALL_MAX_MEMBERS, validateTableName, validateTablePassword } from '@boteco/shared';
import { HallManager } from './hall.ts';
import { FileStore, MemoryStore, ReservedManager, UpstashStore, createStoreFromEnv, hashPassword, verifyPassword } from './reserved.ts';
import type { ReservedRecord } from './reserved.ts';
import { RoomManager } from './rooms.ts';

function setup(store = new MemoryStore()) {
  let t = 1_000_000;
  const mgr = new ReservedManager(store, { now: () => t, createCooldownMs: 15_000, unusedExpiryMs: 10_000_000 });
  return { mgr, store, advance: (ms: number) => (t += ms), now: () => t };
}
const free = () => false;

describe('mesa reservada: validações', () => {
  it('nome: 3 a 30 caracteres, sem controle; senha: vazia (pública) ou 4 a 32', () => {
    assert.equal(validateTableName('ab').ok, false);
    assert.equal(validateTableName('  Mesa   do   Zé ').ok && (validateTableName('  Mesa   do   Zé ') as { value: string }).value, 'Mesa do Zé');
    assert.equal(validateTableName('x'.repeat(31)).ok, false);
    assert.equal(validateTableName('Mesa\u0000Zé').ok, false);
    assert.equal(validateTableName(42).ok, false);
    assert.deepEqual(validateTablePassword(''), { ok: true, value: '' });
    assert.deepEqual(validateTablePassword(undefined), { ok: true, value: '' });
    assert.equal(validateTablePassword('abc').ok, false);
    assert.equal(validateTablePassword('abcd').ok, true);
    assert.equal(validateTablePassword('x'.repeat(33)).ok, false);
    assert.equal(validateTablePassword(1234).ok, false);
  });
});

describe('mesa reservada: senha', () => {
  it('guarda só o hash e confere certo (com sal diferente a cada vez)', () => {
    const a = hashPassword('segredo');
    const b = hashPassword('segredo');
    assert.notEqual(a, b);
    assert.ok(!a.includes('segredo'));
    assert.equal(verifyPassword('segredo', a), true);
    assert.equal(verifyPassword('Segredo', a), false);
    assert.equal(verifyPassword('x', 'lixo'), false);
  });
});

describe('mesa reservada: criar, entrar, mudar, apagar', () => {
  it('cria pública, lista e deixa entrar sem senha', async () => {
    const { mgr } = setup();
    const r = await mgr.create('Mesa dos Amigos', '', 'ip1', free);
    assert.ok(r.ok);
    const { record, ownerKey } = r.value;
    assert.match(record.code, /^[A-Z0-9]{5}$/);
    assert.ok(ownerKey.length >= 20 && !JSON.stringify(record).includes(ownerKey), 'a chave do dono não fica guardada em claro');
    assert.deepEqual(mgr.info(record.code), { name: 'Mesa dos Amigos', locked: false });
    assert.equal(mgr.checkAccess(record.code, undefined).ok, true);
    assert.deepEqual(mgr.list(() => 2, HALL_MAX_MEMBERS), [{ code: record.code, name: 'Mesa dos Amigos', locked: false, online: 2, max: HALL_MAX_MEMBERS }]);
  });

  it('com senha: exige, recusa errada, aceita certa; 6 erros seguidos travam por um minuto', async () => {
    const { mgr, advance } = setup();
    const { record } = (await mgr.create('Mesa VIP', 'ouro1234', 'ip1', free) as { ok: true; value: { record: ReservedRecord } }).value;
    assert.equal(record.passHash === null, false);
    assert.ok(!JSON.stringify(record).includes('ouro1234'));
    const need = mgr.checkAccess(record.code, undefined);
    assert.equal(!need.ok && need.code, 'PASSWORD_REQUIRED');
    for (let i = 0; i < 6; i++) assert.equal((mgr.checkAccess(record.code, 'errada') as { code: string }).code, 'WRONG_PASSWORD');
    assert.equal((mgr.checkAccess(record.code, 'ouro1234') as { code: string }).code, 'RATE_LIMITED', 'travado mesmo com a senha certa');
    advance(61_000);
    assert.equal(mgr.checkAccess(record.code, 'ouro1234').ok, true);
    assert.equal(mgr.list(() => 0, 6)[0]!.locked, true);
  });

  it('recusa nome repetido (sem diferenciar maiúsculas), reserva rápida demais e o limite total', async () => {
    const { mgr, advance } = setup();
    assert.ok((await mgr.create('Mesa Um', '', 'ip1', free)).ok);
    const dup = await mgr.create('mesa um', '', 'ip2', free);
    assert.equal(!dup.ok && dup.code, 'TABLE_NAME_TAKEN');
    const fast = await mgr.create('Mesa Dois', '', 'ip1', free);
    assert.equal(!fast.ok && fast.code, 'RATE_LIMITED');
    advance(16_000);
    assert.ok((await mgr.create('Mesa Dois', '', 'ip1', free)).ok);
    const small = new ReservedManager(new MemoryStore(), { maxTables: 1, createCooldownMs: 0 });
    assert.ok((await small.create('Primeira', '', 'a', free)).ok);
    const over = await small.create('Segunda', '', 'b', free);
    assert.equal(!over.ok && over.code, 'SERVER_BUSY');
  });

  it('só o dono (pela chave) muda nome/senha e apaga; nome continua único', async () => {
    const { mgr, store } = setup();
    const a = (await mgr.create('Alfa Mesa', '', 'ip1', free)) as { ok: true; value: { record: ReservedRecord; ownerKey: string } };
    const b = (await mgr.create('Beta Mesa', '', 'ip2', free)) as { ok: true; value: { record: ReservedRecord; ownerKey: string } };
    const code = a.value.record.code;
    assert.equal((await mgr.update(code, 'chave-errada', { name: 'Hack' }) as { code: string }).code, 'NOT_OWNER');
    assert.equal((await mgr.update(code, b.value.ownerKey, { name: 'Hack' }) as { code: string }).code, 'NOT_OWNER', 'chave de outra mesa não vale');
    assert.equal((await mgr.update(code, a.value.ownerKey, { name: 'Beta Mesa' }) as { code: string }).code, 'TABLE_NAME_TAKEN');
    assert.ok((await mgr.update(code, a.value.ownerKey, { name: 'Alfa Nova', password: 'senha123' })).ok);
    assert.deepEqual(mgr.info(code), { name: 'Alfa Nova', locked: true });
    assert.ok((await mgr.update(code, a.value.ownerKey, { password: null })).ok);
    assert.equal(mgr.info(code)!.locked, false);
    assert.equal((await mgr.update(code, a.value.ownerKey, { password: 'abc' }) as { code: string }).code, 'INVALID_PASSWORD');
    assert.equal((await mgr.remove(code, 'x') as { code: string }).code, 'NOT_OWNER');
    assert.ok((await mgr.remove(code, a.value.ownerKey)).ok);
    assert.equal(mgr.has(code), false);
    assert.equal((await store.loadAll()).some((r) => r.code === code), false, 'sumiu do armazenamento');
    assert.equal((mgr.checkAccess(code, undefined) as { code: string }).code, 'HALL_NOT_FOUND');
  });

  it('manutenção apaga mesas esquecidas; "usar" adia a expiração', async () => {
    const { mgr, advance } = setup();
    const a = (await mgr.create('Esquecida', '', 'ip1', free)) as { ok: true; value: { record: ReservedRecord } };
    advance(16_000);
    const b = (await mgr.create('Usada', '', 'ip2', free)) as { ok: true; value: { record: ReservedRecord } };
    advance(9_000_000);
    mgr.touch(b.value.record.code);
    advance(1_500_000);
    const gone = await mgr.sweep();
    assert.deepEqual(gone, [a.value.record.code]);
    assert.equal(mgr.has(b.value.record.code), true);
  });
});

describe('mesa reservada: armazenamento', () => {
  it('sobrevive a "reiniciar" (novo gerente lendo o mesmo armazenamento)', async () => {
    const store = new MemoryStore();
    const first = new ReservedManager(store, { createCooldownMs: 0 });
    const made = (await first.create('Fixa', 'senha1', 'ip', free)) as { ok: true; value: { record: ReservedRecord; ownerKey: string } };
    const second = new ReservedManager(store);
    assert.equal(second.isReady, false);
    assert.equal(await second.load(), true);
    assert.equal(second.isReady, true);
    assert.equal(second.has(made.value.record.code), true);
    assert.equal(second.checkAccess(made.value.record.code, 'senha1').ok, true);
    assert.ok((await second.update(made.value.record.code, made.value.ownerKey, { name: 'Fixa 2' })).ok, 'a chave do dono continua valendo');
  });

  it('arquivo JSON: grava, relê e remove', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'bar-'));
    try {
      const m1 = new ReservedManager(new FileStore(dir, true), { createCooldownMs: 0 });
      await m1.load();
      const made = (await m1.create('Em arquivo', '', 'ip', free)) as { ok: true; value: { record: ReservedRecord; ownerKey: string } };
      const m2 = new ReservedManager(new FileStore(dir, true));
      await m2.load();
      assert.equal(m2.info(made.value.record.code)?.name, 'Em arquivo');
      await m2.remove(made.value.record.code, made.value.ownerKey);
      const m3 = new ReservedManager(new FileStore(dir, true));
      await m3.load();
      assert.equal(m3.size, 0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('Upstash: fala a API REST (HSET/HGETALL/HDEL) e ignora registro corrompido', async () => {
    const hash = new Map<string, string>();
    const calls: string[][] = [];
    const fetchFn = async (url: string, init: { method: string; headers: Record<string, string>; body: string }) => {
      assert.equal(url, 'https://exemplo.upstash.io');
      assert.equal(init.headers.Authorization, 'Bearer tok');
      const [cmd, , f, v] = JSON.parse(init.body) as string[];
      calls.push(JSON.parse(init.body) as string[]);
      if (cmd === 'HSET') hash.set(f!, v!);
      if (cmd === 'HDEL') hash.delete(f!);
      const result = cmd === 'HGETALL' ? [...hash.entries()].flat() : 1;
      return { ok: true, status: 200, json: async () => ({ result }) };
    };
    const store = new UpstashStore('https://exemplo.upstash.io', 'tok', fetchFn);
    assert.equal(store.persistent, true);
    const rec: ReservedRecord = { code: 'ABCDE', name: 'Nuvem', passHash: null, ownerHash: 'h', createdAt: 1, lastUsedAt: 2 };
    await store.save(rec);
    hash.set('LIXO1', '{não é json');
    assert.deepEqual(await store.loadAll(), [rec]);
    await store.remove('ABCDE');
    assert.deepEqual(calls.map((c) => c[0]), ['HSET', 'HGETALL', 'HDEL']);
    const bad = new UpstashStore('https://x', 't', async () => ({ ok: false, status: 401, json: async () => ({ error: 'WRONGPASS' }) }));
    await assert.rejects(() => bad.loadAll(), /WRONGPASS/);
  });

  it('escolha pelo ambiente: Upstash > DATA_DIR > arquivo temporário', () => {
    assert.equal(createStoreFromEnv({ UPSTASH_REDIS_REST_URL: 'https://u', UPSTASH_REDIS_REST_TOKEN: 't' }) instanceof UpstashStore, true);
    const disk = createStoreFromEnv({ DATA_DIR: '/dados' });
    assert.equal(disk instanceof FileStore && disk.persistent, true);
    const tmp = createStoreFromEnv({});
    assert.equal(tmp instanceof FileStore && tmp.persistent, false);
  });

  it('falha ao gravar não derruba a reserva: fica no cache e regrava na manutenção', async () => {
    let broken = true;
    const inner = new MemoryStore();
    const flaky = { persistent: true, loadAll: () => inner.loadAll(), save: async (r: ReservedRecord) => { if (broken) throw new Error('fora do ar'); await inner.save(r); }, remove: (c: string) => inner.remove(c) };
    const mgr = new ReservedManager(flaky, { createCooldownMs: 0 });
    const made = (await mgr.create('Instável', '', 'ip', free)) as { ok: true; value: { record: ReservedRecord } };
    assert.equal((await inner.loadAll()).length, 0);
    broken = false;
    await mgr.sweep();
    assert.equal((await inner.loadAll())[0]?.code, made.value.record.code);
  });
});

describe('mesa reservada no salão', () => {
  it('reabre o mesmo código, o 1º que entra vira anfitrião, mostra nome/cadeado e conta gente', () => {
    let t = 1_000_000;
    const rooms = new RoomManager({ now: () => t });
    const halls = new HallManager(rooms, { now: () => t, graceMs: 1000, idleMs: 5000 });
    const info = { name: 'Mesa Fixa', locked: true };
    assert.equal(halls.occupancy('FXAB2'), 0);
    const first = halls.create('Ana', 's1', undefined, { code: 'FXAB2', info });
    assert.ok(first.ok);
    assert.equal(first.value.hall.code, 'FXAB2');
    assert.deepEqual(halls.view(first.value.hall).reserved, info);
    assert.equal(halls.create('Bia', 's2', undefined, { code: 'FXAB2', info }).ok, false, 'já está aberta');
    // todos saem: o salão vivo some, mas a reserva (em outro lugar) continua
    halls.leave(first.value.member.token);
    assert.equal(halls.get('FXAB2'), undefined);
    // reabre: salão vazio aguardando o primeiro
    const empty = halls.ensureFixed('FXAB2', info)!;
    assert.equal(empty.members.length, 0);
    const j = halls.join('FXAB2', 'Cai', 's3');
    assert.ok(j.ok);
    assert.equal(halls.view(j.value.hall).members[0]!.isHost, true);
    const k = halls.join('FXAB2', 'Duda', 's4');
    assert.ok(k.ok);
    assert.equal(halls.view(k.value.hall).members.filter((m) => m.isHost).length, 1);
    assert.equal(halls.occupancy('FXAB2'), 2);
    for (let i = 0; i < HALL_MAX_MEMBERS - 2; i++) assert.ok(halls.join('FXAB2', `P${i}`, `x${i}`).ok);
    const full = halls.join('FXAB2', 'Sobra', 'y');
    assert.equal(!full.ok && full.code, 'HALL_FULL');
    // salão comum não tem o campo
    assert.equal(halls.view(halls.create('Zé', 'z')!.ok ? (halls.all().find((h) => h.code !== 'FXAB2') as never) : (undefined as never)).reserved, undefined);
  });

  it('salões comuns nunca sorteiam um código de mesa reservada', () => {
    const rooms = new RoomManager();
    const halls = new HallManager(rooms);
    let calls = 0;
    halls.isReservedCode = () => calls++ < 50; // recusa os 50 primeiros sorteios
    const r = halls.create('Ana', 's1');
    assert.ok(r.ok);
    assert.ok(calls > 50, 'sorteou de novo enquanto o código era reservado');
  });
});
