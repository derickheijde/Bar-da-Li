import type { Painter } from './painter.ts';
import { PAL, drawChair, drawFloor, drawLogo, drawPlant, drawTable, lcg } from './props.ts';

/** Salão do bar: tela inicial. Desenho original, inspirado num boteco brasileiro. */
export const SALON_W = 800;
export const SALON_H = 640;

export interface SalonTable {
  id: number;
  label: string;
  /** Área clicável (mesa + cadeiras). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Mesa em si. */
  table: { x: number; y: number; w: number; h: number };
}

const T = 72; // lado da mesa
const mk = (id: number, cx: number, cy: number): SalonTable => ({
  id,
  label: `Mesa ${id}`,
  x: cx - 70,
  y: cy - 70,
  w: 140,
  h: 140,
  table: { x: cx - T / 2, y: cy - T / 2, w: T, h: T },
});

export const SALON_TABLES: SalonTable[] = [
  mk(1, 190, 300),
  mk(2, 610, 300),
  mk(3, 400, 400),
  mk(4, 190, 520),
  mk(5, 610, 520),
];

const WALL_Y = 175;

export function drawSalon(p: Painter): void {
  // ---- parede
  p.rect(0, 0, SALON_W, WALL_Y, 0xf2b33a);
  p.rect(0, 110, SALON_W, 65, 0xb3261e);
  p.rect(0, 108, SALON_W, 5, 0x7d1a14);
  p.rect(0, WALL_Y - 4, SALON_W, 6, 0x4a2710);
  // ---- piso
  drawFloor(p, 0, WALL_Y + 2, SALON_W, SALON_H - WALL_Y - 2, 40, 5);

  // ---- porta do banheiro
  p.rect(66, 24, 82, 152, 0x4a2710);
  p.rect(72, 30, 70, 146, 0x8a4a22);
  p.rect(72, 30, 70, 6, 0xa85d2c);
  p.circle(132, 108, 4, 0xe6c05a);
  p.rect(84, 44, 28, 34, 0xf3f0e8);
  p.circle(98, 54, 5, 0x2a2a2a);
  p.rrect(92, 61, 12, 14, 3, 0x2a2a2a);

  // ---- ventilador
  p.circle(188, 52, 24, 0x2c2c2c);
  p.circle(188, 52, 18, 0x4a4a4a);
  for (const a of [0, 1, 2, 3]) {
    const ang = (a * Math.PI) / 2 + 0.4;
    p.line(188, 52, 188 + Math.cos(ang) * 16, 52 + Math.sin(ang) * 16, 6, 0x1c1c1c);
  }
  p.circle(188, 52, 4, 0x8a8a8a);

  // ---- quadro de giz
  p.rect(212, 32, 124, 100, 0x4a2710);
  p.rect(218, 38, 112, 88, 0x25342f);
  p.text('CERVEJA', 262, 54, { size: 15, color: '#f1efe4', bold: true });
  p.text('GELADA', 262, 72, { size: 15, color: '#f1efe4', bold: true });
  p.rect(226, 82, 70, 2, 0xf1efe4, 0.6);
  p.text('PETISCO É', 262, 96, { size: 11, color: '#f1efe4' });
  p.text('SEMPRE UMA BOA!', 262, 111, { size: 11, color: '#f1efe4' });
  p.rrect(300, 70, 22, 28, 3, PAL.outline);
  p.rect(303, 78, 16, 17, PAL.glass);
  p.rect(303, 73, 16, 6, PAL.foam);

  // ---- prateleiras de garrafas atrás do balcão
  p.rect(350, 24, 212, 106, 0x4a2710);
  p.rect(354, 28, 204, 98, 0x2a1a0e);
  const rnd = lcg(31);
  const bottleColors = [0x2e7d32, 0x8a4b1c, 0xc62828, 0xe6c05a, 0x1b5e20, 0xa1662f, 0xd9a400];
  for (const [y, h] of [
    [34, 36],
    [80, 36],
  ] as const) {
    p.rect(354, y + h, 204, 5, 0x7a3f1d);
    for (let x = 360; x < 548; x += 17) {
      const c = bottleColors[Math.floor(rnd() * bottleColors.length)]!;
      p.rect(x + 4, y, 6, 10, c);
      p.rrect(x, y + 8, 14, h - 8, 3, c);
      p.rect(x + 2, y + 18, 10, 9, 0xf3e6c4);
    }
  }

  // ---- geladeira de bebidas
  p.rect(574, 24, 74, 110, 0x3a4c64);
  p.rect(580, 30, 62, 98, 0xaedcf2);
  for (const y of [50, 76, 102]) p.rect(580, y, 62, 3, 0x6d8aa6);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      const c = bottleColors[(row * 4 + col) % bottleColors.length]!;
      p.rect(585 + col * 14, 36 + row * 26, 9, 14, c);
    }
  }

  // ---- placa "AQUI TEM AMIZADE"
  p.rect(676, 38, 82, 84, 0x7d1a14);
  p.rect(680, 42, 74, 76, 0xc62828);
  p.text('AQUI', 717, 62, { size: 15, color: '#fff3dd', bold: true });
  p.text('TEM', 717, 79, { size: 15, color: '#fff3dd', bold: true });
  p.text('AMIZADE', 717, 96, { size: 14, color: '#fff3dd', bold: true });
  p.line(700, 108, 717, 113, 2, 0xfff3dd);
  p.line(717, 113, 734, 106, 2, 0xfff3dd);

  // ---- balcão e banquetas
  p.rect(336, 126, 262, 12, 0x8a4a22);
  p.rect(336, 126, 262, 4, 0xa85d2c);
  p.rect(340, 138, 254, 52, 0x6e3b17);
  for (let x = 346; x < 590; x += 24) p.rect(x, 144, 2, 40, 0x4a2710, 0.6);
  p.rect(340, 190, 254, 6, 0x4a2710);
  for (const cx of [388, 470, 552]) {
    p.ellipse(cx + 3, 222, 40, 20, 0x000000, 0.25);
    p.line(cx - 12, 218, cx - 14, 244, 4, 0x4a2710);
    p.line(cx + 12, 218, cx + 14, 244, 4, 0x4a2710);
    p.ellipse(cx, 212, 42, 24, 0x4a2710);
    p.ellipse(cx, 209, 38, 20, 0x8a4a22);
  }
  // guardanapos e canudos no balcão
  p.rect(360, 114, 24, 14, 0xe8e2d4);
  p.rect(364, 110, 16, 6, 0xffffff);
  p.rect(398, 108, 14, 20, 0x3a3a3a);
  p.line(402, 108, 404, 96, 2, 0xffffff);
  p.line(406, 108, 410, 97, 2, 0xffffff);

  // ---- lixeira, plantas, caixote de garrafas
  p.rrect(738, 140, 36, 50, 6, 0x7d1a14);
  p.rrect(740, 142, 32, 46, 5, 0xc62828);
  p.rect(736, 136, 40, 8, 0x2c2c2c);
  drawPlant(p, 46, 215, 1.3);
  p.circle(40, 24, 16, PAL.green);
  p.circle(56, 36, 12, PAL.greenDark);
  p.line(40, 0, 40, 12, 2, 0x4a2710);
  p.rect(30, 560, 72, 52, 0x7a3f1d);
  p.rect(34, 564, 64, 44, 0x9a5226);
  for (let i = 0; i < 4; i++) {
    p.rect(40 + i * 15, 548, 11, 22, PAL.greenDark);
    p.rect(43 + i * 15, 540, 5, 10, PAL.greenDark);
  }

  // ---- mesas (com cadeiras)
  for (const t of SALON_TABLES) {
    const cx = t.table.x + t.table.w / 2;
    const cy = t.table.y + t.table.h / 2;
    drawChair(p, cx, cy - 56, 'top', 0.62);
    drawChair(p, cx, cy + 56, 'bottom', 0.62);
    drawChair(p, cx - 56, cy, 'left', 0.62);
    drawChair(p, cx + 56, cy, 'right', 0.62);
    drawTable(p, t.table.x, t.table.y, t.table.w, t.table.h);
    drawLogo(p, cx, cy - 6, 0.45);
  }

  // ---- tapete da porta
  p.rect(354, 604, 92, 30, 0x5a0f0f);
  p.rect(358, 608, 84, 22, 0x9c1c1c);
  p.rect(364, 614, 72, 10, 0x7d1a14);
  p.rect(0, SALON_H - 4, SALON_W, 4, 0x4a2710);
}
