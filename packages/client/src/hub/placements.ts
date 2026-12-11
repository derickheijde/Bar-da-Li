import type { HallPos, HallView } from '@boteco/shared';
import { SALON_TABLES, STANDING_SPOTS, tableSeats } from '../art/salon.ts';

/** Onde cada pessoa aparece agora: sentada num assento da mesa ou em pé. */
export interface Placement {
  x: number;
  y: number;
  fx: number;
  fy: number;
  seated: boolean;
  /** Mesa jogando: as cartas aparecem nas mãos. */
  cards: number;
}

/** Calcula a posição de cada membro (pura: serve ao desenho e aos testes). */
export function placements(view: HallView, positions?: ReadonlyMap<string, HallPos>): Map<string, Placement> {
  const out = new Map<string, Placement>();
  view.members.forEach((m, i) => {
    if (m.table !== null) {
      const tableInfo = view.tables[m.table];
      const t = SALON_TABLES[m.table];
      const k = tableInfo ? tableInfo.memberIds.indexOf(m.id) : -1;
      const seat = t && k >= 0 ? tableSeats(t)[k] : undefined;
      if (seat) {
        out.set(m.id, { x: seat.x, y: seat.y, fx: seat.fx, fy: seat.fy, seated: true, cards: tableInfo?.status === 'playing' ? 4 : 0 });
        return;
      }
    }
    const pos = positions?.get(m.id);
    const spot = STANDING_SPOTS[i % STANDING_SPOTS.length]!;
    out.set(m.id, pos ? { x: pos.x, y: pos.y, fx: pos.fx, fy: pos.fy, seated: false, cards: 0 } : { x: spot.x, y: spot.y, fx: 0, fy: 1, seated: false, cards: 0 });
  });
  return out;
}
