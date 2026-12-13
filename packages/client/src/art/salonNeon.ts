import type { Painter } from './painter.ts';
import { lcg, mapRect } from './props.ts';
import type { Side } from './props.ts';
import { SALON_H, SALON_TABLES, SALON_W, tableSeats } from './salon.ts';

/**
 * Salão do bar — versão NEON (lounge futurista).
 * Tudo fica exatamente onde está no salão clássico (mesas, cadeiras, balcão, computador, plantas…):
 * só mudam as cores, os materiais e a iluminação. Por isso o mapa de colisão e as posições dos
 * assentos valem para as duas versões.
 */
export const NEON = {
  void: 0x05071a,
  floorA: 0x0e1331,
  floorB: 0x0a0f28,
  wallIn: 0x161c4a,
  violet: 0x8b5cf6,
  purple: 0x7c3aed,
  blue: 0x38bdf8,
  cyan: 0x22d3ee,
  pink: 0xe879f9,
  lime: 0x86efac,
  wood: 0x2a1838,
  woodLight: 0x3a2350,
  steel: 0x1d2552,
  white: 0xf5f3ff,
} as const;

// ---------------------------------------------------------------- luzes (brilho feito de camadas translúcidas)

/** Halo redondo: várias camadas, de fora para dentro, cada vez mais fortes. */
export function halo(p: Painter, x: number, y: number, r: number, color: number, a = 0.5): void {
  for (let i = 5; i >= 1; i--) p.circle(x, y, r * (0.35 + 0.13 * i), color, (a * (6 - i)) / 14);
}

/** Halo oval (luz no chão). */
export function haloOval(p: Painter, x: number, y: number, w: number, h: number, color: number, a = 0.4): void {
  for (let i = 5; i >= 1; i--) p.ellipse(x, y, w * (0.3 + 0.14 * i), h * (0.3 + 0.14 * i), color, (a * (6 - i)) / 14);
}

/** Tubo de neon: brilho largo e fraco por fora, núcleo claro por dentro. */
export function neonLine(p: Painter, x1: number, y1: number, x2: number, y2: number, color: number, w = 2, a = 1): void {
  p.line(x1, y1, x2, y2, w * 5, color, 0.07 * a);
  p.line(x1, y1, x2, y2, w * 3, color, 0.14 * a);
  p.line(x1, y1, x2, y2, w * 1.8, color, 0.35 * a);
  p.line(x1, y1, x2, y2, w, color, a);
  p.line(x1, y1, x2, y2, Math.max(1, w * 0.4), 0xffffff, 0.75 * a);
}

/** Caixa com borda de neon e corpo escuro. */
export function neonBox(p: Painter, x: number, y: number, w: number, h: number, r: number, color: number, body: number, t = 2): void {
  p.rrect(x - 7, y - 7, w + 14, h + 14, r + 7, color, 0.06);
  p.rrect(x - 4, y - 4, w + 8, h + 8, r + 4, color, 0.12);
  p.rrect(x - 2, y - 2, w + 4, h + 4, r + 2, color, 0.3);
  p.rrect(x, y, w, h, r, color);
  p.rrect(x + t, y + t, w - 2 * t, h - 2 * t, Math.max(0, r - t), body);
}

// ---------------------------------------------------------------- peças

export type Suit = 'spade' | 'heart' | 'diamond' | 'club';

/** Silhueta de um naipe (centro cx,cy; `r` ≈ meia altura), desenhada em uma única cor. */
function suitShape(p: Painter, suit: Suit, cx: number, cy: number, r: number, color: number, alpha = 1): void {
  const tri = (a: [number, number], b: [number, number], c: [number, number]) => p.poly([a, b, c], color, alpha);
  switch (suit) {
    case 'heart':
      p.circle(cx - 0.5 * r, cy - 0.3 * r, 0.56 * r, color, alpha);
      p.circle(cx + 0.5 * r, cy - 0.3 * r, 0.56 * r, color, alpha);
      tri([cx - 1.04 * r, cy - 0.05 * r], [cx + 1.04 * r, cy - 0.05 * r], [cx, cy + 1.05 * r]);
      break;
    case 'diamond':
      p.poly([[cx, cy - 1.15 * r], [cx + 0.82 * r, cy], [cx, cy + 1.15 * r], [cx - 0.82 * r, cy]], color, alpha);
      break;
    case 'spade':
      p.circle(cx - 0.5 * r, cy + 0.12 * r, 0.56 * r, color, alpha);
      p.circle(cx + 0.5 * r, cy + 0.12 * r, 0.56 * r, color, alpha);
      tri([cx - 1.04 * r, cy + 0.2 * r], [cx + 1.04 * r, cy + 0.2 * r], [cx, cy - 1.1 * r]);
      tri([cx, cy + 0.2 * r], [cx - 0.42 * r, cy + 1.08 * r], [cx + 0.42 * r, cy + 1.08 * r]);
      break;
    case 'club':
      p.circle(cx, cy - 0.5 * r, 0.52 * r, color, alpha);
      p.circle(cx - 0.56 * r, cy + 0.22 * r, 0.52 * r, color, alpha);
      p.circle(cx + 0.56 * r, cy + 0.22 * r, 0.52 * r, color, alpha);
      tri([cx, cy - 0.1 * r], [cx - 0.38 * r, cy + 1.08 * r], [cx + 0.38 * r, cy + 1.08 * r]);
      break;
  }
}

/** Naipe em tubo de neon: brilho por fora, contorno colorido e miolo escuro com um tom suave. */
function neonSuit(p: Painter, suit: Suit, cx: number, cy: number, r: number, color: number): void {
  suitShape(p, suit, cx, cy, r * 1.55, color, 0.06);
  suitShape(p, suit, cx, cy, r * 1.3, color, 0.12);
  suitShape(p, suit, cx, cy, r * 1.12, color, 0.3);
  suitShape(p, suit, cx, cy, r, color);
  suitShape(p, suit, cx, cy, r * 0.72, 0x07142e);
  suitShape(p, suit, cx, cy, r * 0.72, color, 0.22);
  p.circle(cx - 0.3 * r, cy - 0.35 * r, Math.max(1, 0.1 * r), 0xffffff, 0.8);
}

/** Os 4 naipes na placa do cardápio (2 × 2): mesma área de antes. */
export const NEON_SUITS: ReadonlyArray<{ suit: Suit; x: number; y: number; color: number }> = [
  { suit: 'spade', x: 245, y: 68, color: NEON.cyan },
  { suit: 'heart', x: 301, y: 68, color: 0xfb7185 },
  { suit: 'diamond', x: 245, y: 99, color: NEON.pink },
  { suit: 'club', x: 301, y: 99, color: NEON.lime },
];

/** Cadeira lounge: mesma silhueta da cadeira clássica, em estofado violeta com friso de neon no encosto. */
export function neonChair(p: Painter, cx: number, cy: number, side: Side, s = 1): void {
  const R = (u: number, v: number, w: number, h: number, r: number, color: number, alpha?: number) => {
    const m = mapRect(side, cx, cy, u * s, v * s, w * s, h * s);
    p.rrect(m.x, m.y, m.w, m.h, r * s, color, alpha);
  };
  R(-26, -22, 60, 56, 10, 0x000000, 0.35); // sombra
  R(-34, -32, 68, 64, 14, NEON.violet, 0.1); // brilho
  R(-31, -29, 62, 58, 11, NEON.purple, 0.85); // contorno
  R(-30, -12, 10, 40, 5, 0x2a2070); // braços
  R(20, -12, 10, 40, 5, 0x2a2070);
  R(-22, -10, 44, 36, 7, 0x3b2f9a); // assento
  R(-18, -6, 36, 6, 3, 0x6d5df0, 0.6);
  R(-26, -28, 52, 17, 8, 0x3b2f9a); // encosto
  R(-22, -22, 44, 3, 1.5, NEON.cyan); // friso de neon
  R(-22, -22, 44, 3, 1.5, 0xffffff, 0.35);
}

export function neonStool(p: Painter, cx: number, cy: number, r = 15): void {
  p.circle(cx + 3, cy + 4, r + 1, 0x000000, 0.35);
  halo(p, cx, cy, r + 8, NEON.violet, 0.5);
  p.circle(cx, cy, r + 1.5, NEON.violet);
  p.circle(cx, cy, r, 0x1b1550);
  p.circle(cx, cy, r - 4, 0x2c2380);
  p.circle(cx, cy, 3, NEON.cyan);
}

/** Planta de salão: folhas verde-água com contorno brilhante, em vaso escuro com aro de neon. */
export function neonPlant(p: Painter, cx: number, cy: number, s = 1): void {
  p.circle(cx + 4 * s, cy + 5 * s, 24 * s, 0x000000, 0.3);
  halo(p, cx, cy, 34 * s, NEON.violet, 0.45);
  p.circle(cx, cy, 22.5 * s, NEON.violet);
  p.circle(cx, cy, 20 * s, 0x15103a);
  p.circle(cx, cy, 17 * s, 0x211a55);
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = (i * 2 * Math.PI) / n + 0.3;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const px = -sa;
    const py = ca;
    const len = (i % 2 ? 30 : 38) * s;
    const leaf: Array<[number, number]> = [
      [cx, cy],
      [cx + ca * len * 0.5 + px * 8 * s, cy + sa * len * 0.5 + py * 8 * s],
      [cx + ca * len, cy + sa * len],
      [cx + ca * len * 0.5 - px * 8 * s, cy + sa * len * 0.5 - py * 8 * s],
    ];
    p.poly(leaf, i % 2 ? 0x0f766e : 0x115e59);
    p.line(cx, cy, cx + ca * len * 0.9, cy + sa * len * 0.9, 1.5 * s, NEON.cyan, 0.9);
    p.line(cx, cy, cx + ca * len, cy + sa * len, 4 * s, NEON.cyan, 0.15);
  }
  p.circle(cx, cy, 4 * s, NEON.pink);
  p.circle(cx, cy, 2 * s, 0xffffff, 0.8);
}

/** Computador futurista: tela curva holográfica sobre uma base fina, teclado com luz e mouse-orbe. */
export function neonComputer(p: Painter, x: number, y: number, w = 100): void {
  const s = w / 100;
  const X = (v: number) => x + v * s;
  const Y = (v: number) => y + v * s;
  haloOval(p, X(48), Y(40), 120 * s, 56 * s, NEON.cyan, 0.3); // luz da tela no tampo
  p.rrect(X(8), Y(6), 90 * s, 62 * s, 8 * s, 0x000000, 0.3); // sombra
  // base e haste
  p.rrect(X(30), Y(0), 40 * s, 8 * s, 4 * s, 0x2a3270);
  p.rrect(X(44), Y(6), 12 * s, 12 * s, 3 * s, 0x1a2050);
  // tela ultrafina
  neonBox(p, X(6), Y(14), 88 * s, 30 * s, 5 * s, NEON.cyan, 0x061226, 1.6 * s);
  // conteúdo da tela: barras e uma onda
  for (let i = 0; i < 6; i++) p.rect(X(12 + i * 5), Y(38 - (i % 3) * 5 - 4), 3 * s, (i % 3) * 5 + 4, NEON.blue, 0.85);
  p.rect(X(46), Y(20), 36 * s, 2 * s, NEON.pink, 0.9);
  p.rect(X(46), Y(25), 26 * s, 2 * s, NEON.violet, 0.9);
  p.rect(X(46), Y(30), 32 * s, 2 * s, NEON.cyan, 0.8);
  p.rect(X(8), Y(16), 84 * s, 4 * s, 0xffffff, 0.08); // reflexo
  // teclado de vidro com teclas luminosas
  neonBox(p, X(12), Y(48), 64 * s, 16 * s, 3 * s, NEON.violet, 0x0e0a2c, 1.2 * s);
  const keyColors = [NEON.cyan, NEON.pink, NEON.violet];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 11; c++) p.rect(X(15 + c * 5.2), Y(51 + r * 3.8), 3.6 * s, 2.4 * s, keyColors[(r + c) % 3]!, 0.9);
  }
  // mouse-orbe e fio de luz
  neonLine(p, X(86), Y(48), X(86), Y(44), NEON.blue, 0.9 * s, 0.7);
  halo(p, X(86), Y(56), 14 * s, NEON.pink, 0.5);
  p.circle(X(86), Y(56), 6 * s, NEON.pink);
  p.circle(X(86), Y(56), 3.6 * s, 0x2b0a3a);
  p.circle(X(84.8), Y(54.6), 1.4 * s, 0xffffff, 0.9);
}

/** Caneca/copo neon: aro de vidro, líquido luminoso colorido. */
export function neonMug(p: Painter, cx: number, cy: number, s: number, color: number): void {
  const r = 11 * s;
  p.circle(cx + 3 * s, cy + 4 * s, r + s, 0x000000, 0.35);
  halo(p, cx, cy, r + 10 * s, color, 0.5);
  p.rrect(cx + r - 2 * s, cy - 5 * s, 9 * s, 10 * s, 4 * s, color, 0.9); // alça
  p.rrect(cx + r + s, cy - 2.5 * s, 4 * s, 5 * s, 2 * s, 0x0a0e24);
  p.circle(cx, cy, r + 1.5 * s, color);
  p.circle(cx, cy, r, 0x0a0e24);
  p.circle(cx, cy, r - 2.5 * s, color, 0.85);
  p.circle(cx, cy, r - 5 * s, 0xffffff, 0.75);
  p.circle(cx - 2 * s, cy - 2 * s, 1.6 * s, 0xffffff, 0.9);
}

export function neonBottle(p: Painter, cx: number, cy: number, s: number, color: number): void {
  const r = 13 * s;
  p.circle(cx + 4 * s, cy + 5 * s, r + s, 0x000000, 0.35);
  halo(p, cx, cy, r + 12 * s, color, 0.5);
  p.circle(cx, cy, r + 1.5 * s, color);
  p.circle(cx, cy, r, 0x0c1033);
  p.circle(cx, cy, r - 3 * s, color, 0.45);
  p.circle(cx, cy, 6.5 * s, color);
  p.circle(cx, cy, 5.2 * s, 0x0a0e24);
  p.circle(cx, cy, 3 * s, 0xffffff, 0.85);
  p.circle(cx - 7 * s, cy - 7 * s, 1.8 * s, 0xffffff, 0.6);
}

function doorArc(p: Painter, hx: number, hy: number, r: number, a0: number, a1: number): void {
  const n = 10;
  for (let i = 0; i < n; i += 2) {
    const ta = a0 + ((a1 - a0) * i) / n;
    const tb = a0 + ((a1 - a0) * (i + 1)) / n;
    p.line(hx + r * Math.cos(ta), hy + r * Math.sin(ta), hx + r * Math.cos(tb), hy + r * Math.sin(tb), 2, NEON.violet, 0.6);
  }
}

const WALL = 20;
const SIDE = 16;

/** Piso de ladrilho neon para qualquer cenário (azul-marinho quase preto, rejunte violeta). */
export function drawNeonFloor(p: Painter, w: number, h: number, seed = 5): void {
  const rnd = lcg(seed);
  for (let ty = 0; ty < h; ty += 40) {
    for (let tx = 0; tx < w; tx += 40) {
      p.rect(tx, ty, Math.min(40, w - tx), Math.min(40, h - ty), (tx / 40 + ty / 40) % 2 === 0 ? NEON.floorA : NEON.floorB);
      if (rnd() < 0.5) p.rect(tx + Math.floor(rnd() * 9) * 4, ty + Math.floor(rnd() * 9) * 4, 2, 2, NEON.blue, 0.25);
    }
  }
  for (let x = 0; x <= w; x += 40) p.rect(x, 0, 1, h, NEON.violet, 0.12);
  for (let y = 0; y <= h; y += 40) p.rect(0, y, w, 1, NEON.violet, 0.12);
}

/** Desenho estático do salão neon (mesmas medidas do clássico). */
export function drawSalonNeon(p: Painter): void {
  // ---- piso: ladrilho azul-marinho quase preto, com rejunte violeta
  const rnd = lcg(5);
  for (let ty = 0; ty < SALON_H; ty += 40) {
    for (let tx = 0; tx < SALON_W; tx += 40) {
      p.rect(tx, ty, 40, 40, (tx / 40 + ty / 40) % 2 === 0 ? NEON.floorA : NEON.floorB);
      if (rnd() < 0.5) p.rect(tx + Math.floor(rnd() * 9) * 4, ty + Math.floor(rnd() * 9) * 4, 2, 2, NEON.blue, 0.25);
    }
  }
  for (let x = 0; x <= SALON_W; x += 40) p.rect(x, 0, 1, SALON_H, NEON.violet, 0.12);
  for (let y = 0; y <= SALON_H; y += 40) p.rect(0, y, SALON_W, 1, NEON.violet, 0.12);

  // ---- poças de luz no chão (embaixo de cada mesa, do balcão e da entrada)
  for (const t of SALON_TABLES) haloOval(p, t.table.x + t.table.w / 2, t.table.y + t.table.h / 2 + 4, 240, 200, NEON.purple, 0.5);
  haloOval(p, 494, 100, 360, 120, NEON.blue, 0.35);
  haloOval(p, 400, 600, 190, 70, NEON.cyan, 0.35);

  // ---- paredes escuras com friso de neon no lado de dentro
  const wall = (x: number, y: number, w: number, h: number) => {
    p.rect(x, y, w, h, NEON.void);
    p.rect(x + 3, y + 3, w - 6, h - 6, NEON.wallIn);
    p.rect(x + 3, y + 3, w - 6, 2, 0xffffff, 0.08);
  };
  wall(0, 0, SALON_W, WALL);
  wall(0, 0, SIDE, SALON_H);
  wall(SALON_W - SIDE, 0, SIDE, SALON_H);
  wall(0, SALON_H - 14, 346, 14);
  wall(454, SALON_H - 14, SALON_W - 454, 14);
  p.rect(SIDE, WALL, SALON_W - 2 * SIDE, 6, 0x000000, 0.3);
  p.rect(SIDE, WALL, 6, SALON_H - WALL - 14, 0x000000, 0.3);
  neonLine(p, SIDE, WALL - 1, SALON_W - SIDE, WALL - 1, NEON.violet, 2);
  neonLine(p, SIDE - 1, WALL, SIDE - 1, SALON_H - 14, NEON.violet, 2);
  neonLine(p, SALON_W - SIDE + 1, WALL, SALON_W - SIDE + 1, SALON_H - 14, NEON.violet, 2);
  neonLine(p, SIDE, SALON_H - 14, 346, SALON_H - 14, NEON.blue, 2);
  neonLine(p, 454, SALON_H - 14, SALON_W - SIDE, SALON_H - 14, NEON.blue, 2);
  // batentes da entrada
  neonLine(p, 346, SALON_H - 14, 346, SALON_H, NEON.cyan, 2.5);
  neonLine(p, 454, SALON_H - 14, 454, SALON_H, NEON.cyan, 2.5);
  // letreiro e joystick na parede de cima
  p.text('BAR DA LI', 272, 10, { size: 11, color: '#fbcfe8', bold: true, stroke: '#a21caf' });
  const gx = 700;
  neonBox(p, gx - 18, 4, 36, 13, 6, NEON.violet, 0x0b0830, 1.3);
  p.rect(gx - 12, 9, 8, 2, NEON.cyan);
  p.rect(gx - 9, 6.5, 2, 7, NEON.cyan);
  p.circle(gx + 7, 8, 1.8, NEON.pink);
  p.circle(gx + 11, 11, 1.8, NEON.lime);

  // ---- banheiro: azulejo azul-petróleo com rejunte ciano
  for (let ty = 0; ty < 5; ty++) {
    for (let tx = 0; tx < 8; tx++) p.rect(SIDE + tx * 20, WALL + ty * 26, 20, 26, (tx + ty) % 2 ? 0x12305a : 0x0e2548);
  }
  for (let x = SIDE; x < 176; x += 20) p.rect(x, WALL, 1, 130, NEON.cyan, 0.3);
  for (let y = WALL; y < 150; y += 26) p.rect(SIDE, y, 160, 1, NEON.cyan, 0.3);
  wall(176, WALL, 12, 142);
  wall(SIDE, 148, 104, 14);
  wall(164, 148, 24, 14);
  neonLine(p, 176, WALL, 176, 148, NEON.cyan, 1.6);
  neonLine(p, SIDE, 148, 120, 148, NEON.cyan, 1.6);
  p.rect(SIDE, WALL, 160, 6, 0x000000, 0.3);
  haloOval(p, 98, 86, 200, 130, NEON.cyan, 0.25);

  p.rrect(48, 92, 48, 26, 6, 0x000000, 0.3);
  p.rrect(46, 90, 48, 26, 6, 0x4c1d95);
  p.rrect(50, 94, 40, 18, 4, 0x7c3aed);
  p.rrect(54, 98, 32, 10, 3, 0x4c1d95, 0.8);

  // vaso sanitário (mesma forma, louça branco-azulada e água luminosa)
  p.rrect(54, 30, 44, 20, 5, 0x000000, 0.3);
  p.rrect(50, 24, 44, 20, 5, 0x0a0e24);
  p.rrect(52, 26, 40, 16, 4, 0xe9eeff);
  p.rect(54, 28, 36, 3, 0xffffff);
  p.circle(72, 34, 3.5, NEON.cyan, 0.9);
  p.circle(72, 34, 2, 0xffffff, 0.9);
  p.ellipse(76, 68, 42, 46, 0x000000, 0.3);
  p.ellipse(72, 63, 42, 46, 0x0a0e24);
  p.ellipse(72, 63, 38, 42, 0xe9eeff);
  p.ellipse(72, 65, 28, 32, 0xb7c3ee);
  halo(p, 72, 66, 26, NEON.cyan, 0.5);
  p.ellipse(72, 66, 20, 24, NEON.cyan, 0.9);
  p.ellipse(70, 62, 8, 10, 0xffffff, 0.6);
  p.circle(116, 44, 10, 0x0a0e24);
  p.circle(116, 44, 8, 0xf5f3ff);
  p.circle(116, 44, 3, NEON.violet);
  p.rect(116, 44, 10, 3, 0xdcd6ff);

  // pia com gabinete escuro e cuba iluminada
  p.rrect(135, 36, 38, 44, 5, 0x000000, 0.3);
  p.rrect(131, 30, 38, 44, 5, NEON.violet);
  p.rrect(133, 32, 34, 40, 4, 0x1d1550);
  p.rrect(136, 36, 28, 28, 7, 0xe9eeff);
  p.rrect(139, 39, 22, 22, 6, 0x7dd3fc);
  p.circle(150, 52, 2.5, 0x0e7490);
  p.rect(147, 34, 6, 5, 0xc4b5fd);
  p.circle(150, 36, 3, 0xf5f3ff);

  // lixeirinha
  p.circle(34, 130, 9, 0x000000, 0.3);
  p.circle(32, 128, 9, NEON.violet);
  p.circle(32, 128, 7, 0x1d2552);
  p.circle(32, 128, 4, 0x0a0e24);

  // porta aberta: folha escura com friso de neon e arco de giro
  p.line(164, 155, 164, 194, 9, 0x0a0e24);
  p.line(164, 155, 164, 194, 6, 0x2a2070);
  neonLine(p, 162, 158, 162, 191, NEON.violet, 1.4);
  p.circle(164, 190, 2.5, NEON.cyan);
  p.circle(164, 155, 3, NEON.cyan);
  doorArc(p, 164, 155, 40, Math.PI / 2, Math.PI);

  // ---- placa de neon com os 4 naipes (mesmo lugar do cavalete do cardápio)
  p.rrect(223, 51, 110, 72, 5, 0x000000, 0.3);
  haloOval(p, 273, 82, 180, 120, NEON.cyan, 0.35);
  neonBox(p, 218, 46, 110, 72, 5, NEON.cyan, 0x07142e, 2.2);
  for (const s of NEON_SUITS) neonSuit(p, s.suit, s.x, s.y, 10, s.color);

  // ---- balcão: prateleira com garrafas luminosas, geladeira de vidro e tampo de madeira escura
  p.rect(352, WALL, 210, 30, NEON.void);
  p.rect(356, WALL + 3, 202, 24, 0x0d0a26);
  const rnd2 = lcg(31);
  const glowColors = [NEON.pink, NEON.cyan, NEON.violet, NEON.lime, NEON.blue, 0xfbbf24];
  for (let x = 364; x < 552; x += 16) {
    const c = glowColors[Math.floor(rnd2() * glowColors.length)]!;
    halo(p, x + 5, WALL + 14, 15, c, 0.5);
    p.circle(x + 6, WALL + 15, 7, 0x000000, 0.3);
    p.circle(x + 5, WALL + 14, 6, c);
    p.circle(x + 5, WALL + 14, 2.5, 0xffffff, 0.85);
  }
  neonLine(p, 356, WALL + 28, 558, WALL + 28, NEON.violet, 1.2, 0.8);
  // geladeira holográfica
  p.rect(574, WALL, 76, 48, 0x14193f);
  neonBox(p, 578, WALL + 4, 68, 40, 3, NEON.cyan, 0x0a2a4a, 1.5);
  p.rect(610, WALL + 5, 2, 38, NEON.cyan, 0.8);
  p.rrect(594, WALL + 22, 12, 4, 2, 0xe0f2fe);
  p.rrect(618, WALL + 22, 12, 4, 2, 0xe0f2fe);
  p.rect(582, WALL + 8, 26, 6, 0xffffff, 0.22);
  for (let i = 0; i < 4; i++) p.rect(584 + i * 16, WALL + 36, 10, 3, [NEON.pink, NEON.cyan, NEON.lime, NEON.violet][i]!, 0.9);
  // tampo do balcão
  p.rect(338, 72, 312, 40, NEON.void);
  p.rect(342, 76, 304, 32, NEON.wood);
  p.rect(342, 76, 304, 5, NEON.woodLight);
  for (let x = 372; x < 640; x += 60) p.rect(x, 82, 1, 22, 0x000000, 0.35);
  neonLine(p, 340, 112, 648, 112, NEON.pink, 2);
  neonLine(p, 340, 74, 648, 74, NEON.violet, 1.2, 0.8);
  // coisinhas em cima do balcão
  p.rrect(362, 88, 22, 14, 3, 0x1d2552);
  p.rect(366, 91, 14, 8, NEON.cyan, 0.75);
  p.circle(408, 94, 8, 0x0a0e24);
  p.circle(408, 94, 5, 0x1d2552);
  neonLine(p, 406, 92, 404, 88, NEON.pink, 1.4);
  neonLine(p, 410, 92, 413, 88, NEON.cyan, 1.4);
  neonComputer(p, 432, 78, 66);
  neonMug(p, 520, 94, 0.9, NEON.pink);
  neonMug(p, 560, 94, 0.9, NEON.cyan);
  neonBottle(p, 610, 94, 0.7, NEON.violet);
  for (const cx of [388, 470, 552]) neonStool(p, cx, 134, 15);

  // ---- lixeira, plantas, caixote
  p.circle(754, 174, 21, 0x000000, 0.3);
  p.circle(752, 170, 20, NEON.violet);
  p.circle(752, 170, 18, 0x0a0e24);
  p.circle(752, 170, 15, 0x1d2552);
  p.circle(752, 170, 9, 0x05071a);
  neonPlant(p, 46, 215, 0.75);
  neonPlant(p, 760, 600, 0.7);
  p.rect(30, 552, 76, 56, NEON.void);
  p.rect(34, 556, 68, 48, 0x1a1248);
  neonLine(p, 32, 554, 104, 554, NEON.violet, 1.2);
  neonLine(p, 32, 606, 104, 606, NEON.violet, 1.2);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) {
      const c = [NEON.pink, NEON.cyan, NEON.lime, NEON.violet][(i + j) % 4]!;
      halo(p, 48 + i * 17, 568 + j * 16, 12, c, 0.4);
      p.circle(48 + i * 17, 568 + j * 16, 6, c);
      p.circle(48 + i * 17, 568 + j * 16, 3, 0xffffff, 0.8);
    }
  }

  // ---- mesas lounge (cadeiras nos mesmos 6 lugares)
  for (const t of SALON_TABLES) {
    const cx = t.table.x + t.table.w / 2;
    const cy = t.table.y + t.table.h / 2;
    for (const s of tableSeats(t)) neonChair(p, s.x, s.y, s.side, 0.62);
    const { x, y, w, h } = t.table;
    p.rrect(x + 6, y + 10, w, h, 12, 0x000000, 0.4);
    neonBox(p, x - 3, y - 3, w + 6, h + 6, 14, NEON.violet, NEON.wood, 2);
    p.rrect(x + 4, y + 4, w - 8, h - 8, 9, NEON.woodLight, 0.55);
    for (let gx = x + 14; gx < x + w - 10; gx += 18) p.rect(gx, y + 7, 1, h - 14, 0x000000, 0.25); // veios da madeira
    // símbolo luminoso no centro (anel + bolha)
    halo(p, cx, cy - 4, 26, NEON.pink, 0.5);
    p.circle(cx, cy - 4, 15, NEON.pink);
    p.circle(cx, cy - 4, 12.5, NEON.wood);
    p.circle(cx, cy - 4, 6, NEON.cyan);
    p.circle(cx, cy - 6, 3, 0xffffff, 0.85);
    // LEDs nos cantos
    for (const [lx, ly] of [[x + 6, y + 6], [x + w - 6, y + 6], [x + 6, y + h - 6], [x + w - 6, y + h - 6]] as const) {
      halo(p, lx, ly, 9, NEON.cyan, 0.5);
      p.circle(lx, ly, 2, NEON.cyan);
    }
    neonBottle(p, cx - 34, cy - 20, 0.5, NEON.lime);
    neonMug(p, cx + 36, cy - 20, 0.55, NEON.blue);
  }

  // ---- tapete luminoso da entrada
  p.rect(354, 590, 92, 36, 0x000000, 0.35);
  neonBox(p, 354, 590, 92, 36, 4, NEON.blue, 0x0c1240, 2);
  p.rect(364, 598, 72, 20, 0x161d5a);
  p.text('BEM-VINDO', 400, 608, { size: 11, color: '#cffafe', bold: true, stroke: '#0891b2' });
}

/**
 * Luzes que pulsam por cima do desenho (redesenhadas a cada quadro, `t` em ms).
 * Só halos translúcidos: não mudam nenhuma posição nem esconde ninguém.
 */
export function drawNeonLights(p: Painter, t: number): void {
  const pulse = (period: number, phase = 0, lo = 0.35, hi = 1) => lo + (hi - lo) * (0.5 + 0.5 * Math.sin((t / period) * Math.PI * 2 + phase));
  // placa do cardápio e geladeira
  NEON_SUITS.forEach((s, i) => halo(p, s.x, s.y, 26, s.color, 0.3 * pulse(2400, i * 1.6)));
  halo(p, 612, 44, 50, NEON.cyan, 0.18 * pulse(3100, 1.3));
  // tela do computador
  halo(p, 466, 94, 46, NEON.cyan, 0.2 * pulse(1800, 0.7));
  // anel de cada mesa, em fases diferentes
  SALON_TABLES.forEach((tb, i) => {
    const cx = tb.table.x + tb.table.w / 2;
    const cy = tb.table.y + tb.table.h / 2;
    halo(p, cx, cy - 4, 34, NEON.pink, 0.28 * pulse(2200 + i * 170, i * 1.1));
    haloOval(p, cx, cy + 6, 150, 110, NEON.violet, 0.16 * pulse(3400, i * 0.9));
  });
  // letreiro da parede: pisca (falha) de vez em quando
  const flick = Math.sin(t / 97) * Math.sin(t / 211) > 0.93 ? 0.25 : 1;
  halo(p, 272, 10, 40, NEON.pink, 0.2 * flick);
  halo(p, 700, 10, 30, NEON.violet, 0.2 * pulse(2000, 2));
  // entrada
  halo(p, 400, 604, 60, NEON.blue, 0.18 * pulse(2800, 0.4));
}
