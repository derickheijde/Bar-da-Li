import type { Painter } from './painter.ts';

/** Peças de cenário em "pixel art" simples: formas chapadas com contorno escuro. */

export type Side = 'top' | 'bottom' | 'left' | 'right';

export const PAL = {
  outline: 0x3a2410,
  floorA: 0xd6aa73,
  floorB: 0xbf8c5a,
  floorDot: 0x9c6c3f,
  yellow: 0xf6c91c,
  yellowLight: 0xffe066,
  yellowDark: 0xd9a400,
  yellowShadow: 0x9a7200,
  red: 0xd2232a,
  glass: 0xf4c25b,
  foam: 0xfff6dc,
  brown: 0x6e3b17,
  brownDark: 0x4a2710,
  green: 0x2f8f4e,
  greenDark: 0x1f6a37,
  white: 0xffffff,
} as const;

/** Gerador pseudo-aleatório determinístico (a arte é sempre igual). */
export function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function drawFloor(p: Painter, x: number, y: number, w: number, h: number, tile = 40, seed = 7): void {
  const rnd = lcg(seed);
  for (let ty = 0; ty < h; ty += tile) {
    for (let tx = 0; tx < w; tx += tile) {
      const odd = (tx / tile + ty / tile) % 2 === 0;
      p.rect(x + tx, y + ty, Math.min(tile, w - tx), Math.min(tile, h - ty), odd ? PAL.floorA : PAL.floorB);
      for (let i = 0; i < 3; i++) {
        const dx = Math.floor(rnd() * (tile / 4)) * 4;
        const dy = Math.floor(rnd() * (tile / 4)) * 4;
        if (tx + dx < w && ty + dy < h) p.rect(x + tx + dx, y + ty + dy, 4, 4, PAL.floorDot, 0.35);
      }
    }
  }
}

/** Mapeia um retângulo do desenho local (cadeira "olhando para baixo") para o lado pedido. */
function mapRect(side: Side, cx: number, cy: number, u: number, v: number, w: number, h: number) {
  switch (side) {
    case 'top':
      return { x: cx + u, y: cy + v, w, h };
    case 'bottom':
      return { x: cx - u - w, y: cy - v - h, w, h };
    case 'left':
      return { x: cx + v, y: cy + u, w: h, h: w };
    case 'right':
      return { x: cx - v - h, y: cy - u - w, w: h, h: w };
  }
}

/**
 * Cadeira de plástico amarela vista de cima. `side` diz de que lado da mesa ela está
 * (o encosto fica longe da mesa). (cx, cy) é o centro; `s` é a escala.
 */
export function drawChair(p: Painter, cx: number, cy: number, side: Side, s = 1): void {
  const R = (u: number, v: number, w: number, h: number, r: number, color: number, alpha?: number) => {
    const m = mapRect(side, cx, cy, u * s, v * s, w * s, h * s);
    p.rrect(m.x, m.y, m.w, m.h, r * s, color, alpha);
  };
  R(-26, -22, 60, 56, 10, 0x000000, 0.25); // sombra
  R(-31, -29, 62, 58, 11, PAL.yellowShadow); // contorno
  R(-30, -12, 10, 40, 5, PAL.yellowDark); // braços
  R(20, -12, 10, 40, 5, PAL.yellowDark);
  R(-22, -10, 44, 36, 7, PAL.yellow); // assento
  R(-18, -6, 36, 6, 3, PAL.yellowLight, 0.7);
  R(-26, -28, 52, 17, 8, PAL.yellow); // encosto
  R(-20, -25, 4, 9, 2, PAL.yellowShadow); // frestas
  R(-6, -25, 4, 9, 2, PAL.yellowShadow);
  R(8, -25, 4, 9, 2, PAL.yellowShadow);
}

/** Mesa de plástico amarela (vista de cima), com borda mais clara. */
export function drawTable(p: Painter, x: number, y: number, w: number, h: number): void {
  p.rrect(x + 6, y + 10, w, h, 12, 0x000000, 0.28);
  p.rrect(x - 3, y - 3, w + 6, h + 6, 14, PAL.yellowShadow);
  p.rrect(x, y, w, h, 12, PAL.yellow);
  p.rrect(x + 6, y + 6, w - 12, h - 12, 8, PAL.yellowLight, 0.35);
  p.rrect(x + 10, y + 10, w - 20, h - 20, 6, PAL.yellow);
  for (const [cx, cy] of [
    [x + 4, y + 4],
    [x + w - 12, y + 4],
    [x + 4, y + h - 12],
    [x + w - 12, y + h - 12],
  ] as const) {
    p.rect(cx, cy, 8, 8, PAL.yellowDark);
  }
}

export function drawMug(p: Painter, x: number, y: number, s = 1): void {
  p.rect(x + 3 * s, y + 3 * s, 16 * s, 22 * s, 0x000000, 0.25);
  p.rrect(x - 1 * s, y - 1 * s, 18 * s, 24 * s, 3 * s, PAL.outline);
  p.rect(x + 1 * s, y + 5 * s, 14 * s, 16 * s, PAL.glass);
  p.rect(x + 1 * s, y + 1 * s, 14 * s, 5 * s, PAL.foam);
  p.rect(x + 3 * s, y + 8 * s, 3 * s, 10 * s, 0xffe29a, 0.8);
}

export function drawBottle(p: Painter, x: number, y: number, s = 1): void {
  p.rect(x + 3 * s, y + 3 * s, 12 * s, 30 * s, 0x000000, 0.25);
  p.rrect(x - 1 * s, y + 8 * s, 14 * s, 26 * s, 3 * s, PAL.outline);
  p.rect(x + 3 * s, y - 1 * s, 6 * s, 12 * s, PAL.outline);
  p.rect(x + 4 * s, y + 0 * s, 4 * s, 10 * s, 0x8a4b1c);
  p.rect(x + 1 * s, y + 10 * s, 10 * s, 22 * s, 0x8a4b1c);
  p.rect(x + 1 * s, y + 18 * s, 10 * s, 8 * s, PAL.yellow);
  p.circle(x + 6 * s, y + 22 * s, 2 * s, PAL.red);
}

/** Pilha de cartas fechadas (azul-escuro) desenhada direto no cenário. */
export function drawCardBackFlat(p: Painter, x: number, y: number, w: number, h: number): void {
  p.rrect(x, y, w, h, 3, PAL.white);
  p.rrect(x + 2, y + 2, w - 4, h - 4, 2, 0x233a8f);
  p.rect(x + 5, y + 5, w - 10, h - 10, 0x2f4cb3, 0.7);
}

/**
 * Logotipo da mesa: referência bem-humorada a uma cerveja conhecida, mas com marca própria:
 * seta circular vermelha (sentido horário) e o nome "SKÅL" ("saúde", em sueco), de outra grafia.
 */
export function drawLogo(p: Painter, cx: number, cy: number, s = 1): void {
  const r = 24 * s;
  const w = 8 * s;
  const a0 = (-40 * Math.PI) / 180; // começa à direita, um pouco acima
  const a1 = (250 * Math.PI) / 180; // dá a volta quase completa, no sentido horário
  const steps = 26;
  let prev: [number, number] | null = null;
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    const pt: [number, number] = [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    if (prev) p.line(prev[0], prev[1], pt[0], pt[1], w * (0.55 + (0.45 * i) / steps), PAL.red);
    prev = pt;
  }
  // ponta da seta, na direção da tangente (sentido horário)
  const tx = -Math.sin(a1);
  const ty = Math.cos(a1);
  const ex = cx + r * Math.cos(a1);
  const ey = cy + r * Math.sin(a1);
  const nx = Math.cos(a1);
  const ny = Math.sin(a1);
  p.poly(
    [
      [ex + tx * 14 * s, ey + ty * 14 * s],
      [ex + nx * 13 * s, ey + ny * 13 * s],
      [ex - nx * 13 * s, ey - ny * 13 * s],
    ],
    PAL.red,
  );
  p.circle(cx, cy, 6 * s, PAL.glass); // bolha de cerveja no centro
  p.circle(cx, cy - 2 * s, 3 * s, PAL.foam);
  p.text('SKÅL', cx, cy + 40 * s, { size: Math.round(17 * s), color: '#d2232a', bold: true, italic: true });
}

export function drawPlant(p: Painter, x: number, y: number, s = 1): void {
  p.ellipse(x + 4 * s, y + 38 * s, 46 * s, 16 * s, 0x000000, 0.25);
  p.rrect(x - 16 * s, y + 18 * s, 32 * s, 26 * s, 4 * s, 0x9a4f22);
  p.rect(x - 16 * s, y + 18 * s, 32 * s, 5 * s, 0x7a3a15);
  for (const [dx, dy, rot] of [
    [-22, -6, -1],
    [22, -6, 1],
    [0, -26, 0],
    [-12, -16, -0.5],
    [12, -16, 0.5],
  ] as const) {
    p.poly(
      [
        [x, y + 18 * s],
        [x + (dx - 10 + rot * 6) * s, y + (dy + 6) * s],
        [x + dx * s, y + (dy - 18) * s],
        [x + (dx + 10 + rot * 6) * s, y + (dy + 6) * s],
      ],
      PAL.green,
    );
    p.line(x, y + 18 * s, x + dx * s, y + (dy - 10) * s, 2 * s, PAL.greenDark);
  }
}
