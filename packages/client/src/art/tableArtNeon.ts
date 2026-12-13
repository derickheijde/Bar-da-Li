import type { Painter } from './painter.ts';
import { NEON, drawNeonFloor, halo, haloOval, neonBottle, neonBox, neonChair, neonComputer, neonMug } from './salonNeon.ts';
import { COMPUTER, TABLE_H, TABLE_W, layoutFor, usedSlots } from '../table/layout.ts';

/**
 * Mesa de jogo — versão NEON. Mesmas posições e medidas da clássica (mesa, cadeiras, copos, garrafa,
 * logotipo, computador): só mudam cores, materiais e luzes. Serve ao UNO e ao Presidente.
 */
export function drawTableBackdropNeon(p: Painter, playerCount: number): void {
  const layout = layoutFor(playerCount);
  drawNeonFloor(p, TABLE_W, TABLE_H, 11);
  // poças de luz no chão, embaixo de cada mesa
  for (const t of layout.tables) haloOval(p, t.x + t.w / 2, t.y + t.h / 2 + 6, t.w * 1.9, t.h * 1.7, NEON.purple, 0.5);
  // vinheta
  p.rect(0, 0, TABLE_W, 6, 0x000000, 0.35);
  p.rect(0, TABLE_H - 6, TABLE_W, 6, 0x000000, 0.35);
  p.rect(0, 0, TABLE_W, 2, NEON.violet, 0.6);
  p.rect(0, TABLE_H - 2, TABLE_W, 2, NEON.violet, 0.6);

  for (const slot of layout.slots) neonChair(p, slot.chair.x, slot.chair.y, slot.side, 1.25);

  for (const t of layout.tables) {
    p.rrect(t.x + 6, t.y + 10, t.w, t.h, 12, 0x000000, 0.4);
    neonBox(p, t.x - 3, t.y - 3, t.w + 6, t.h + 6, 14, NEON.violet, NEON.wood, 3);
    p.rrect(t.x + 8, t.y + 8, t.w - 16, t.h - 16, 9, NEON.woodLight, 0.55);
    for (let gx = t.x + 22; gx < t.x + t.w - 14; gx += 26) p.rect(gx, t.y + 12, 1, t.h - 24, 0x000000, 0.25); // veios
    for (const [lx, ly] of [[t.x + 10, t.y + 10], [t.x + t.w - 10, t.y + 10], [t.x + 10, t.y + t.h - 10], [t.x + t.w - 10, t.y + t.h - 10]] as const) {
      halo(p, lx, ly, 14, NEON.cyan, 0.5);
      p.circle(lx, ly, 3, NEON.cyan);
    }
  }
  // símbolo luminoso no centro de cada mesa (as cartas ficam por cima)
  for (const l of layout.logos) {
    const r = layout.logoR;
    halo(p, l.x, l.y, r * 1.5, NEON.pink, 0.5);
    p.circle(l.x, l.y, r, NEON.pink);
    p.circle(l.x, l.y, r - layout.logoThick * 0.45, NEON.wood);
    p.circle(l.x, l.y, r * 0.62, NEON.cyan, 0.5);
    p.circle(l.x, l.y, r * 0.62 - 3, NEON.wood);
    p.circle(l.x, l.y, r * 0.2, NEON.cyan);
    p.circle(l.x - r * 0.06, l.y - r * 0.08, r * 0.08, 0xffffff, 0.85);
  }
  layout.bottles.forEach((b) => neonBottle(p, b.x, b.y, 1, NEON.lime));
  const mugColors = [NEON.pink, NEON.cyan, NEON.blue, 0xfbbf24, NEON.violet, NEON.lime];
  usedSlots(playerCount).forEach((s, i) => neonMug(p, s.mug.x, s.mug.y, 1, mugColors[i % mugColors.length]!));

  // canto do balcão com o computador futurista
  const c = COMPUTER;
  p.rect(c.x + 3, c.y + 4, c.w, c.h, 0x000000, 0.35);
  p.rect(c.x, c.y, c.w, c.h, NEON.void);
  p.rect(c.x + 3, c.y + 3, c.w - 6, c.h - 6, NEON.wood);
  p.rect(c.x + 3, c.y + 3, c.w - 6, 5, NEON.woodLight);
  p.rect(c.x, c.y + c.h - 3, c.w, 3, NEON.pink, 0.9);
  p.rect(c.x, c.y, c.w, 2, NEON.violet, 0.9);
  neonComputer(p, c.x + (c.w - 104) / 2, c.y + (c.h - 66) / 2 + 2, 104);

  p.text('BAR DA LI', 16, TABLE_H - 18, { size: 14, color: '#fbcfe8', bold: true, align: 'left', stroke: '#a21caf' });
}

/** Luzes que pulsam por cima da mesa neon (`t` em ms). Só halos translúcidos. */
export function drawTableLightsNeon(p: Painter, t: number, playerCount: number): void {
  const pulse = (period: number, phase = 0, lo = 0.35, hi = 1) => lo + (hi - lo) * (0.5 + 0.5 * Math.sin((t / period) * Math.PI * 2 + phase));
  const layout = layoutFor(playerCount);
  layout.logos.forEach((l, i) => halo(p, l.x, l.y, layout.logoR * 1.3, NEON.pink, 0.22 * pulse(2400 + i * 300, i * 1.4)));
  layout.tables.forEach((tb, i) => haloOval(p, tb.x + tb.w / 2, tb.y + tb.h / 2, tb.w * 1.25, tb.h * 1.15, NEON.violet, 0.14 * pulse(3400, i * 0.9)));
  halo(p, COMPUTER.x + COMPUTER.w / 2, COMPUTER.y + 36, 60, NEON.cyan, 0.2 * pulse(1800, 0.7));
  const flick = Math.sin(t / 97) * Math.sin(t / 211) > 0.93 ? 0.25 : 1;
  halo(p, 48, TABLE_H - 18, 40, NEON.pink, 0.16 * flick);
}
