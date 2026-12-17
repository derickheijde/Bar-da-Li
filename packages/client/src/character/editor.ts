import { BODIES, LOOK_COUNTS, randomAppearance } from '@boteco/shared';
import type { Appearance } from '@boteco/shared';
import { h } from '../dom.ts';
import {
  DRINK_NAMES,
  HAIR_COLORS,
  HAT_NAMES,
  SNACK_NAMES,
  HAIR_COLOR_NAMES,
  HAIR_STYLE_NAMES,
  OUTFIT_COLORS,
  OUTFIT_COLOR_NAMES,
  OUTFIT_STYLE_NAMES,
  SKIN_COLORS,
  SKIN_NAMES,
  drawPreview,
} from '../art/character.ts';
import { CanvasPainter } from '../art/painter.ts';

const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

/** Desenha o personagem sentado, visto de cima, num <canvas> (editor e lista de jogadores). */
export function characterCanvas(look: Appearance, size: number, cards = 5, cy = 92, zoom = 1): HTMLCanvasElement {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cv = h('canvas', { class: 'char-canvas', 'aria-hidden': 'true' });
  cv.width = Math.round(size * dpr);
  cv.height = Math.round(size * dpr);
  cv.style.width = `${size}px`;
  cv.style.height = `${size}px`;
  const ctx = cv.getContext('2d');
  if (ctx) {
    ctx.scale(dpr, dpr);
    // O quadro tem 130 unidades de lado: personagem no meio, com as cartas à frente.
    const k = size / 130;
    ctx.scale(k, k);
    drawPreview(new CanvasPainter(ctx), look, 65, cy, zoom, 0, cards);
  }
  return cv;
}

/** Rosto pequeno para a lista de jogadores. */
export function characterThumb(look: Appearance, size = 40): HTMLCanvasElement {
  const cv = characterCanvas(look, size, 0, 78, 1.9);
  cv.className = 'char-canvas thumb';
  return cv;
}

function swatches(
  label: string,
  colors: readonly number[],
  names: readonly string[],
  current: number,
  onPick: (i: number) => void,
): HTMLElement {
  return h(
    'div',
    { class: 'opt-row' },
    h('span', { class: 'opt-label' }, label),
    h(
      'div',
      { class: 'swatches', role: 'radiogroup', 'aria-label': label },
      ...colors.map((c, i) =>
        h('button', {
          type: 'button',
          class: `swatch${i === current ? ' on' : ''}`,
          style: `background:${css(c)}`,
          role: 'radio',
          'aria-checked': String(i === current),
          'aria-label': names[i] ?? String(i),
          title: names[i] ?? '',
          onClick: () => onPick(i),
        }),
      ),
    ),
  );
}

function choices(label: string, names: readonly string[], current: number, onPick: (i: number) => void): HTMLElement {
  return h(
    'div',
    { class: 'opt-row' },
    h('span', { class: 'opt-label' }, label),
    h(
      'div',
      { class: 'chips', role: 'radiogroup', 'aria-label': label },
      ...names.map((n, i) =>
        h(
          'button',
          { type: 'button', class: `chip${i === current ? ' on' : ''}`, role: 'radio', 'aria-checked': String(i === current), onClick: () => onPick(i) },
          n,
        ),
      ),
    ),
  );
}

type EditorTab = 'corpo' | 'cabelo' | 'roupa' | 'extras';
const EDITOR_TABS: Array<[EditorTab, string]> = [
  ['corpo', '🧍 Corpo'],
  ['cabelo', '💇 Cabelo'],
  ['roupa', '👕 Roupa'],
  ['extras', '🎩 Extras'],
];
/** Aba aberta: lembrada entre aberturas do editor (a tela é refeita a cada mudança). */
let editorTab: EditorTab = 'corpo';

/** Editor do personagem em abas (corpo, cabelo, roupa e extras), para caber sem rolar a tela. */
export function characterEditor(look: Appearance, onChange: (next: Appearance) => void): HTMLElement {
  const set = (patch: Partial<Appearance>) => onChange({ ...look, ...patch });
  const panel = (tab: EditorTab): Array<HTMLElement | false> => {
    switch (tab) {
      case 'corpo':
        return [
          choices('Molde', ['Feminino', 'Masculino'], BODIES.indexOf(look.body), (i) => set({ body: BODIES[i]! })),
          swatches('Pele', SKIN_COLORS.slice(0, LOOK_COUNTS.skin), SKIN_NAMES, look.skin, (i) => set({ skin: i })),
        ];
      case 'cabelo':
        return [
          choices('Cabelo', HAIR_STYLE_NAMES, look.hairStyle, (i) => set({ hairStyle: i })),
          swatches('Cor do cabelo', HAIR_COLORS, HAIR_COLOR_NAMES, look.hairColor, (i) => set({ hairColor: i })),
        ];
      case 'roupa':
        return [
          choices('Roupa', OUTFIT_STYLE_NAMES, look.outfitStyle, (i) => set({ outfitStyle: i })),
          swatches('Cor da roupa', OUTFIT_COLORS, OUTFIT_COLOR_NAMES, look.outfitColor, (i) => set({ outfitColor: i })),
        ];
      default:
        return [
          choices('Chapéu', HAT_NAMES, look.hat, (i) => set({ hat: i })),
          look.hat > 0 && look.hat !== 6 && swatches('Cor do chapéu', OUTFIT_COLORS, OUTFIT_COLOR_NAMES, look.hatColor, (i) => set({ hatColor: i })),
          choices('Copo', DRINK_NAMES, look.drink, (i) => set({ drink: i })),
          choices('Petisco', SNACK_NAMES, look.snack, (i) => set({ snack: i })),
        ];
    }
  };
  const options = h('div', { class: 'char-options' }, ...panel(editorTab));
  const tabs = h(
    'div',
    { class: 'char-tabs', role: 'tablist', 'aria-label': 'Partes do personagem' },
    ...EDITOR_TABS.map(([id, label]) =>
      h(
        'button',
        {
          type: 'button',
          class: `char-tab${id === editorTab ? ' on' : ''}`,
          role: 'tab',
          'aria-selected': String(id === editorTab),
          onClick: (e: Event) => {
            editorTab = id;
            for (const b of tabs.querySelectorAll('.char-tab')) {
              b.classList.toggle('on', b === e.currentTarget);
              b.setAttribute('aria-selected', String(b === e.currentTarget));
            }
            options.replaceChildren(...panel(id).filter((n): n is HTMLElement => n !== false));
          },
        },
        label,
      ),
    ),
  );
  return h(
    'div',
    { class: 'char-editor' },
    h(
      'div',
      { class: 'char-preview' },
      characterCanvas(look, 150),
      h(
        'button',
        { type: 'button', class: 'mini', onClick: () => onChange(randomAppearance()) },
        '🎲 Sortear',
      ),
    ),
    h('div', { class: 'char-side' }, tabs, options),
  );
}
