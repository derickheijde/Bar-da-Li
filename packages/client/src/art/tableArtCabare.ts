import type { Painter } from './painter.ts';
import { CAB, cabBottle, cabChair, cabCandle, cabCoupe, cabComputer, drawCabarePlanks, drawRug, goldBox, goldLine } from './salonCabare.ts';
import { halo, haloOval } from './salonNeon.ts';
import { COMPUTER, TABLE_H, TABLE_W, layoutFor, usedSlots } from '../table/layout.ts';

/**
 * Mesa de jogo — versão CABARÉ. Mesmas posições e medidas das outras (mesa, cadeiras, copos, garrafa,
 * logotipo, computador): só mudam cores, materiais e luzes. Serve ao UNO e ao Presidente.
 */
export function drawTableBackdropCabare(p: Painter, playerCount: number): void {
  const layout = layoutFor(playerCount);
  drawCabarePlanks(p, TABLE_W, TABLE_H, 11);
  drawRug(p, 26, 22, TABLE_W - 52, TABLE_H - 44);
  for (const t of layout.tables) haloOval(p, t.x + t.w / 2, t.y + t.h / 2 + 6, t.w * 1.9, t.h * 1.7, CAB.candle, 0.3);
  p.rect(0, 0, TABLE_W, 6, 0x000000, 0.4);
  p.rect(0, TABLE_H - 6, TABLE_W, 6, 0x000000, 0.4);
  goldLine(p, 0, 1, TABLE_W, 1, 1.4, 0.8);
  goldLine(p, 0, TABLE_H - 1, TABLE_W, TABLE_H - 1, 1.4, 0.8);

  for (const slot of layout.slots) cabChair(p, slot.chair.x, slot.chair.y, slot.side, 1.25);

  for (const t of layout.tables) {
    p.rrect(t.x + 6, t.y + 10, t.w, t.h, 12, 0x000000, 0.4);
    p.rrect(t.x - 3, t.y - 3, t.w + 6, t.h + 6, 14, CAB.goldDark);
    p.rrect(t.x, t.y, t.w, t.h, 12, CAB.wood);
    p.rrect(t.x + 5, t.y + 5, t.w - 10, t.h - 10, 10, CAB.velvet); // toalha de veludo
    p.rrect(t.x + 10, t.y + 10, t.w - 20, t.h - 20, 8, CAB.wine, 0.85);
    for (let fx = t.x + 12; fx < t.x + t.w - 8; fx += 8) {
      p.rect(fx, t.y + 5, 3, 5, CAB.gold, 0.9); // franja dourada
      p.rect(fx, t.y + t.h - 10, 3, 5, CAB.gold, 0.9);
    }
    p.rrect(t.x + 12, t.y + 12, t.w - 24, 2, 1, CAB.velvetLight, 0.5);
  }
  // medalhão dourado no centro de cada mesa (as cartas ficam por cima)
  for (const l of layout.logos) {
    const r = layout.logoR;
    halo(p, l.x, l.y, r * 1.5, CAB.candle, 0.35);
    p.circle(l.x, l.y, r, CAB.gold);
    p.circle(l.x, l.y, r - layout.logoThick * 0.45, CAB.wineDark);
    p.circle(l.x, l.y, r * 0.62, CAB.goldDark, 0.8);
    p.circle(l.x, l.y, r * 0.62 - 3, CAB.wineDark);
    cabCandle(p, l.x, l.y, Math.max(0.8, r / 24));
  }
  layout.bottles.forEach((b) => cabBottle(p, b.x, b.y, 1));
  usedSlots(playerCount).forEach((s) => cabCoupe(p, s.mug.x, s.mug.y, 1));

  // canto do balcão com o monitor antigo
  const c = COMPUTER;
  p.rect(c.x + 3, c.y + 4, c.w, c.h, 0x000000, 0.4);
  p.rect(c.x, c.y, c.w, c.h, CAB.void);
  p.rect(c.x + 3, c.y + 3, c.w - 6, c.h - 6, CAB.wood);
  p.rect(c.x + 3, c.y + 3, c.w - 6, 5, CAB.woodLight);
  goldLine(p, c.x, c.y + c.h - 2, c.x + c.w, c.y + c.h - 2, 1.6, 0.9);
  cabComputer(p, c.x + (c.w - 104) / 2, c.y + (c.h - 66) / 2 + 2, 104);

  p.text('BAR DA LI', 16, TABLE_H - 18, { size: 14, color: '#f8e19a', bold: true, italic: true, align: 'left', stroke: '#2a0610' });
  void goldBox;
}

/** Luzes que tremem por cima da mesa cabaré (`t` em ms). Só halos translúcidos. */
export function drawTableLightsCabare(p: Painter, t: number, playerCount: number): void {
  const pulse = (period: number, phase = 0, lo = 0.35, hi = 1) => lo + (hi - lo) * (0.5 + 0.5 * Math.sin((t / period) * Math.PI * 2 + phase));
  const layout = layoutFor(playerCount);
  layout.logos.forEach((l, i) => {
    const f = 0.8 + 0.2 * Math.sin(t / 130 + i * 2.1) * Math.sin(t / 310 + i);
    halo(p, l.x, l.y, layout.logoR * 1.3, CAB.candle, 0.26 * f);
  });
  layout.tables.forEach((tb, i) => haloOval(p, tb.x + tb.w / 2, tb.y + tb.h / 2, tb.w * 1.25, tb.h * 1.15, CAB.candle, 0.1 * pulse(3400, i * 0.9)));
  halo(p, COMPUTER.x + COMPUTER.w / 2, COMPUTER.y + 36, 60, CAB.candle, 0.2 * pulse(1800, 0.7));
  const flick = Math.sin(t / 97) * Math.sin(t / 211) > 0.93 ? 0.25 : 1;
  halo(p, 48, TABLE_H - 18, 40, CAB.candle, 0.16 * flick);
}
