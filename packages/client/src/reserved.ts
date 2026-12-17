import type { ReservedSummary } from '@boteco/shared';

/** Ajudas da lista "Mesas Reservadas" (sem DOM, para testar). */

export const freeSeats = (t: ReservedSummary): number => Math.max(0, t.max - t.online);
export const isFull = (t: ReservedSummary): boolean => freeSeats(t) === 0;

/** "2/6 no salão · 4 vagas" / "Lotada (6/6)" / "Vazia · 6 vagas". */
export function seatsLabel(t: ReservedSummary): string {
  if (isFull(t)) return `Lotada (${t.online}/${t.max})`;
  const free = freeSeats(t);
  const vagas = `${free} ${free === 1 ? 'vaga' : 'vagas'}`;
  return t.online === 0 ? `Vazia · ${vagas}` : `${t.online}/${t.max} no salão · ${vagas}`;
}

const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');

/** Filtra por parte do nome ou do código, sem diferenciar maiúsculas nem acentos. */
export function filterTables(list: readonly ReservedSummary[], query: string): ReservedSummary[] {
  const q = fold(query.trim());
  if (!q) return [...list];
  return list.filter((t) => fold(t.name).includes(q) || t.code.toLowerCase().includes(q));
}
