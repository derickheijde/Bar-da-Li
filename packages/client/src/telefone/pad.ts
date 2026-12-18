import { TEL_CANVAS_H, TEL_CANVAS_W, TEL_MAX_FILLS, TEL_MAX_POINTS, TEL_MAX_POINTS_PER_STROKE, TEL_MAX_STROKES } from '@boteco/shared';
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

/** Tolerância da lata de tinta (diferença máxima por canal), para pegar as bordas suavizadas do traço. */
const FILL_TOLERANCE = 48;

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Lata de tinta, como no Paint: pinta a área contínua de cor parecida com a do ponto clicado. */
export function floodFill(ctx: CanvasRenderingContext2D, sx: number, sy: number, color: string): void {
  const W = TEL_CANVAS_W;
  const H = TEL_CANVAS_H;
  const x0 = Math.max(0, Math.min(W - 1, Math.round(sx)));
  const y0 = Math.max(0, Math.min(H - 1, Math.round(sy)));
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  const i0 = (y0 * W + x0) * 4;
  const tr = d[i0]!;
  const tg = d[i0 + 1]!;
  const tb = d[i0 + 2]!;
  const [fr, fg, fb] = hexToRgb(color);
  const match = (i: number): boolean =>
    Math.abs(d[i]! - tr) <= FILL_TOLERANCE && Math.abs(d[i + 1]! - tg) <= FILL_TOLERANCE && Math.abs(d[i + 2]! - tb) <= FILL_TOLERANCE;
  const seen = new Uint8Array(W * H);
  const stack: number[] = [x0, y0];
  while (stack.length) {
    const y = stack.pop()!;
    let x = stack.pop()!;
    // vai até a ponta esquerda da linha
    while (x > 0 && !seen[y * W + x - 1] && match(((y * W + x - 1) << 2))) x--;
    let up = false;
    let down = false;
    while (x < W && !seen[y * W + x] && match((y * W + x) << 2)) {
      const idx = y * W + x;
      seen[idx] = 1;
      const i = idx << 2;
      d[i] = fr;
      d[i + 1] = fg;
      d[i + 2] = fb;
      d[i + 3] = 255;
      if (y > 0) {
        const ok = !seen[idx - W] && match((idx - W) << 2);
        if (ok && !up) stack.push(x, y - 1);
        up = ok;
      }
      if (y < H - 1) {
        const ok = !seen[idx + W] && match((idx + W) << 2);
        if (ok && !down) stack.push(x, y + 1);
        down = ok;
      }
      x++;
    }
  }
  ctx.putImageData(img, 0, 0);
}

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
  if (s.k === 'b' && s.p.length === 2) {
    floodFill(ctx, s.p[0]!, s.p[1]!, color);
    return;
  }
  if (s.k && s.p.length === 4) {
    const x = Math.min(s.p[0]!, s.p[2]!);
    const y = Math.min(s.p[1]!, s.p[3]!);
    const w = Math.abs(s.p[2]! - s.p[0]!);
    const hgt = Math.abs(s.p[3]! - s.p[1]!);
    ctx.beginPath();
    if (s.k === 'e') ctx.ellipse(x + w / 2, y + hgt / 2, w / 2, hgt / 2, 0, 0, Math.PI * 2);
    else ctx.rect(x, y, w, hgt);
    if (s.f === 1) ctx.fill();
    else ctx.stroke();
    return;
  }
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

/** Ferramentas: pincel e formas (retângulo, quadrado, elipse, círculo). */
export type PadTool = 'brush' | 'bucket' | 'rect' | 'square' | 'ellipse' | 'circle';
export const SHAPE_TOOLS: readonly PadTool[] = ['rect', 'square', 'ellipse', 'circle'];

interface Pending {
  tool: Exclude<PadTool, 'brush' | 'bucket'>;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
const HANDLE_CURSORS: Record<Handle, string> = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };

/** Ferramentas e traços do quadro de desenho. Fica fora do render() para o desenho não sumir. */
const pad = {
  stage: null as HTMLElement | null,
  canvas: null as HTMLCanvasElement | null,
  ring: null as HTMLElement | null,
  /** Desenho já fixado (traços, formas e latas), guardado pronto para o quadro não refazer tudo a cada movimento. */
  base: null as HTMLCanvasElement | null,
  strokes: [] as TelStroke[],
  current: null as TelStroke | null,
  pending: null as Pending | null,
  /** Interação com a forma pendente em andamento. */
  drag: null as null | { mode: 'create' | 'move' | 'resize'; handle?: Handle; sx: number; sy: number; orig: Pending },
  tool: 'brush' as PadTool,
  color: 0,
  width: 1,
  fill: false,
  totalPoints: 0,
  pointerId: null as number | null,
  limitHit: false,
  onEnd: null as null | (() => void),
};

const isLocked = (t: PadTool): boolean => t === 'square' || t === 'circle';
const kindOf = (t: PadTool): 'r' | 'e' => (t === 'ellipse' || t === 'circle' ? 'e' : 'r');

function pendingStroke(): TelStroke | null {
  const q = pad.pending;
  if (!q) return null;
  return { c: pad.color, w: pad.width, p: [q.x0, q.y0, q.x1, q.y1].map((n) => Math.round(n)), k: kindOf(q.tool), f: pad.fill ? 1 : 0 };
}

/** O que será enviado: os traços prontos mais a forma ainda em edição. */
export function padStrokes(): TelStroke[] {
  const out = pad.strokes.map((s) => ({ ...s, p: [...s.p] }));
  const ps = pendingStroke();
  if (ps && (Math.abs(ps.p[2]! - ps.p[0]!) >= 4 || Math.abs(ps.p[3]! - ps.p[1]!) >= 4)) out.push(ps);
  return out;
}
export const padTool = (): { tool: PadTool; color: number; width: number; fill: boolean } => ({ tool: pad.tool, color: pad.color, width: pad.width, fill: pad.fill });
export const padIsStroking = (): boolean => pad.current !== null || pad.drag !== null;
export const padHasPending = (): boolean => pad.pending !== null;
export const padLimitHit = (): boolean => pad.limitHit;
export const padCount = (): number => pad.strokes.length + (pad.pending ? 1 : 0);
/** Chamado quando um traço ou uma ação de forma termina (o app refaz a tela). */
export function padOnStrokeEnd(fn: () => void): void {
  pad.onEnd = fn;
}

function baseCtx(): CanvasRenderingContext2D | null {
  if (!pad.base) {
    pad.base = document.createElement('canvas');
    pad.base.width = TEL_CANVAS_W;
    pad.base.height = TEL_CANVAS_H;
    rebuildBase();
  }
  return pad.base.getContext('2d');
}

/** Refaz o desenho fixado do zero (depois de desfazer ou limpar). */
function rebuildBase(): void {
  const b = pad.base?.getContext('2d');
  if (b) paintStrokes(b, pad.strokes);
}

/** Acrescenta um traço recém-fixado ao desenho guardado. */
function addToBase(s: TelStroke): void {
  const b = baseCtx();
  if (b) paintStroke(b, s);
}

function redraw(): void {
  const ctx = pad.canvas?.getContext('2d');
  const base = baseCtx();
  if (!ctx || !base) return;
  ctx.drawImage(pad.base!, 0, 0);
  if (pad.current) paintStroke(ctx, pad.current);
  const ps = pendingStroke();
  if (ps) paintStroke(ctx, ps);
  if (pad.pending) paintHandles(ctx, pad.pending);
}

const handleSize = (): number => {
  const r = pad.canvas?.getBoundingClientRect();
  return r && r.width > 0 ? (13 / r.width) * TEL_CANVAS_W : 13;
};

function handlePoints(q: Pending): Array<[Handle, number, number]> {
  const x0 = Math.min(q.x0, q.x1);
  const x1 = Math.max(q.x0, q.x1);
  const y0 = Math.min(q.y0, q.y1);
  const y1 = Math.max(q.y0, q.y1);
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  const all: Array<[Handle, number, number]> = [['nw', x0, y0], ['n', mx, y0], ['ne', x1, y0], ['e', x1, my], ['se', x1, y1], ['s', mx, y1], ['sw', x0, y1], ['w', x0, my]];
  return isLocked(q.tool) ? all.filter(([n]) => n.length === 2) : all;
}

/** Moldura tracejada e alças da forma em edição (só na tela; nunca vão no desenho enviado). */
function paintHandles(ctx: CanvasRenderingContext2D, q: Pending): void {
  const x = Math.min(q.x0, q.x1);
  const y = Math.min(q.y0, q.y1);
  const w = Math.abs(q.x1 - q.x0);
  const hh = Math.abs(q.y1 - q.y0);
  const hs = handleSize();
  ctx.save();
  ctx.lineWidth = Math.max(1.5, hs / 8);
  ctx.setLineDash([hs * 0.6, hs * 0.5]);
  ctx.strokeStyle = '#1f6feb';
  ctx.strokeRect(x, y, w, hh);
  ctx.setLineDash([]);
  ctx.fillStyle = '#ffffff';
  for (const [, px, py] of handlePoints(q)) {
    ctx.fillRect(px - hs / 2, py - hs / 2, hs, hs);
    ctx.strokeRect(px - hs / 2, py - hs / 2, hs, hs);
  }
  ctx.restore();
}

function hitHandle(q: Pending, x: number, y: number): Handle | null {
  const r = handleSize() * 1.15;
  for (const [name, px, py] of handlePoints(q)) if (Math.abs(x - px) <= r && Math.abs(y - py) <= r) return name;
  return null;
}

const insidePending = (q: Pending, x: number, y: number): boolean =>
  x >= Math.min(q.x0, q.x1) && x <= Math.max(q.x0, q.x1) && y >= Math.min(q.y0, q.y1) && y <= Math.max(q.y0, q.y1);

const clampX = (x: number): number => Math.max(0, Math.min(TEL_CANVAS_W, x));
const clampY = (y: number): number => Math.max(0, Math.min(TEL_CANVAS_H, y));

/** Quadrado/círculo: lados iguais, a partir do canto fixo (sx,sy) em direção a (x,y), sem sair do quadro. */
function squareFrom(sx: number, sy: number, x: number, y: number): [number, number] {
  const dirX = x >= sx ? 1 : -1;
  const dirY = y >= sy ? 1 : -1;
  const maxX = dirX > 0 ? TEL_CANVAS_W - sx : sx;
  const maxY = dirY > 0 ? TEL_CANVAS_H - sy : sy;
  const size = Math.min(Math.max(Math.abs(x - sx), Math.abs(y - sy)), maxX, maxY);
  return [sx + dirX * size, sy + dirY * size];
}

/** Aplica a forma pendente ao desenho (se for grande o bastante) e limpa a edição. */
export function padCommit(): void {
  const ps = pendingStroke();
  pad.pending = null;
  pad.drag = null;
  if (ps && (Math.abs(ps.p[2]! - ps.p[0]!) >= 4 || Math.abs(ps.p[3]! - ps.p[1]!) >= 4)) {
    if (pad.strokes.length >= TEL_MAX_STROKES || pad.totalPoints + 2 > TEL_MAX_POINTS) pad.limitHit = true;
    else {
      pad.strokes.push(ps);
      pad.totalPoints += 2;
      addToBase(ps);
    }
  }
  redraw();
}

const fillCount = (): number => pad.strokes.filter((s) => s.k === 'b').length;

export function padSetTool(t: PadTool): void {
  if (pad.pending) padCommit();
  pad.tool = t;
  updateRing();
}
export function padSetColor(c: number): void {
  pad.color = c;
  redraw();
  updateRing();
}
export function padSetWidth(w: number): void {
  pad.width = w;
  redraw();
  updateRing();
}
export function padSetFill(f: boolean): void {
  pad.fill = f;
  redraw();
}

export function padReset(): void {
  pad.strokes = [];
  pad.current = null;
  pad.pending = null;
  pad.drag = null;
  pad.totalPoints = 0;
  pad.pointerId = null;
  pad.limitHit = false;
  rebuildBase();
  redraw();
}

/** Desfazer: se há uma forma em edição, descarta ela; senão remove o último traço. */
export function padUndo(): void {
  if (pad.pending) pad.pending = null;
  else {
    const s = pad.strokes.pop();
    if (s) pad.totalPoints -= s.p.length / 2;
  }
  pad.limitHit = false;
  rebuildBase();
  redraw();
}

export function padClear(): void {
  padReset();
}

function point(e: PointerEvent, c: HTMLCanvasElement): [number, number] {
  const r = c.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width) * TEL_CANVAS_W;
  const y = ((e.clientY - r.top) / r.height) * TEL_CANVAS_H;
  return [clampX(Math.round(x)), clampY(Math.round(y))];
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
  addToBase(pad.current);
  pad.current = null;
  pad.pointerId = null;
  redraw();
  pad.onEnd?.();
}

/** Anel que acompanha o mouse/dedo e mostra onde e com que espessura vai pintar. */
function updateRing(pos?: { x: number; y: number } | null): void {
  const ring = pad.ring;
  const c = pad.canvas;
  if (!ring || !c) return;
  if (pos === null) {
    ring.style.display = 'none';
    return;
  }
  if (pos) {
    ring.dataset['x'] = String(pos.x);
    ring.dataset['y'] = String(pos.y);
  }
  if (ring.dataset['x'] === undefined) return;
  const r = c.getBoundingClientRect();
  const scale = r.width / TEL_CANVAS_W;
  const dia = pad.tool === 'bucket' ? 14 : Math.max(8, (TEL_WIDTHS[pad.width] ?? 10) * scale);
  ring.style.display = 'block';
  ring.style.width = ring.style.height = `${dia}px`;
  ring.style.left = `${Number(ring.dataset['x']) * scale}px`;
  ring.style.top = `${Number(ring.dataset['y']) * scale}px`;
  ring.classList.toggle('eraser', pad.color === ERASER);
  ring.classList.toggle('shape', pad.tool !== 'brush');
  const tint = ring.firstElementChild as HTMLElement | null;
  if (tint) tint.style.background = pad.color === ERASER ? 'transparent' : (TEL_PALETTE[pad.color] ?? '#000');
}

function setCursorFor(c: HTMLCanvasElement, x: number, y: number): boolean {
  // Devolve true se o cursor é de edição da forma (e o anel deve ficar escondido).
  const q = pad.pending;
  if (pad.tool === 'brush' || pad.tool === 'bucket' || !q) {
    c.style.cursor = 'none';
    return false;
  }
  const hnd = hitHandle(q, x, y);
  if (hnd) {
    c.style.cursor = HANDLE_CURSORS[hnd];
    return true;
  }
  if (insidePending(q, x, y)) {
    c.style.cursor = 'move';
    return true;
  }
  c.style.cursor = 'none';
  return false;
}

/** Aplica o arrasto atual à forma pendente. */
function applyDrag(x: number, y: number): void {
  const d = pad.drag;
  const q = pad.pending;
  if (!d || !q) return;
  const lock = isLocked(q.tool);
  if (d.mode === 'create') {
    q.x0 = d.sx;
    q.y0 = d.sy;
    [q.x1, q.y1] = lock ? squareFrom(d.sx, d.sy, x, y) : [x, y];
  } else if (d.mode === 'move') {
    const o = d.orig;
    const w = Math.abs(o.x1 - o.x0);
    const hh = Math.abs(o.y1 - o.y0);
    const minX = Math.min(o.x0, o.x1);
    const minY = Math.min(o.y0, o.y1);
    const nx = Math.max(0, Math.min(TEL_CANVAS_W - w, minX + (x - d.sx)));
    const ny = Math.max(0, Math.min(TEL_CANVAS_H - hh, minY + (y - d.sy)));
    q.x0 = nx;
    q.y0 = ny;
    q.x1 = nx + w;
    q.y1 = ny + hh;
  } else if (d.mode === 'resize' && d.handle) {
    const o = d.orig;
    let x0 = Math.min(o.x0, o.x1);
    let x1 = Math.max(o.x0, o.x1);
    let y0 = Math.min(o.y0, o.y1);
    let y1 = Math.max(o.y0, o.y1);
    const hnd = d.handle;
    if (lock) {
      // alça de canto: o canto oposto fica parado e a forma continua quadrada
      const fx = hnd.includes('w') ? x1 : x0;
      const fy = hnd.includes('n') ? y1 : y0;
      const [nx, ny] = squareFrom(fx, fy, x, y);
      q.x0 = fx;
      q.y0 = fy;
      q.x1 = nx;
      q.y1 = ny;
      return;
    }
    if (hnd.includes('w')) x0 = x;
    if (hnd.includes('e')) x1 = x;
    if (hnd.includes('n')) y0 = y;
    if (hnd.includes('s')) y1 = y;
    q.x0 = x0;
    q.x1 = x1;
    q.y0 = y0;
    q.y1 = y1;
  }
}

function shapeDown(c: HTMLCanvasElement, e: PointerEvent, x: number, y: number): void {
  const q = pad.pending;
  if (q) {
    const hnd = hitHandle(q, x, y);
    if (hnd) {
      pad.drag = { mode: 'resize', handle: hnd, sx: x, sy: y, orig: { ...q } };
    } else if (insidePending(q, x, y)) {
      pad.drag = { mode: 'move', sx: x, sy: y, orig: { ...q } };
    } else {
      padCommit(); // clicou fora: aplica a forma e começa outra (como no Paint)
    }
  }
  if (!pad.drag) {
    if (pad.strokes.length >= TEL_MAX_STROKES || pad.totalPoints + 2 > TEL_MAX_POINTS) {
      pad.limitHit = true;
      return;
    }
    pad.pending = { tool: pad.tool as Exclude<PadTool, 'brush' | 'bucket'>, x0: x, y0: y, x1: x, y1: y };
    pad.drag = { mode: 'create', sx: x, sy: y, orig: { ...pad.pending } };
  }
  pad.pointerId = e.pointerId;
  try {
    c.setPointerCapture(e.pointerId);
  } catch {
    /* sem captura */
  }
  redraw();
}

function shapeUp(): void {
  const q = pad.pending;
  pad.drag = null;
  pad.pointerId = null;
  if (q && Math.abs(q.x1 - q.x0) < 4 && Math.abs(q.y1 - q.y0) < 4) pad.pending = null; // clique sem arrastar: não cria forma
  redraw();
  pad.onEnd?.();
}

/** O quadro com o anel indicador (um só elemento, reaproveitado entre telas). */
export function padCanvas(): HTMLElement {
  if (pad.stage) return pad.stage;
  const c = h('canvas', { class: 'tel-pad', width: TEL_CANVAS_W, height: TEL_CANVAS_H, role: 'img', 'aria-label': 'Quadro de desenho' });
  c.style.touchAction = 'none';
  c.style.cursor = 'none';
  const ring = h('div', { class: 'tel-ring', 'aria-hidden': 'true' }, h('i', {}));
  ring.style.display = 'none';
  const stage = h('div', { class: 'tel-stage' }, c, ring);
  pad.canvas = c;
  pad.ring = ring;

  c.addEventListener('pointerdown', (e) => {
    if (pad.pointerId !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    const [x, y] = point(e, c);
    if (pad.tool === 'bucket') {
      if (pad.pending) padCommit();
      if (pad.strokes.length >= TEL_MAX_STROKES || fillCount() >= TEL_MAX_FILLS) {
        pad.limitHit = true;
      } else {
        const st: TelStroke = { c: pad.color, w: 0, p: [x, y], k: 'b' };
        pad.strokes.push(st);
        pad.totalPoints++;
        addToBase(st);
      }
      redraw();
      pad.onEnd?.();
      return;
    }
    if (pad.tool !== 'brush') {
      shapeDown(c, e, x, y);
      updateRing({ x, y });
      return;
    }
    if (pad.pending) padCommit();
    if (!begin(x, y)) return;
    pad.pointerId = e.pointerId;
    try {
      c.setPointerCapture(e.pointerId);
    } catch {
      /* sem captura */
    }
    updateRing({ x, y });
    redraw();
  });

  c.addEventListener('pointermove', (e) => {
    const [x, y] = point(e, c);
    if (pad.pointerId === null) {
      // só passando o mouse: mostra o anel (ou o cursor de edição da forma)
      const editing = setCursorFor(c, x, y);
      updateRing(editing ? null : { x, y });
      return;
    }
    if (e.pointerId !== pad.pointerId) return;
    e.preventDefault();
    updateRing(pad.drag ? null : { x, y });
    if (pad.drag) {
      applyDrag(x, y);
      redraw();
      return;
    }
    if (!pad.current) return;
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    for (const ev of events.length ? events : [e]) {
      const [px, py] = point(ev, c);
      const cur = pad.current;
      if (!cur) return;
      const p = cur.p;
      const dx = px - p[p.length - 2]!;
      const dy = py - p[p.length - 1]!;
      if (dx * dx + dy * dy < 4) continue; // ignora tremidinhas de menos de 2 unidades
      if (pad.totalPoints >= TEL_MAX_POINTS) {
        pad.limitHit = true;
        commit();
        return;
      }
      p.push(px, py);
      pad.totalPoints++;
      if (p.length / 2 >= TEL_MAX_POINTS_PER_STROKE) {
        // traço muito longo: fecha e continua num novo a partir do mesmo ponto
        pad.strokes.push(cur);
        addToBase(cur);
        pad.current = null;
        if (pad.strokes.length >= TEL_MAX_STROKES || !begin(px, py)) {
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
    if (pad.drag) shapeUp();
    else commit();
  };
  c.addEventListener('pointerup', end);
  c.addEventListener('pointercancel', end);
  c.addEventListener('pointerleave', () => {
    if (pad.pointerId === null) updateRing(null);
  });
  c.addEventListener('pointerenter', (e) => {
    const [x, y] = point(e, c);
    if (pad.pointerId === null) updateRing(setCursorFor(c, x, y) ? null : { x, y });
  });
  pad.stage = stage;
  redraw();
  return stage;
}
