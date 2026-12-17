import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import type { ReservedSummary } from '@boteco/shared';
import { filterTables, freeSeats, isFull, seatsLabel } from './reserved.ts';

const t = (name: string, online: number, code = 'ABCDE', locked = false): ReservedSummary => ({ code, name, online, max: 12, locked });

describe('lista de mesas reservadas', () => {
  it('conta vagas e rotula', () => {
    assert.equal(freeSeats(t('A', 2)), 10);
    assert.equal(seatsLabel(t('A', 0)), 'Vazia · 12 vagas');
    assert.equal(seatsLabel(t('A', 2)), '2/12 no salão · 10 vagas');
    assert.equal(seatsLabel(t('A', 11)), '11/12 no salão · 1 vaga');
    assert.equal(seatsLabel(t('A', 12)), 'Lotada (12/12)');
    assert.equal(isFull(t('A', 12)), true);
    assert.equal(isFull(t('A', 11)), false);
  });
  it('filtra por nome (sem acento nem maiúscula) ou código', () => {
    const list = [t('Turma do Truco', 1, 'K7M2P'), t('Família Ávila', 0, 'R9CKB'), t('Xadrez da Li', 3, 'Q2W3E')];
    assert.deepEqual(filterTables(list, 'avila').map((x) => x.name), ['Família Ávila']);
    assert.deepEqual(filterTables(list, ' TRUCO ').map((x) => x.name), ['Turma do Truco']);
    assert.deepEqual(filterTables(list, 'q2w').map((x) => x.name), ['Xadrez da Li']);
    assert.equal(filterTables(list, '').length, 3);
    assert.equal(filterTables(list, 'zzz').length, 0);
  });
});
