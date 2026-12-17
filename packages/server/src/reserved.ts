import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, normalizeRoomCode, validateTableName, validateTablePassword } from '@boteco/shared';
import type { ErrorCode, ReservedInfo } from '@boteco/shared';

/**
 * Mesas Reservadas (salões fixos). O salão em si (quem está dentro, mesas de jogo) continua só na memória;
 * o que fica guardado é a "reserva": código, nome, senha (só o hash) e a chave do dono (só o hash).
 * Todas as reservas ficam também num cache em memória, então listar e entrar é instantâneo; o armazenamento
 * (arquivo ou Upstash) só serve para sobreviver a reinícios.
 */

export interface ReservedRecord {
  code: string;
  name: string;
  /** scrypt da senha (`sal:hash` em hex), ou null se a mesa é pública. */
  passHash: string | null;
  /** sha256 da chave do dono. */
  ownerHash: string;
  createdAt: number;
  lastUsedAt: number;
}

export type Fail = { ok: false; code: ErrorCode; message: string };
export type Res<T> = { ok: true; value: T } | Fail;
const fail = (code: ErrorCode, message: string): Fail => ({ ok: false, code, message });

// ---------------------------------------------------------------- armazenamento

export interface ReservedStore {
  /** As mesas sobrevivem a um reinício do servidor? Se não, o jogo avisa quem reserva. */
  readonly persistent: boolean;
  loadAll(): Promise<ReservedRecord[]>;
  save(rec: ReservedRecord): Promise<void>;
  remove(code: string): Promise<void>;
}

export class MemoryStore implements ReservedStore {
  readonly persistent = false;
  private readonly m = new Map<string, ReservedRecord>();
  async loadAll(): Promise<ReservedRecord[]> {
    return [...this.m.values()];
  }
  async save(rec: ReservedRecord): Promise<void> {
    this.m.set(rec.code, { ...rec });
  }
  async remove(code: string): Promise<void> {
    this.m.delete(code);
  }
}

/** Um arquivo JSON. Serve para rodar no PC e para um disco persistente (DATA_DIR). */
export class FileStore implements ReservedStore {
  private readonly file: string;
  private cache = new Map<string, ReservedRecord>();
  private loaded = false;
  private queue: Promise<void> = Promise.resolve();
  readonly persistent: boolean;
  constructor(dir: string, persistent: boolean) {
    this.file = join(dir, 'mesas-reservadas.json');
    this.persistent = persistent;
  }
  async loadAll(): Promise<ReservedRecord[]> {
    try {
      const raw = JSON.parse(await readFile(this.file, 'utf8')) as unknown;
      if (Array.isArray(raw)) for (const r of raw) if (isRecord(r)) this.cache.set(r.code, r);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Mesas reservadas: não consegui ler o arquivo:', (e as Error).message);
    }
    this.loaded = true;
    return [...this.cache.values()];
  }
  private flush(): Promise<void> {
    this.queue = this.queue.then(async () => {
      await mkdir(dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      await writeFile(tmp, JSON.stringify([...this.cache.values()]), 'utf8');
      await rename(tmp, this.file);
    });
    return this.queue;
  }
  async save(rec: ReservedRecord): Promise<void> {
    if (!this.loaded) await this.loadAll();
    this.cache.set(rec.code, { ...rec });
    await this.flush();
  }
  async remove(code: string): Promise<void> {
    if (!this.loaded) await this.loadAll();
    this.cache.delete(code);
    await this.flush();
  }
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Upstash Redis pela API REST (só `fetch`, sem biblioteca). Tudo num hash: campo = código, valor = JSON. */
export class UpstashStore implements ReservedStore {
  readonly persistent = true;
  private readonly url: string;
  private readonly token: string;
  private readonly fetchFn: FetchLike;
  private readonly key: string;
  constructor(url: string, token: string, fetchFn: FetchLike = fetch as unknown as FetchLike, key = 'boteco:mesas-reservadas') {
    this.url = url;
    this.token = token;
    this.fetchFn = fetchFn;
    this.key = key;
  }
  private async cmd(args: string[]): Promise<unknown> {
    const res = await this.fetchFn(this.url, { method: 'POST', headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    const body = (await res.json()) as { result?: unknown; error?: string };
    if (!res.ok || body.error) throw new Error(body.error ?? `HTTP ${res.status}`);
    return body.result;
  }
  async loadAll(): Promise<ReservedRecord[]> {
    const flat = (await this.cmd(['HGETALL', this.key])) as unknown;
    const out: ReservedRecord[] = [];
    if (Array.isArray(flat)) {
      for (let i = 1; i < flat.length; i += 2) {
        try {
          const r = JSON.parse(String(flat[i])) as unknown;
          if (isRecord(r)) out.push(r);
        } catch {
          /* registro corrompido: ignora */
        }
      }
    }
    return out;
  }
  async save(rec: ReservedRecord): Promise<void> {
    await this.cmd(['HSET', this.key, rec.code, JSON.stringify(rec)]);
  }
  async remove(code: string): Promise<void> {
    await this.cmd(['HDEL', this.key, code]);
  }
}

export function isRecord(r: unknown): r is ReservedRecord {
  if (typeof r !== 'object' || r === null) return false;
  const o = r as Record<string, unknown>;
  return (
    typeof o.code === 'string' &&
    normalizeRoomCode(o.code) === o.code &&
    typeof o.name === 'string' &&
    (o.passHash === null || typeof o.passHash === 'string') &&
    typeof o.ownerHash === 'string' &&
    typeof o.createdAt === 'number' &&
    typeof o.lastUsedAt === 'number'
  );
}

/** Escolhe o armazenamento pelas variáveis de ambiente (Upstash > disco persistente > arquivo local temporário). */
export function createStoreFromEnv(env: Record<string, string | undefined>): ReservedStore {
  const url = env.UPSTASH_REDIS_REST_URL?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) return new UpstashStore(url, token);
  if (env.DATA_DIR?.trim()) return new FileStore(env.DATA_DIR.trim(), true);
  return new FileStore(join(process.cwd(), 'data'), false);
}

// ---------------------------------------------------------------- senha e chave

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${scryptSync(password, salt, 32).toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(':');
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const got = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return got.length === expected.length && timingSafeEqual(got, expected);
}

const sha = (s: string): string => createHash('sha256').update(s).digest('hex');

// ---------------------------------------------------------------- gerente

export interface ReservedManagerOptions {
  now?: () => number;
  /** Máximo de mesas reservadas no servidor inteiro. */
  maxTables?: number;
  /** Tempo mínimo entre duas reservas feitas pela mesma origem (IP). */
  createCooldownMs?: number;
  /** Mesas sem uso por tanto tempo são apagadas. */
  unusedExpiryMs?: number;
}

const DAY = 86_400_000;

export class ReservedManager {
  private readonly byCode = new Map<string, ReservedRecord>();
  private readonly now: () => number;
  private readonly maxTables: number;
  private readonly cooldownMs: number;
  private readonly expiryMs: number;
  private readonly lastCreate = new Map<string, number>();
  private readonly attempts = new Map<string, { start: number; count: number }>();
  /** Reservas que ainda não conseguiram ser gravadas no armazenamento (tentamos de novo na manutenção). */
  private readonly pending = new Set<string>();
  private ready = false;

  private readonly store: ReservedStore;

  constructor(store: ReservedStore, opts: ReservedManagerOptions = {}) {
    this.store = store;
    this.now = opts.now ?? Date.now;
    this.maxTables = opts.maxTables ?? 300;
    this.cooldownMs = opts.createCooldownMs ?? 15_000;
    this.expiryMs = (opts.unusedExpiryMs ?? 120 * DAY);
  }

  get persistent(): boolean {
    return this.store.persistent;
  }
  get size(): number {
    return this.byCode.size;
  }
  get isReady(): boolean {
    return this.ready;
  }

  /** Lê tudo do armazenamento para o cache. Devolve false se falhou (tente de novo depois). */
  async load(): Promise<boolean> {
    try {
      for (const r of await this.store.loadAll()) if (!this.byCode.has(r.code)) this.byCode.set(r.code, r);
      this.ready = true;
      return true;
    } catch (e) {
      console.error('Mesas reservadas: não consegui ler o armazenamento:', (e as Error).message);
      return false;
    }
  }

  has(code: string): boolean {
    return this.byCode.has(code);
  }

  info(code: string): ReservedInfo | null {
    const r = this.byCode.get(code);
    return r ? { name: r.name, locked: r.passHash !== null } : null;
  }

  /** Lista para a tela inicial; `online` vem de quem chama (o salão vivo). */
  list(online: (code: string) => number, max: number): Array<{ code: string; name: string; locked: boolean; online: number; max: number }> {
    return [...this.byCode.values()]
      .map((r) => ({ code: r.code, name: r.name, locked: r.passHash !== null, online: online(r.code), max }))
      .sort((a, b) => b.online - a.online || a.name.localeCompare(b.name, 'pt-BR'));
  }

  async create(nameRaw: unknown, passwordRaw: unknown, originKey: string, isCodeBusy: (code: string) => boolean): Promise<Res<{ record: ReservedRecord; ownerKey: string }>> {
    const name = validateTableName(nameRaw);
    if (!name.ok) return fail('INVALID_TABLE_NAME', name.message);
    const pw = validateTablePassword(passwordRaw);
    if (!pw.ok) return fail('INVALID_PASSWORD', pw.message);
    if (this.byCode.size >= this.maxTables) return fail('SERVER_BUSY', 'O limite de mesas reservadas do servidor foi atingido.');
    if (this.nameTaken(name.value)) return fail('TABLE_NAME_TAKEN', 'Já existe uma mesa reservada com esse nome.');
    const t = this.now();
    const last = this.lastCreate.get(originKey);
    if (last !== undefined && t - last < this.cooldownMs) return fail('RATE_LIMITED', 'Calma! Espere alguns segundos para reservar outra mesa.');
    this.lastCreate.set(originKey, t);
    const ownerKey = randomBytes(18).toString('base64url');
    const record: ReservedRecord = {
      code: this.freshCode(isCodeBusy),
      name: name.value,
      passHash: pw.value ? hashPassword(pw.value) : null,
      ownerHash: sha(ownerKey),
      createdAt: t,
      lastUsedAt: t,
    };
    this.byCode.set(record.code, record);
    await this.persist(record);
    return { ok: true, value: { record, ownerKey } };
  }

  /** Confere a senha para entrar (mesa pública: sempre vale). Limita tentativas erradas por mesa. */
  checkAccess(code: string, password: unknown): Res<ReservedRecord> {
    const r = this.byCode.get(code);
    if (!r) return fail('HALL_NOT_FOUND', 'Salão não encontrado. Confira o link ou o código.');
    if (r.passHash === null) return { ok: true, value: r };
    if (typeof password !== 'string' || password === '') return fail('PASSWORD_REQUIRED', 'Esta mesa tem senha. Digite a senha para entrar.');
    const t = this.now();
    const a = this.attempts.get(code);
    if (a && t - a.start < 60_000 && a.count >= 6) return fail('RATE_LIMITED', 'Muitas tentativas erradas. Espere um minuto e tente de novo.');
    if (password.length > 200 || !verifyPassword(password, r.passHash)) {
      if (!a || t - a.start >= 60_000) this.attempts.set(code, { start: t, count: 1 });
      else a.count += 1;
      return fail('WRONG_PASSWORD', 'Senha incorreta.');
    }
    this.attempts.delete(code);
    return { ok: true, value: r };
  }

  /** Marca uso (no máximo uma gravação por hora e mesa). */
  touch(code: string): void {
    const r = this.byCode.get(code);
    if (!r) return;
    const t = this.now();
    if (t - r.lastUsedAt < 3_600_000) return;
    r.lastUsedAt = t;
    void this.persist(r);
  }

  private owned(code: string, ownerKey: unknown): Res<ReservedRecord> {
    const r = this.byCode.get(code);
    if (!r) return fail('HALL_NOT_FOUND', 'Essa mesa reservada não existe mais.');
    if (typeof ownerKey !== 'string' || ownerKey.length === 0 || ownerKey.length > 100) return fail('NOT_OWNER', 'Só quem reservou a mesa pode mudá-la.');
    const a = Buffer.from(sha(ownerKey));
    const b = Buffer.from(r.ownerHash);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return fail('NOT_OWNER', 'Só quem reservou a mesa pode mudá-la.');
    return { ok: true, value: r };
  }

  async update(code: string, ownerKey: unknown, patch: { name?: unknown; password?: unknown }): Promise<Res<ReservedRecord>> {
    const own = this.owned(code, ownerKey);
    if (!own.ok) return own;
    const r = own.value;
    let name = r.name;
    let passHash = r.passHash;
    if (patch.name !== undefined) {
      const n = validateTableName(patch.name);
      if (!n.ok) return fail('INVALID_TABLE_NAME', n.message);
      if (this.nameTaken(n.value, code)) return fail('TABLE_NAME_TAKEN', 'Já existe uma mesa reservada com esse nome.');
      name = n.value;
    }
    if (patch.password !== undefined) {
      if (patch.password === null) passHash = null;
      else {
        const p = validateTablePassword(patch.password);
        if (!p.ok) return fail('INVALID_PASSWORD', p.message);
        passHash = p.value ? hashPassword(p.value) : null;
      }
    }
    r.name = name;
    r.passHash = passHash;
    await this.persist(r);
    return { ok: true, value: r };
  }

  async remove(code: string, ownerKey: unknown): Promise<Res<ReservedRecord>> {
    const own = this.owned(code, ownerKey);
    if (!own.ok) return own;
    this.byCode.delete(code);
    this.pending.delete(code);
    try {
      await this.store.remove(code);
    } catch (e) {
      console.error('Mesas reservadas: não consegui apagar no armazenamento:', (e as Error).message);
    }
    return own;
  }

  /** Manutenção periódica: apaga mesas esquecidas, regrava o que falhou e limpa contadores. */
  async sweep(): Promise<string[]> {
    const t = this.now();
    const gone: string[] = [];
    for (const r of [...this.byCode.values()]) {
      if (t - r.lastUsedAt > this.expiryMs) {
        this.byCode.delete(r.code);
        this.pending.delete(r.code);
        gone.push(r.code);
        try {
          await this.store.remove(r.code);
        } catch {
          /* tenta de novo no próximo ciclo? já saiu do cache: a mesa expirada volta no próximo carregamento e sai de novo */
        }
      }
    }
    for (const code of [...this.pending]) {
      const r = this.byCode.get(code);
      if (!r) this.pending.delete(code);
      else await this.persist(r);
    }
    for (const [k, v] of this.lastCreate) if (t - v > this.cooldownMs * 4) this.lastCreate.delete(k);
    for (const [k, v] of this.attempts) if (t - v.start > 120_000) this.attempts.delete(k);
    return gone;
  }

  private async persist(r: ReservedRecord): Promise<void> {
    try {
      await this.store.save(r);
      this.pending.delete(r.code);
    } catch (e) {
      this.pending.add(r.code);
      console.error('Mesas reservadas: não consegui gravar (vou tentar de novo):', (e as Error).message);
    }
  }

  private nameTaken(name: string, exceptCode?: string): boolean {
    const low = name.toLocaleLowerCase('pt-BR');
    for (const r of this.byCode.values()) if (r.code !== exceptCode && r.name.toLocaleLowerCase('pt-BR') === low) return true;
    return false;
  }

  private freshCode(isBusy: (code: string) => boolean): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
      if (!this.byCode.has(code) && !isBusy(code)) return code;
    }
  }
}
