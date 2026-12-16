import type { Theme } from '../theme.ts';
import type { Painter } from './painter.ts';
import { drawSalon } from './salon.ts';
import { drawNeonLights, drawSalonNeon } from './salonNeon.ts';
import { drawCabareLights, drawSalonCabare } from './salonCabare.ts';
import { drawTableBackdropCabare, drawTableLightsCabare } from './tableArtCabare.ts';
import { drawTableBackdrop } from './tableArt.ts';
import { CABARE_CARDS, CLASSIC_CARDS, NEON_CARDS } from './cardsArt.ts';
import type { CardArt } from './cardsArt.ts';
import { drawTableBackdropNeon, drawTableLightsNeon } from './tableArtNeon.ts';

/**
 * Tudo o que muda de um visual para o outro, em um lugar só. Para criar um novo visual:
 * 1) acrescente o nome em `Theme` (theme.ts); 2) preencha uma entrada aqui (o TypeScript reclama se faltar);
 * 3) escreva o desenho do salão e da mesa de jogo E das cartas (`cards`, em cardsArt.ts, mais o CSS das cartas em HTML); 4) a "roupa" da interface vai em style.css (html[data-theme='…']).
 * O salão, o UNO e o Presidente passam a usá-lo sozinhos.
 */
export interface ThemeArt {
  /** Rótulo para o jogador. */
  label: string;
  /** Salão do bar (800×640): mesmas posições em todos os visuais. */
  salon(p: Painter): void;
  /** Luzes animadas do salão (opcional). */
  salonLights?(p: Painter, t: number): void;
  /** Mesa de jogo (800×520) para 2–6 jogadores: mesmas posições em todos os visuais. */
  tableBackdrop(p: Painter, playerCount: number): void;
  /** Luzes animadas da mesa de jogo (opcional). */
  tableLights?(p: Painter, t: number, playerCount: number): void;
  /** Cartas das mesas gráficas (as cartas em HTML da mão são vestidas no style.css). */
  cards: CardArt;
  /** Plaquinha com o nome da mesa, no salão. */
  plate: { fill: number; fillAlpha: number; stroke: number | null; text: string };
  /** Realce ao passar o dedo/mouse numa mesa do salão. */
  hover: { fill: number; fillAlpha: number; stroke: number };
}

export const THEME_ART: Record<Theme, ThemeArt> = {
  classic: {
    label: 'Clássico',
    salon: drawSalon,
    tableBackdrop: drawTableBackdrop,
    cards: CLASSIC_CARDS,
    plate: { fill: 0x2a1608, fillAlpha: 0.9, stroke: null, text: '#ffd37a' },
    hover: { fill: 0xffffff, fillAlpha: 0.16, stroke: 0xffd37a },
  },
  neon: {
    label: 'Neon',
    salon: drawSalonNeon,
    salonLights: drawNeonLights,
    tableBackdrop: drawTableBackdropNeon,
    tableLights: drawTableLightsNeon,
    cards: NEON_CARDS,
    plate: { fill: 0x0b1030, fillAlpha: 0.92, stroke: 0x8b5cf6, text: '#a5f3fc' },
    hover: { fill: 0x8b5cf6, fillAlpha: 0.2, stroke: 0x22d3ee },
  },
  cabare: {
    label: 'Cabaré',
    salon: drawSalonCabare,
    salonLights: drawCabareLights,
    tableBackdrop: drawTableBackdropCabare,
    tableLights: drawTableLightsCabare,
    cards: CABARE_CARDS,
    plate: { fill: 0x2a0614, fillAlpha: 0.92, stroke: 0xe2b550, text: '#f8e19a' },
    hover: { fill: 0xe2b550, fillAlpha: 0.18, stroke: 0xf8e19a },
  },
};

export function themeArt(t: Theme): ThemeArt {
  return THEME_ART[t];
}
