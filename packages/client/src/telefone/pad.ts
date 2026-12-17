import { TEL_CANVAS_H, TEL_CANVAS_W, TEL_MAX_POINTS, TEL_MAX_POINTS_PER_STROKE, TEL_MAX_STROKES } from '@boteco/shared';
import type { TelStroke } from '@boteco/shared';
import { h } from '../dom.ts';

/** 16 cores; a última (branco) é a borracha. */
export const TEL_PALETTE: readonly string[] = [
  '#1b1b1b', '#6b6b6b', '#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#16a085', '#2980b9',
  '#8e44ad', '#e84393', '#8d5a2b', '#f5cba7', '#145a32', '#1a237e', '#bdc3c7', '#ffffff',
];
export const ERASER = 15;
/** Espessuras (em unidades do quadro de 1000 de largura). */
export const TEL_WIDTHS: readonly number[] = [4, 10, 20, 40];
export const TEL_COLOR_NAMES: readonly string[] = [
  'Preto', 'Cinza escuro', 'Vermelho', 'Laranja', 'Amarelo', 'Verde', 'Verde-água', 'Azul',
  'Roxo', 'Rosa', 'Marrom', 'Cor de pele', 'Verde escuro', 'Azul marinho', 'Cinza claro', 'Borracha (branco)',
];

/** Pinta um desenho num contexto 2D (fundo branco). */
export function paintStrokes(ctx: CanvasRenderingContext2D, strokes: readonly TelStroke[]): void {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, TEL_CANVAS_W, TEL_CANVAS_H);
  for (const s of strokes) paintStroke(ctx, s);
}

function paintStroke(ctx: CanvasRenderingContext2D, s: TelStroke): void {
  const color = TEL_PALETTE[s.c] ?? '#000';
  const width = TEL_WIDTHS[s.w] ?? 10;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (s.p.length === 2) {
    ctx.beginPath();
    ctx.arc(s.p[0]!, s.p[1]!, width / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(s.p[0]!, s.p[1]!);
  for (let i = 2; i < s.p.length; i += 2) ctx.lineTo(s.p[i]!, s.p[i + 1]!);
  ctx.stroke();
}

/** Canvas só para mostrar (pista ou álbum). */
export function drawingCanvas(strokes: readonly TelStroke[], cls = 'tel-canvas'): HTMLCanvasElement {
  const c = h('canvas', { class: cls, width: TEL_CANVAS_W, height: TEL_CANVAS_H, role: 'img', 'aria-label': 'Desenho' });
  const ctx = c.getContext('2d');
  if (ctx) paintStrokes(ctx, strokes);
  return c;
}

/** Ferramentas e traços do quadro de desenho. Fica fora do render() para o desenho não sumir. */
const pad = {
  canvas: null as HTMLCanvasElement | null,
  strokes: [] as TelStroke[],
  current: null as TelStroke | null,
  color: 0,
  width: 1,
  totalPoints: 0,
  pointerId: null as number | null,
  limitHit: false,
  onEnd: null as null | (() => void),
};

export const padStrokes = (): TelStroke[] => pad.strokes.map((s) => ({ c: s.c, w: s.w, p: [...s.p] }));
export const padTool = (): { color: number; width: number } => ({ color: pad.color, width: pad.width });
export const padIsStroking = (): boolean => pad.current !== null;
export const padLimitHit = (): boolean => pad.limitHit;
export const padCount = (): number => pad.strokes.length;
export function padSetColor(c: number): void {
  pad.color = c;
}
export function padSetWidth(w: number): void {
  pad.width = w;
}
/** Chamado quando um traço termina (o app refaz a tela que ficou pendente). */
export function padOnStrokeEnd(fn: () => void): void {
  pad.onEnd = fn;
}

function redraw(): void {
  const ctx = pad.canvas?.getContext('2d');
  if (ctx) paintStrokes(ctx, pad.current ? [...pad.strokes, pad.current] : pad.strokes);
}

export function padReset(): void {
  pad.strokes = [];
  pad.current = null;
  pad.totalPoints = 0;
  pad.pointerId = null;
  pad.limitHit = false;
  redraw();
}

export function padUndo(): void {
  const s = pad.strokes.pop();
  if (s) pad.totalPoints -= s.p.length / 2;
  pad.limitHit = false;
  redraw();
}

export function padClear(): void {
  padReset();
}

function point(e: PointerEvent, c: HTMLCanvasElement): [number, number] {
  const r = c.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width) * TEL_CANVAS_W;
  const y = ((e.clientY - r.top) / r.height) * TEL_CANVAS_H;
  return [Math.max(0, Math.min(TEL_CANVAS_W, Math.round(x))), Math.max(0, Math.min(TEL_CANVAS_H, Math.round(y)))];
}

function begin(x: number, y: number): boolean {
  if (pad.strokes.length >= TEL_MAX_STROKES || pad.totalPoints >= TEL_MAX_POINTS) {
    pad.limitHit = true;
    return false;
  }
  pad.current = { c: pad.color, w: pad.width, p: [x, y] };
  pad.totalPoints++;
  return true;
}

function commit(): void {
  if (!pad.current) return;
  pad.strokes.push(pad.current);
  pad.current = null;
  pad.pointerId = null;
  redraw();
  pad.onEnd?.();
}

/** O quadro (um só canvas, reaproveitado entre telas). */
export function padCanvas(): HTMLCanvasElement {
  if (pad.canvas) return pad.canvas;
  const c = h('canvas', { class: 'tel-pad', width: TEL_CANVAS_W, height: TEL_CANVAS_H, role: 'img', 'aria-label': 'Quadro de desenho' });
  c.style.touchAction = 'none';
  c.addEventListener('pointerdown', (e) => {
    if (pad.pointerId !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    const [x, y] = point(e, c);
    if (!begin(x, y)) return;
    pad.pointerId = e.pointerId;
    try {
      c.setPointerCapture(e.pointerId);
    } catch {
      /* sem captura */
    }
    redraw();
  });
  c.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pad.pointerId || !pad.current) return;
    e.preventDefault();
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    for (const ev of events.length ? events : [e]) {
      const [x, y] = point(ev, c);
      const cur = pad.current;
      if (!cur) return;
      const p = cur.p;
      const dx = x - p[p.length - 2]!;
      const dy = y - p[p.length - 1]!;
      if (dx * dx + dy * dy < 4) continue; // ignora tremidinhas de menos de 2 unidades
      if (pad.totalPoints >= TEL_MAX_POINTS) {
        pad.limitHit = true;
        commit();
        return;
      }
      p.push(x, y);
      pad.totalPoints++;
      if (p.length / 2 >= TEL_MAX_POINTS_PER_STROKE) {
        // traço muito longo: fecha e continua num novo a partir do mesmo ponto
        pad.strokes.push(cur);
        pad.current = null;
        if (pad.strokes.length >= TEL_MAX_STROKES || !begin(x, y)) {
          pad.limitHit = true;
          pad.pointerId = null;
          redraw();
          pad.onEnd?.();
          return;
        }
      }
    }
    redraw();
  });
  const end = (e: PointerEvent): void => {
    if (e.pointerId !== pad.pointerId) return;
    commit();
  };
  c.addEventListener('pointerup', end);
  c.addEventListener('pointercancel', end);
  pad.canvas = c;
  redraw();
  return c;
}
