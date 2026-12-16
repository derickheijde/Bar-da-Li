import type Phaser from 'phaser';
import type { Card, Color, PCard } from '@boteco/shared';
import { CARD_COLORS } from '../table/symbols.ts';

/**
 * Aparência das cartas nas mesas gráficas (UNO e Presidente) em cada visual.
 * Cada visual tem o seu `CardArt` em `themes.ts`; as cartas em HTML (a mão) são vestidas pelo CSS
 * (html[data-theme='…'] .card-face / .pcard). Ao criar um visual novo, faça os dois.
 */
export interface CardArt {
  /** Verso da carta (monte e mãos dos outros). */
  back(g: Phaser.GameObjects.Graphics, w: number, h: number): void;
  /** Emoji no meio do verso. */
  backMark: string;
  /** Carta de UNO: desenha o fundo e devolve o estilo do símbolo. */
  unoFace(g: Phaser.GameObjects.Graphics, card: Card, w: number, h: number): { color: string; stroke: string; strokeWidth: number };
  /** Carta de baralho (Presidente): desenha o fundo. */
  presFace(g: Phaser.GameObjects.Graphics, w: number, h: number): void;
  /** Cores do naipe/valor no baralho. */
  presInk: { red: string; black: string; joker: string };
  /** Anel da cor ativa ao lado do descarte (UNO). */
  ringColors: Record<Color, number>;
}

export const CLASSIC_CARDS: CardArt = {
  back(g, w, h) {
    g.fillStyle(0xf5d9a8, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 6);
    g.fillStyle(0x5a2d0c, 1);
    g.fillRoundedRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 5);
  },
  backMark: '🍺',
  unoFace(g, card, w, h) {
    g.fillStyle(0xffffff, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 6);
    const iw = w - 6;
    const ih = h - 6;
    if (card.color) {
      g.fillStyle(CARD_COLORS[card.color], 1);
      g.fillRoundedRect(-iw / 2, -ih / 2, iw, ih, 5);
    } else {
      [0xd6281f, 0x1b5fb5, 0x2f8f4e, 0xf4b22a].forEach((c, i) => {
        g.fillStyle(c, 1);
        g.fillRect(i % 2 === 0 ? -iw / 2 : 0, i < 2 ? -ih / 2 : 0, iw / 2, ih / 2);
      });
    }
    const dark = card.color === 'yellow';
    return { color: dark ? '#2a1a0a' : '#ffffff', stroke: dark ? '#ffffff' : '#000000', strokeWidth: 2 };
  },
  presFace(g, w, h) {
    g.fillStyle(0x3a2410, 0.35);
    g.fillRoundedRect(-w / 2 + 2, -h / 2 + 3, w, h, 6);
    g.fillStyle(0xfffaf0, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 6);
    g.lineStyle(2, 0x3a2410, 1);
    g.strokeRoundedRect(-w / 2, -h / 2, w, h, 6);
  },
  presInk: { red: '#c4271c', black: '#1d1a17', joker: '#7a2fa0' },
  ringColors: CARD_COLORS,
};

/** Neon: cartas escuras com contorno e símbolo acesos. */
export const NEON_CARD_COLORS: Record<Color, number> = {
  red: 0xff3b6b,
  blue: 0x38bdf8,
  green: 0x34f5a0,
  yellow: 0xffd23f,
};
const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

function glowFrame(g: Phaser.GameObjects.Graphics, w: number, h: number, color: number, r = 6): void {
  g.lineStyle(7, color, 0.14);
  g.strokeRoundedRect(-w / 2, -h / 2, w, h, r);
  g.lineStyle(4, color, 0.28);
  g.strokeRoundedRect(-w / 2, -h / 2, w, h, r);
  g.lineStyle(2, color, 1);
  g.strokeRoundedRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2, r);
}

export const NEON_CARDS: CardArt = {
  back(g, w, h) {
    g.fillStyle(0x0a0f2c, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 6);
    glowFrame(g, w, h, 0x8b5cf6);
    // moldura interna ciano
    g.lineStyle(1.5, 0x22d3ee, 0.9);
    g.strokeRoundedRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10, 4);
    // losangos neon aninhados (violeta e ciano alternados)
    const iw = w / 2 - 6;
    const ih = h / 2 - 6;
    for (let k = 0; k < 3; k++) {
      const f = 0.95 - k * 0.2;
      g.lineStyle(1, k % 2 === 0 ? 0x8b5cf6 : 0x22d3ee, 0.55);
      g.strokePoints([{ x: 0, y: -ih * f }, { x: iw * f, y: 0 }, { x: 0, y: ih * f }, { x: -iw * f, y: 0 }], true);
    }
    // quatro "naipes" em losango, um em cada canto, nas cores do neon
    const pip = Math.max(2.5, w * 0.07);
    const corners: Array<[number, number, number]> = [
      [-iw + pip + 2, -ih + pip + 2, NEON_CARD_COLORS.red],
      [iw - pip - 2, -ih + pip + 2, NEON_CARD_COLORS.blue],
      [-iw + pip + 2, ih - pip - 2, NEON_CARD_COLORS.green],
      [iw - pip - 2, ih - pip - 2, NEON_CARD_COLORS.yellow],
    ];
    for (const [cx, cy, col] of corners) {
      g.fillStyle(col, 0.25);
      g.fillCircle(cx, cy, pip * 1.6);
      g.fillStyle(col, 1);
      g.fillPoints([{ x: cx, y: cy - pip }, { x: cx + pip, y: cy }, { x: cx, y: cy + pip }, { x: cx - pip, y: cy }], true);
    }
    // medalhão central aceso (a caneca fica por cima)
    const r = Math.min(w, h) * 0.27;
    g.fillStyle(0x0a0f2c, 1);
    g.fillCircle(0, 0, r + 2);
    g.lineStyle(5, 0x8b5cf6, 0.25);
    g.strokeCircle(0, 0, r + 2);
    g.lineStyle(2, 0x22d3ee, 1);
    g.strokeCircle(0, 0, r);
    g.lineStyle(1, 0x8b5cf6, 0.9);
    g.strokeCircle(0, 0, r * 0.72);
  },
  backMark: '🍺',
  unoFace(g, card, w, h) {
    g.fillStyle(0x0a0f2c, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 6);
    if (card.color) {
      const c = NEON_CARD_COLORS[card.color];
      g.fillStyle(c, 0.12);
      g.fillRoundedRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, 4);
      glowFrame(g, w, h, c);
      return { color: css(c), stroke: '#0a0f2c', strokeWidth: 3 };
    }
    // coringa: quatro cantos acesos, um de cada cor
    const cols = [NEON_CARD_COLORS.red, NEON_CARD_COLORS.blue, NEON_CARD_COLORS.green, NEON_CARD_COLORS.yellow];
    cols.forEach((c, i) => {
      g.fillStyle(c, 0.22);
      g.fillRect(i % 2 === 0 ? -w / 2 + 4 : 0, i < 2 ? -h / 2 + 4 : 0, w / 2 - 4, h / 2 - 4);
    });
    glowFrame(g, w, h, 0xa78bfa);
    return { color: '#ffffff', stroke: '#6d28d9', strokeWidth: 3 };
  },
  presFace(g, w, h) {
    g.fillStyle(0x0a0f2c, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 6);
    glowFrame(g, w, h, 0x22d3ee);
  },
  presInk: { red: '#ff5c8a', black: '#e0e7ff', joker: '#c4b5fd' },
  ringColors: NEON_CARD_COLORS,
};

/** Cabaré: veludo vinho e joias, com moldura dourada. */
export const CABARE_CARD_COLORS: Record<Color, number> = {
  red: 0xd9304f,
  blue: 0x3f7be0,
  green: 0x2fb27a,
  yellow: 0xf0bf3a,
};
const GOLD = 0xe2b550;

function goldFrame(g: Phaser.GameObjects.Graphics, w: number, h: number, r = 6): void {
  g.lineStyle(2.5, GOLD, 1);
  g.strokeRoundedRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2, r);
  g.lineStyle(1, 0xf8e19a, 0.8);
  g.strokeRoundedRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, Math.max(1, r - 2));
}

export const CABARE_CARDS: CardArt = {
  back(g, w, h) {
    g.fillStyle(0x5a0d28, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 6);
    goldFrame(g, w, h);
    // losangos dourados aninhados
    const iw = w / 2 - 6;
    const ih = h / 2 - 6;
    for (let k = 0; k < 3; k++) {
      const f = 0.95 - k * 0.2;
      g.lineStyle(1, GOLD, 0.5 - k * 0.1);
      g.strokePoints([{ x: 0, y: -ih * f }, { x: iw * f, y: 0 }, { x: 0, y: ih * f }, { x: -iw * f, y: 0 }], true);
    }
    // quatro "joias" nos cantos
    const pip = Math.max(2.5, w * 0.07);
    const corners: Array<[number, number, number]> = [
      [-iw + pip + 2, -ih + pip + 2, CABARE_CARD_COLORS.red],
      [iw - pip - 2, -ih + pip + 2, CABARE_CARD_COLORS.blue],
      [-iw + pip + 2, ih - pip - 2, CABARE_CARD_COLORS.green],
      [iw - pip - 2, ih - pip - 2, CABARE_CARD_COLORS.yellow],
    ];
    for (const [cx, cy, col] of corners) {
      g.fillStyle(col, 1);
      g.fillPoints([{ x: cx, y: cy - pip }, { x: cx + pip, y: cy }, { x: cx, y: cy + pip }, { x: cx - pip, y: cy }], true);
    }
    // medalhão central (a caneca fica por cima)
    const r = Math.min(w, h) * 0.27;
    g.fillStyle(0x3a0618, 1);
    g.fillCircle(0, 0, r + 2);
    g.lineStyle(2, GOLD, 1);
    g.strokeCircle(0, 0, r);
    g.lineStyle(1, 0xf8e19a, 0.7);
    g.strokeCircle(0, 0, r * 0.72);
  },
  backMark: '🥂',
  unoFace(g, card, w, h) {
    g.fillStyle(0x2a0614, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 6);
    if (card.color) {
      const c = CABARE_CARD_COLORS[card.color];
      g.fillStyle(c, 1);
      g.fillRoundedRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, 4);
      goldFrame(g, w, h);
      return { color: card.color === 'yellow' ? '#2a0614' : '#fff6dc', stroke: card.color === 'yellow' ? '#fff6dc' : '#2a0614', strokeWidth: 3 };
    }
    // coringa: quatro cantos, um de cada joia
    const cols = [CABARE_CARD_COLORS.red, CABARE_CARD_COLORS.blue, CABARE_CARD_COLORS.green, CABARE_CARD_COLORS.yellow];
    cols.forEach((c, i) => {
      g.fillStyle(c, 1);
      g.fillRect(i % 2 === 0 ? -w / 2 + 4 : 0, i < 2 ? -h / 2 + 4 : 0, w / 2 - 4, h / 2 - 4);
    });
    goldFrame(g, w, h);
    return { color: '#fff6dc', stroke: '#2a0614', strokeWidth: 3 };
  },
  presFace(g, w, h) {
    g.fillStyle(0x000000, 0.3);
    g.fillRoundedRect(-w / 2 + 2, -h / 2 + 3, w, h, 6);
    g.fillStyle(0xfff3d8, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 6);
    g.lineStyle(2, GOLD, 1);
    g.strokeRoundedRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2, 6);
  },
  presInk: { red: '#b3122f', black: '#1a0a12', joker: '#6d1f8f' },
  ringColors: CABARE_CARD_COLORS,
};

export type { PCard };
