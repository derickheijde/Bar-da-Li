import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { DEFAULT_LOOK } from '@boteco/shared';
import type { HallView } from '@boteco/shared';
import { placements } from './placements.ts';

const member = (id: string, table: number | null) => ({ id, nickname: id, look: DEFAULT_LOOK, connected: true, table, isHost: false });
const empty = (index: number) => ({ index, gameId: null, status: 'free' as const, memberIds: [], hostId: null, maxPlayers: 6 });

describe('posições no salão', () => {
  it('quem está sentado ocupa os assentos da mesa na ordem; os outros ficam em pé, sem repetir lugar', () => {
    const view: HallView = {
      code: 'ABCDE',
      maxMembers: 6,
      members: [member('a', 0), member('b', null), member('c', 0), member('d', 2), member('e', null)],
      tables: [
        { index: 0, gameId: 'uno', status: 'playing', memberIds: ['a', 'c'], hostId: 'a', maxPlayers: 6 },
        empty(1),
        { index: 2, gameId: 'presidente', status: 'lobby', memberIds: ['d'], hostId: 'd', maxPlayers: 6 },
        empty(3),
        empty(4),
      ],
    };
    const p = placements(view);
    assert.equal(p.get('a')!.seated, true);
    assert.equal(p.get('a')!.cards, 4, 'mesa jogando mostra cartas');
    assert.equal(p.get('d')!.cards, 0);
    assert.equal(p.get('b')!.seated, false);
    const spots = new Set([...p.values()].map((v) => `${v.x},${v.y}`));
    assert.equal(spots.size, 5, 'ninguém no mesmo ponto');
    // a e c ficam frente a frente
    assert.equal(p.get('a')!.fy, -p.get('c')!.fy);
  });
});
