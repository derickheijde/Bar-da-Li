/**
 * Geometria da mesa (pura, sem Phaser): onde cada jogador senta e de onde as cartas voam.
 * Espaço de desenho fixo (TABLE_W × TABLE_H); o Phaser escala tudo para caber na tela.
 */

export const TABLE_W = 800;
export const TABLE_H = 520;

export interface Point {
  x: number;
  y: number;
}

export interface Seat extends Point {
  playerId: string;
  /** 0 = você (embaixo); 1, 2… seguem o sentido horário da mesa. */
  slot: number;
  isYou: boolean;
}

export const CENTER: Point = { x: TABLE_W / 2, y: TABLE_H / 2 - 10 };
/** Monte de compra à esquerda do centro, descarte à direita. */
export const DRAW_PILE: Point = { x: CENTER.x - 70, y: CENTER.y };
export const DISCARD_PILE: Point = { x: CENTER.x + 70, y: CENTER.y };

/**
 * Posiciona os jogadores numa elipse: você embaixo; os demais em ordem horária
 * (na tela, "horário" a partir de baixo é ir para a esquerda e depois para cima).
 */
export function seatPositions(playerIds: readonly string[], youId: string): Seat[] {
  const n = playerIds.length;
  const me = Math.max(0, playerIds.indexOf(youId));
  const rx = TABLE_W / 2 - 95;
  const ry = TABLE_H / 2 - 70;
  return playerIds.map((playerId, i) => {
    const slot = (i - me + n) % n;
    const angle = Math.PI / 2 + (slot * 2 * Math.PI) / n; // 90° = embaixo; y cresce para baixo
    return {
      playerId,
      slot,
      isYou: slot === 0,
      x: Math.round(CENTER.x + rx * Math.cos(angle)),
      y: Math.round(CENTER.y + ry * Math.sin(angle)),
    };
  });
}

/** Quantas miniaturas de carta fechada mostrar para uma mão (o número exato vem num selo). */
export function miniCardCount(handCount: number): number {
  return Math.max(0, Math.min(handCount, 7));
}

/** Deslocamento horizontal da i-ésima miniatura num leque de `count` cartas. */
export function fanOffset(i: number, count: number, spacing = 12): number {
  return (i - (count - 1) / 2) * spacing;
}

/** Ponto de partida de uma carta jogada por `playerId`. */
export function seatOf(seats: readonly Seat[], playerId: string): Point {
  const s = seats.find((x) => x.playerId === playerId);
  return s ? { x: s.x, y: s.y } : { ...CENTER };
}
