import type { Painter } from './painter.ts';
import { lcg, mapRect } from './props.ts';
import type { Side } from './props.ts';
import { SALON_H, SALON_TABLES, SALON_W, tableSeats } from './salon.ts';
import { halo, haloOval } from './salonNeon.ts';

/**
 * Salão do bar — versão CABARÉ (veludo vinho, dourado, velas e holofote).
 * Tudo fica exatamente onde está nos outros visuais (mesas, cadeiras, balcão, computador, plantas…):
 * só mudam as cores, os materiais e a iluminação. O banheiro vira camarim, o cavalete do cardápio vira
 * um palco, a lixeira vira uma jukebox e o caixote vira um gramofone, sempre nas mesmas áreas de
 * colisão (shared/hallmap.ts).
 */
export const CAB = {
  void: 0x12050b,
  plankA: 0x2a1410,
  plankB: 0x231009,
  rugA: 0x42101f,
  rugB: 0x350a19,
  wallIn: 0x3a0f1e,
  wine: 0x7a1530,
  wineDark: 0x4a0c1e,
  velvet: 0x8f1c3d,
  velvetLight: 0xb42a53,
  gold: 0xe2b550,
  goldDark: 0x98701f,
  goldLight: 0xf8e19a,
  wood: 0x2e1711,
  woodLight: 0x4d281a,
  ivory: 0xf4e8cc,
  candle: 0xffc060,
  rose: 0xff6f95,
  green: 0x2f7a4a,
  brass: 0xc79a3a,
} as const;

// ---------------------------------------------------------------- peças

/** Fio dourado (linha fina com um brilho quente por fora). */
export function goldLine(p: Painter, x1: number, y1: number, x2: number, y2: number, w = 1.5, a = 1): void {
  p.line(x1, y1, x2, y2, w * 3, CAB.candle, 0.12 * a);
  p.line(x1, y1, x2, y2, w, CAB.gold, a);
  p.line(x1, y1, x2, y2, Math.max(0.6, w * 0.35), CAB.goldLight, 0.8 * a);
}

/** Caixa com moldura dourada e corpo escuro. */
export function goldBox(p: Painter, x: number, y: number, w: number, h: number, r: number, body: number, t = 2): void {
  p.rrect(x - 3, y - 3, w + 6, h + 6, r + 3, CAB.candle, 0.14);
  p.rrect(x, y, w, h, r, CAB.gold);
  p.rrect(x + t, y + t, w - 2 * t, h - 2 * t, Math.max(0, r - t), body);
}

/** Cadeira de veludo: mesma silhueta das outras, estofado vinho com botões dourados no encosto. */
export function cabChair(p: Painter, cx: number, cy: number, side: Side, s = 1): void {
  const R = (u: number, v: number, w: number, h: number, r: number, color: number, alpha?: number) => {
    const m = mapRect(side, cx, cy, u * s, v * s, w * s, h * s);
    p.rrect(m.x, m.y, m.w, m.h, r * s, color, alpha);
  };
  const D = (u: number, v: number, r: number, color: number) => {
    const m = mapRect(side, cx, cy, (u - r) * s, (v - r) * s, 2 * r * s, 2 * r * s);
    p.circle(m.x + m.w / 2, m.y + m.h / 2, r * s, color);
  };
  R(-26, -22, 60, 56, 10, 0x000000, 0.4); // sombra
  R(-31, -29, 62, 58, 11, CAB.goldDark); // contorno dourado fosco
  R(-30, -12, 10, 40, 5, CAB.wine); // braços
  R(20, -12, 10, 40, 5, CAB.wine);
  R(-22, -10, 44, 36, 7, CAB.velvet); // assento
  R(-18, -6, 36, 8, 4, CAB.velvetLight, 0.6);
  R(-26, -28, 52, 17, 8, CAB.wine); // encosto
  R(-22, -26, 44, 4, 2, CAB.velvetLight, 0.7);
  for (let i = 0; i < 5; i++) D(-16 + i * 8, -19, 1.7, CAB.gold); // botões dourados
}

export function cabStool(p: Painter, cx: number, cy: number, r = 15): void {
  p.circle(cx + 3, cy + 4, r + 1, 0x000000, 0.4);
  p.circle(cx, cy, r + 1.5, CAB.gold);
  p.circle(cx, cy, r, CAB.wineDark);
  p.circle(cx, cy, r - 2.5, CAB.velvet);
  p.circle(cx, cy, r - 6, CAB.velvetLight, 0.6);
  p.circle(cx, cy, 2.6, CAB.goldLight);
}

/** Vela num castiçal de vidro (vista de cima): copo vermelho, cera e chama. */
export function cabCandle(p: Painter, cx: number, cy: number, s = 1): void {
  p.circle(cx + 2 * s, cy + 3 * s, 8 * s, 0x000000, 0.35);
  halo(p, cx, cy, 20 * s, CAB.candle, 0.55);
  p.circle(cx, cy, 7.5 * s, 0xa01a2e);
  p.circle(cx, cy, 6.2 * s, 0xd13a4a);
  p.circle(cx, cy, 3.6 * s, CAB.ivory);
  p.circle(cx, cy, 2 * s, 0xffd97a);
  p.circle(cx, cy, 1 * s, 0xffffff, 0.9);
  p.circle(cx - 3.2 * s, cy - 3 * s, 1.1 * s, 0xffffff, 0.55);
}

/** Taça de champanhe vista de cima. */
export function cabCoupe(p: Painter, cx: number, cy: number, s = 1): void {
  const r = 10 * s;
  p.circle(cx + 3 * s, cy + 4 * s, r + s, 0x000000, 0.35);
  halo(p, cx, cy, r + 9 * s, CAB.candle, 0.35);
  p.circle(cx, cy, r + 1.5 * s, CAB.gold);
  p.circle(cx, cy, r, 0xfff4d4);
  p.circle(cx, cy, r - 2.4 * s, 0xf2cf72);
  p.circle(cx - 2 * s, cy - 2 * s, 1.4 * s, 0xffffff, 0.9);
  p.circle(cx + 2.4 * s, cy + 1.2 * s, 1 * s, 0xffffff, 0.8);
  p.circle(cx - 0.5 * s, cy + 3 * s, 0.9 * s, 0xffffff, 0.7);
}

/** Garrafa de champanhe vista de cima: lacre dourado sobre vidro verde-escuro. */
export function cabBottle(p: Painter, cx: number, cy: number, s = 1): void {
  const r = 12 * s;
  p.circle(cx + 4 * s, cy + 5 * s, r + s, 0x000000, 0.35);
  p.circle(cx, cy, r + 1.4 * s, 0x0e2a1a);
  p.circle(cx, cy, r, 0x1c4a2e);
  p.circle(cx, cy, r - 3 * s, CAB.gold);
  p.circle(cx, cy, 5.6 * s, CAB.goldDark);
  p.circle(cx, cy, 4 * s, CAB.goldLight);
  p.circle(cx - 6 * s, cy - 6 * s, 1.6 * s, 0xffffff, 0.5);
}

/** Planta de salão em vaso de latão. */
export function cabPlant(p: Painter, cx: number, cy: number, s = 1): void {
  p.circle(cx + 4 * s, cy + 5 * s, 24 * s, 0x000000, 0.35);
  p.circle(cx, cy, 22.5 * s, CAB.goldDark);
  p.circle(cx, cy, 20 * s, CAB.brass);
  p.circle(cx, cy, 17 * s, 0x2a160c);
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
    p.poly(leaf, i % 2 ? 0x2c6b3f : 0x1f5232);
    p.line(cx, cy, cx + ca * len * 0.9, cy + sa * len * 0.9, 1.2 * s, 0x6fbf84, 0.8);
  }
  p.circle(cx, cy, 3 * s, CAB.rose);
}

/** Monitor antigo de latão e madeira, com tela âmbar e teclado (continua sendo o "computador" clicável). */
export function cabComputer(p: Painter, x: number, y: number, w = 100): void {
  const s = w / 100;
  const X = (v: number) => x + v * s;
  const Y = (v: number) => y + v * s;
  haloOval(p, X(48), Y(40), 110 * s, 52 * s, CAB.candle, 0.28);
  p.rrect(X(8), Y(6), 90 * s, 62 * s, 8 * s, 0x000000, 0.35);
  p.rrect(X(32), Y(0), 36 * s, 8 * s, 4 * s, CAB.goldDark);
  p.rrect(X(44), Y(6), 12 * s, 12 * s, 3 * s, CAB.wood);
  goldBox(p, X(6), Y(12), 88 * s, 34 * s, 6 * s, 0x1a0c08, 2 * s);
  p.rrect(X(11), Y(17), 78 * s, 24 * s, 4 * s, 0x3a1d0a);
  p.rrect(X(12), Y(18), 76 * s, 22 * s, 3 * s, 0xc9801f, 0.85);
  for (let i = 0; i < 5; i++) p.rect(X(16 + i * 6), Y(36 - (i % 3) * 4 - 3), 3.4 * s, (i % 3) * 4 + 3, 0xffe3a0, 0.9);
  p.rect(X(50), Y(22), 32 * s, 2 * s, 0xffe3a0, 0.9);
  p.rect(X(50), Y(27), 24 * s, 2 * s, 0xffe3a0, 0.8);
  p.rect(X(50), Y(32), 28 * s, 2 * s, 0xffe3a0, 0.7);
  p.rect(X(12), Y(19), 76 * s, 4 * s, 0xffffff, 0.1);
  goldBox(p, X(12), Y(50), 64 * s, 14 * s, 3 * s, 0x2a130c, 1.2 * s);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 11; c++) p.rect(X(15 + c * 5.2), Y(52.5 + r * 3.6), 3.6 * s, 2.3 * s, (r + c) % 2 ? CAB.goldDark : CAB.brass, 0.95);
  p.circle(X(86), Y(57), 5 * s, CAB.goldDark);
  p.circle(X(86), Y(57), 3.4 * s, CAB.gold);
}

// ---------------------------------------------------------------- cenário

/** Piso do cabaré: tábuas escuras. `rug` coloca um tapete vinho com barra dourada onde couber. */
export function drawCabarePlanks(p: Painter, w: number, h: number, seed = 5): void {
  const rnd = lcg(seed);
  for (let ty = 0; ty < h; ty += 20) {
    p.rect(0, ty, w, Math.min(20, h - ty), (ty / 20) % 2 === 0 ? CAB.plankA : CAB.plankB);
    // juntas das tábuas (alternadas)
    const off = ((ty / 20) % 2) * 60;
    for (let x = off; x < w; x += 120) p.rect(x, ty, 1, Math.min(20, h - ty), 0x000000, 0.28);
    if (rnd() < 0.5) p.rect(Math.floor(rnd() * w), ty + 8, 18 + Math.floor(rnd() * 26), 1, 0x000000, 0.12);
  }
  p.rect(0, 0, w, h, CAB.wine, 0.05);
}

/** Tapete ornamentado: fundo vinho, duas barras douradas e losangos. */
export function drawRug(p: Painter, x: number, y: number, w: number, h: number): void {
  p.rect(x - 4, y - 4, w + 8, h + 8, 0x000000, 0.3);
  p.rect(x, y, w, h, CAB.rugB);
  p.rect(x + 6, y + 6, w - 12, h - 12, CAB.rugA);
  for (let gx = x + 20; gx < x + w - 14; gx += 28) {
    for (let gy = y + 20; gy < y + h - 14; gy += 28) {
      p.poly([[gx, gy - 6], [gx + 6, gy], [gx, gy + 6], [gx - 6, gy]], CAB.gold, 0.1);
    }
  }
  goldLine(p, x + 3, y + 3, x + w - 3, y + 3, 1.3, 0.85);
  goldLine(p, x + 3, y + h - 3, x + w - 3, y + h - 3, 1.3, 0.85);
  goldLine(p, x + 3, y + 3, x + 3, y + h - 3, 1.3, 0.85);
  goldLine(p, x + w - 3, y + 3, x + w - 3, y + h - 3, 1.3, 0.85);
  p.rect(x + 10, y + 10, w - 20, 1, CAB.gold, 0.4);
  p.rect(x + 10, y + h - 11, w - 20, 1, CAB.gold, 0.4);
  p.rect(x + 10, y + 10, 1, h - 20, CAB.gold, 0.4);
  p.rect(x + w - 11, y + 10, 1, h - 20, CAB.gold, 0.4);
}

/** Cortina de veludo na horizontal (dobras verticais) com franja dourada. */
function drapeH(p: Painter, x: number, y: number, w: number, h: number): void {
  p.rect(x, y, w, h, CAB.wineDark);
  for (let i = 0; i * 9 < w; i++) {
    const fx = x + i * 9;
    p.rect(fx, y, 5, h, i % 2 ? CAB.wine : CAB.velvet, 0.9);
    p.rect(fx + 1, y, 1.5, h, CAB.velvetLight, 0.45);
  }
  p.rect(x, y + h - 2, w, 2, CAB.gold, 0.9);
}

const WALL = 20;
const SIDE = 16;

/** Desenho estático do salão cabaré (mesmas medidas dos outros visuais). */
export function drawSalonCabare(p: Painter): void {
  // ---- piso de tábuas e tapete sob as mesas
  drawCabarePlanks(p, SALON_W, SALON_H, 5);
  drawRug(p, 78, 188, 644, 418);
  // poças de luz de vela embaixo de cada mesa
  for (const t of SALON_TABLES) haloOval(p, t.table.x + t.table.w / 2, t.table.y + t.table.h / 2 + 4, 230, 190, CAB.candle, 0.3);
  haloOval(p, 494, 100, 360, 120, CAB.candle, 0.28);
  haloOval(p, 400, 600, 190, 70, CAB.candle, 0.3);

  // ---- paredes: papel de parede vinho com friso dourado por dentro
  const wall = (x: number, y: number, w: number, h: number) => {
    p.rect(x, y, w, h, CAB.void);
    p.rect(x + 3, y + 3, w - 6, h - 6, CAB.wallIn);
    p.rect(x + 3, y + 3, w - 6, 2, 0xffffff, 0.07);
  };
  wall(0, 0, SALON_W, WALL);
  wall(0, 0, SIDE, SALON_H);
  wall(SALON_W - SIDE, 0, SIDE, SALON_H);
  wall(0, SALON_H - 14, 346, 14);
  wall(454, SALON_H - 14, SALON_W - 454, 14);
  p.rect(SIDE, WALL, SALON_W - 2 * SIDE, 6, 0x000000, 0.35);
  p.rect(SIDE, WALL, 6, SALON_H - WALL - 14, 0x000000, 0.35);
  goldLine(p, SIDE, WALL - 1, SALON_W - SIDE, WALL - 1, 1.6);
  goldLine(p, SIDE - 1, WALL, SIDE - 1, SALON_H - 14, 1.6);
  goldLine(p, SALON_W - SIDE + 1, WALL, SALON_W - SIDE + 1, SALON_H - 14, 1.6);
  goldLine(p, SIDE, SALON_H - 14, 346, SALON_H - 14, 1.6);
  goldLine(p, 454, SALON_H - 14, SALON_W - SIDE, SALON_H - 14, 1.6);
  goldLine(p, 346, SALON_H - 14, 346, SALON_H, 2);
  goldLine(p, 454, SALON_H - 14, 454, SALON_H, 2);
  // cortinas de veludo no alto das paredes laterais e da entrada
  drapeH(p, 656, 3, 120, 14);
  // letreiros na parede de cima
  p.text('BAR DA LI', 272, 10, { size: 11, color: '#f8e19a', bold: true, italic: true, stroke: '#4a0c1e' });
  p.text('CABARET', 716, 10, { size: 11, color: '#ff8fae', bold: true, italic: true, stroke: '#4a0c1e' });

  // ---- camarim (no lugar do banheiro): piso xadrez, espelho de lâmpadas, vaso, pia e biombo
  for (let ty = 0; ty < 5; ty++) for (let tx = 0; tx < 8; tx++) p.rect(SIDE + tx * 20, WALL + ty * 26, 20, 26, (tx + ty) % 2 ? 0xeadcc0 : 0x2a1218);
  p.rect(SIDE, WALL, 160, 130, CAB.wine, 0.18);
  wall(176, WALL, 12, 142);
  wall(SIDE, 148, 104, 14);
  wall(164, 148, 24, 14);
  goldLine(p, 176, WALL, 176, 148, 1.4);
  goldLine(p, SIDE, 148, 120, 148, 1.4);
  p.rect(SIDE, WALL, 160, 6, 0x000000, 0.3);
  haloOval(p, 98, 86, 200, 130, CAB.candle, 0.22);
  // penteadeira com espelho de lâmpadas (parede de cima)
  goldBox(p, 104, 26, 62, 26, 4, 0x2a1722, 2);
  for (let i = 0; i < 7; i++) {
    halo(p, 110 + i * 8.4, 30, 7, CAB.candle, 0.4);
    p.circle(110 + i * 8.4, 30, 2, CAB.goldLight);
  }
  p.rect(110, 36, 50, 12, 0xb9c6d4, 0.5);
  // tapete do camarim
  p.rrect(48, 92, 48, 26, 6, 0x000000, 0.3);
  p.rrect(46, 90, 48, 26, 6, CAB.goldDark);
  p.rrect(50, 94, 40, 18, 4, CAB.velvet);
  p.rrect(54, 98, 32, 10, 3, CAB.wineDark, 0.8);
  // vaso sanitário (louça marfim com borda dourada)
  p.rrect(54, 30, 44, 20, 5, 0x000000, 0.3);
  p.rrect(50, 24, 44, 20, 5, CAB.goldDark);
  p.rrect(52, 26, 40, 16, 4, CAB.ivory);
  p.rect(54, 28, 36, 3, 0xffffff);
  p.ellipse(76, 68, 42, 46, 0x000000, 0.3);
  p.ellipse(72, 63, 42, 46, CAB.goldDark);
  p.ellipse(72, 63, 38, 42, CAB.ivory);
  p.ellipse(72, 65, 28, 32, 0xd8c8a4);
  p.ellipse(72, 66, 20, 24, 0x9fd3e6, 0.9);
  p.ellipse(70, 62, 8, 10, 0xffffff, 0.6);
  p.circle(116, 44, 10, CAB.goldDark);
  p.circle(116, 44, 8, CAB.ivory);
  p.circle(116, 44, 3, CAB.rose);
  // pia com gabinete de madeira
  p.rrect(135, 36, 38, 44, 5, 0x000000, 0.3);
  p.rrect(131, 30, 38, 44, 5, CAB.gold);
  p.rrect(133, 32, 34, 40, 4, CAB.wood);
  p.rrect(136, 36, 28, 28, 7, CAB.ivory);
  p.rrect(139, 39, 22, 22, 6, 0x9fd3e6);
  p.circle(150, 52, 2.5, 0x4a7f94);
  p.rect(147, 34, 6, 5, CAB.goldLight);
  // lixeirinha
  p.circle(34, 130, 9, 0x000000, 0.3);
  p.circle(32, 128, 9, CAB.gold);
  p.circle(32, 128, 7, CAB.wineDark);
  p.circle(32, 128, 4, CAB.void);
  // porta aberta
  p.line(164, 155, 164, 194, 9, CAB.void);
  p.line(164, 155, 164, 194, 6, CAB.wood);
  goldLine(p, 162, 158, 162, 191, 1.2);
  p.circle(164, 190, 2.5, CAB.goldLight);

  // ---- palco (no lugar do cavalete): tablado, cortina ao fundo, microfone e luzes de ribalta
  p.rrect(222, 50, 112, 76, 6, 0x000000, 0.35);
  p.rrect(216, 44, 114, 76, 8, CAB.goldDark);
  p.rrect(219, 47, 108, 70, 6, 0x3a1a10);
  for (let y = 52; y < 112; y += 8) p.rect(221, y, 104, 1, 0x000000, 0.25); // tábuas
  p.rect(219, 47, 108, 14, CAB.wineDark); // cortina do fundo
  for (let i = 0; i < 12; i++) p.rect(220 + i * 9, 47, 5, 14, i % 2 ? CAB.wine : CAB.velvet, 0.9);
  p.rect(219, 59, 108, 2, CAB.gold, 0.9);
  p.rrect(219, 108, 108, 9, 4, CAB.gold, 0.9); // borda frontal
  for (let i = 0; i < 9; i++) {
    halo(p, 228 + i * 11.8, 112, 7, CAB.candle, 0.35);
    p.circle(228 + i * 11.8, 112, 2.2, CAB.goldLight); // lâmpadas de ribalta
  }
  // pedestal de microfone
  p.circle(273, 88, 9, 0x000000, 0.3);
  p.circle(272, 86, 8, 0x1a1a1a);
  p.circle(272, 86, 6, 0x3a3a3a);
  p.circle(272, 86, 3.2, 0x9a9a9a);
  p.line(272, 86, 280, 78, 2, 0x9a9a9a);
  p.circle(281, 77, 3.4, 0x2a2a2a);
  p.circle(281, 77, 2, 0xc8c8c8);
  // banquinho de apoio no palco
  p.circle(300, 90, 7, 0x000000, 0.3);
  p.circle(299, 88, 7, CAB.gold);
  p.circle(299, 88, 5.2, CAB.velvet);

  // ---- balcão: prateleira de garrafas, espelho com moldura dourada e tampo de madeira escura
  p.rect(352, WALL, 210, 30, CAB.void);
  p.rect(356, WALL + 3, 202, 24, 0x1c0a10);
  const rnd2 = lcg(31);
  const bottleColors = [0xe2a336, 0xc23a56, 0x2f7a4a, 0xb86a2c, 0x7d3a9a, 0xe8e0c8];
  for (let x = 364; x < 552; x += 16) {
    const c = bottleColors[Math.floor(rnd2() * bottleColors.length)]!;
    halo(p, x + 5, WALL + 14, 13, c, 0.3);
    p.circle(x + 6, WALL + 15, 7, 0x000000, 0.3);
    p.circle(x + 5, WALL + 14, 6, c);
    p.circle(x + 5, WALL + 14, 3, 0x1c0a10, 0.6);
    p.circle(x + 3.4, WALL + 12, 1.6, 0xffffff, 0.7);
  }
  goldLine(p, 356, WALL + 28, 558, WALL + 28, 1.2, 0.9);
  // espelho de moldura dourada (no lugar da geladeira)
  p.rect(574, WALL, 76, 48, CAB.void);
  goldBox(p, 578, WALL + 4, 68, 40, 4, 0x4a5a72, 2);
  p.rect(582, WALL + 8, 60, 32, 0x93a6bf, 0.55);
  p.poly([[588, WALL + 8], [606, WALL + 8], [592, WALL + 40], [582, WALL + 40]], 0xffffff, 0.22);
  p.poly([[618, WALL + 8], [626, WALL + 8], [612, WALL + 40], [606, WALL + 40]], 0xffffff, 0.14);
  // tampo do balcão
  p.rect(338, 72, 312, 40, CAB.void);
  p.rect(342, 76, 304, 32, CAB.wood);
  p.rect(342, 76, 304, 5, CAB.woodLight);
  for (let x = 372; x < 640; x += 60) p.rect(x, 82, 1, 22, 0x000000, 0.35);
  goldLine(p, 340, 112, 648, 112, 2);
  goldLine(p, 340, 74, 648, 74, 1.1, 0.8);
  // coisinhas no balcão
  p.rrect(362, 88, 22, 14, 3, CAB.goldDark);
  p.rrect(364, 90, 18, 10, 2, 0x2a130c);
  p.circle(374, 95, 2, CAB.candle);
  p.circle(408, 94, 8, CAB.goldDark);
  p.circle(408, 94, 5.5, CAB.ivory);
  p.line(406, 92, 404, 88, 1.4, CAB.gold);
  p.line(410, 92, 413, 88, 1.4, CAB.gold);
  cabComputer(p, 432, 78, 66);
  cabCoupe(p, 520, 94, 0.9);
  cabCoupe(p, 560, 94, 0.9);
  cabBottle(p, 610, 94, 0.7);
  for (const cx of [388, 470, 552]) cabStool(p, cx, 134, 15);

  // ---- jukebox (no lugar da lixeira), plantas e gramofone (no lugar do caixote)
  p.rrect(732, 152, 46, 46, 8, 0x000000, 0.35);
  p.rrect(728, 146, 46, 46, 8, CAB.goldDark);
  p.rrect(731, 149, 40, 40, 6, CAB.wineDark);
  p.rrect(735, 153, 32, 22, 11, 0xff7ea0, 0.85); // cúpula luminosa
  p.rrect(738, 156, 26, 16, 8, 0xffd0dc, 0.7);
  for (let i = 0; i < 5; i++) p.rect(737 + i * 6, 178, 4, 6, i % 2 ? CAB.gold : CAB.goldLight);
  cabPlant(p, 46, 215, 0.75);
  cabPlant(p, 760, 600, 0.7);
  p.rect(30, 552, 76, 56, CAB.void);
  p.rect(34, 556, 68, 48, CAB.wood);
  p.rect(34, 556, 68, 5, CAB.woodLight);
  goldLine(p, 32, 554, 104, 554, 1.1);
  goldLine(p, 32, 606, 104, 606, 1.1);
  p.circle(68, 582, 18, 0x000000, 0.4); // toca-discos
  p.circle(68, 580, 17, 0x1a1210);
  p.circle(68, 580, 14, 0x2e2018);
  for (const r of [12, 9, 6]) p.circle(68, 580, r, 0x000000, 0.25);
  p.circle(68, 580, 4, CAB.rose);
  p.circle(68, 580, 1.3, CAB.void);
  // corneta dourada (vista de cima: anéis que se abrem)
  for (let i = 4; i >= 0; i--) p.circle(88 + i * 0.6, 568 - i * 0.4, 5 + i * 2, i % 2 ? CAB.gold : CAB.goldLight, 0.95);
  p.circle(88, 568, 3, CAB.void);

  // ---- mesas de cabaré (cadeiras nos mesmos 6 lugares): toalha de veludo com franja e vela
  for (const t of SALON_TABLES) {
    const cx = t.table.x + t.table.w / 2;
    const cy = t.table.y + t.table.h / 2;
    for (const s of tableSeats(t)) cabChair(p, s.x, s.y, s.side, 0.62);
    const { x, y, w, h } = t.table;
    p.rrect(x + 6, y + 10, w, h, 12, 0x000000, 0.4);
    p.rrect(x - 3, y - 3, w + 6, h + 6, 14, CAB.goldDark);
    p.rrect(x, y, w, h, 12, CAB.wood);
    p.rrect(x + 3, y + 3, w - 6, h - 6, 10, CAB.velvet); // toalha
    p.rrect(x + 6, y + 6, w - 12, h - 12, 8, CAB.wine, 0.8);
    for (let fx = x + 8; fx < x + w - 6; fx += 6) {
      p.rect(fx, y + 3, 2, 3, CAB.gold, 0.9); // franja dourada
      p.rect(fx, y + h - 6, 2, 3, CAB.gold, 0.9);
    }
    p.rrect(x + 8, y + 8, w - 16, 2, 1, CAB.velvetLight, 0.5);
    cabCandle(p, cx, cy - 4, 1.15);
    cabBottle(p, cx - 34, cy - 20, 0.5);
    cabCoupe(p, cx + 36, cy - 20, 0.55);
  }

  // ---- tapete de entrada: faixa vinho com barra dourada e postes de latão
  p.rect(354, 590, 92, 36, 0x000000, 0.35);
  goldBox(p, 354, 590, 92, 36, 4, CAB.wine, 2);
  p.rect(364, 598, 72, 20, CAB.wineDark);
  p.text('BEM-VINDO', 400, 608, { size: 11, color: '#f8e19a', bold: true, italic: true, stroke: '#2a0610' });
  for (const px of [338, 462]) {
    p.circle(px, 598, 7, 0x000000, 0.35);
    p.circle(px, 596, 6, CAB.goldDark);
    p.circle(px, 596, 4.4, CAB.gold);
    p.circle(px - 1.3, 594.5, 1.4, CAB.goldLight);
  }
}

/**
 * Luzes que tremem por cima do desenho (redesenhadas a cada quadro, `t` em ms).
 * Só halos translúcidos: não mudam nenhuma posição nem escondem ninguém.
 */
export function drawCabareLights(p: Painter, t: number): void {
  const pulse = (period: number, phase = 0, lo = 0.35, hi = 1) => lo + (hi - lo) * (0.5 + 0.5 * Math.sin((t / period) * Math.PI * 2 + phase));
  // velas: cada mesa treme num ritmo
  SALON_TABLES.forEach((tb, i) => {
    const cx = tb.table.x + tb.table.w / 2;
    const cy = tb.table.y + tb.table.h / 2;
    const f = 0.8 + 0.2 * Math.sin(t / 130 + i * 2.1) * Math.sin(t / 310 + i);
    halo(p, cx, cy - 4, 40, CAB.candle, 0.3 * f);
    haloOval(p, cx, cy + 6, 160, 118, CAB.candle, 0.12 * pulse(3000, i));
  });
  // holofote do palco: oval claro que balança
  const sway = Math.sin(t / 1700) * 14;
  haloOval(p, 272 + sway, 90, 120, 90, 0xfff0c0, 0.3 * pulse(2600, 0.5, 0.7, 1));
  halo(p, 272 + sway, 86, 30, 0xffffff, 0.22);
  // lâmpadas de ribalta e do espelho do camarim
  for (let i = 0; i < 9; i++) halo(p, 228 + i * 11.8, 112, 9, CAB.candle, 0.3 * pulse(1400, i * 0.7));
  for (let i = 0; i < 7; i++) halo(p, 110 + i * 8.4, 30, 8, CAB.candle, 0.3 * pulse(1800, i * 0.9));
  // computador, jukebox e letreiro de neon rosa (pisca de vez em quando)
  halo(p, 466, 94, 46, CAB.candle, 0.2 * pulse(1800, 0.7));
  halo(p, 751, 168, 44, CAB.rose, 0.35 * pulse(2200, 1.4));
  const flick = Math.sin(t / 97) * Math.sin(t / 211) > 0.93 ? 0.25 : 1;
  halo(p, 716, 10, 38, CAB.rose, 0.3 * flick);
  halo(p, 272, 10, 36, CAB.candle, 0.18);
  // entrada
  halo(p, 400, 604, 60, CAB.candle, 0.18 * pulse(2800, 0.4));
}
