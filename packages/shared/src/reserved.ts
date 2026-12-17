/**
 * Mesa Reservada: um salão fixo, com nome (e senha opcional), que fica guardado no servidor e pode ser
 * aberto de novo quando quiser, pelo mesmo código/link. Só tipos e validações (rodam no cliente e no servidor).
 */

export const TABLE_NAME_MIN = 3;
export const TABLE_NAME_MAX = 30;
export const TABLE_PASSWORD_MIN = 4;
export const TABLE_PASSWORD_MAX = 32;

/** Linha da lista "Entrar numa Mesa Reservada". */
export interface ReservedSummary {
  code: string;
  name: string;
  /** Tem senha. */
  locked: boolean;
  /** Pessoas dentro agora (e quantas cabem). */
  online: number;
  max: number;
}

/** Resposta da lista. `persistent` = o servidor guarda as mesas de forma permanente (senão somem ao reiniciar). */
export interface ReservedList {
  tables: ReservedSummary[];
  persistent: boolean;
}

/** O que o salão mostra sobre a mesa reservada em que está. */
export interface ReservedInfo {
  name: string;
  locked: boolean;
}

export type TextResult = { ok: true; value: string } | { ok: false; message: string };

export function validateTableName(raw: unknown): TextResult {
  if (typeof raw !== 'string') return { ok: false, message: 'Dê um nome para a mesa.' };
  const value = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value)) return { ok: false, message: 'O nome contém caracteres inválidos.' };
  const len = [...value].length;
  if (len < TABLE_NAME_MIN) return { ok: false, message: `O nome precisa ter pelo menos ${TABLE_NAME_MIN} caracteres.` };
  if (len > TABLE_NAME_MAX) return { ok: false, message: `O nome pode ter no máximo ${TABLE_NAME_MAX} caracteres.` };
  return { ok: true, value };
}

/** Senha da mesa: vazia/ausente = mesa pública (devolve ''). */
export function validateTablePassword(raw: unknown): TextResult {
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: '' };
  if (typeof raw !== 'string') return { ok: false, message: 'Senha inválida.' };
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(raw)) return { ok: false, message: 'A senha contém caracteres inválidos.' };
  const len = [...raw].length;
  if (len < TABLE_PASSWORD_MIN) return { ok: false, message: `A senha precisa ter pelo menos ${TABLE_PASSWORD_MIN} caracteres.` };
  if (len > TABLE_PASSWORD_MAX) return { ok: false, message: `A senha pode ter no máximo ${TABLE_PASSWORD_MAX} caracteres.` };
  return { ok: true, value: raw };
}
