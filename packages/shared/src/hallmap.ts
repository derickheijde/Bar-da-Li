/**
 * Mapa do salão para andar: tamanho, obstáculos e achar caminho. Fica no pacote compartilhado
 * porque o servidor confere os passos (colisão e velocidade) e o cliente usa o mesmo mapa para
 * andar e desviar. As medidas seguem o desenho do salão (planta vista de cima, 800×640).
 */

export const HALL_W = 800;
export const HALL_H = 640;

/** Centro de cada mesa do salão (a mesma ordem das mesas 1 a 5). */
export const HALL_TABLE_CENTERS: ReadonlyArray<readonly [number, number]> = [
  [190, 300],
  [610, 300],
  [400, 400],
  [190, 520],
  [610, 520],
];

/** Onde quem chega ao salão aparece (perto da entrada), na ordem de chegada. */
export const HALL_SPAWNS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 320, y: 505 },
  { x: 390, y: 535 },
  { x: 460, y: 505 },
  { x: 492, y: 548 },
  { x: 300, y: 560 },
  { x: 400, y: 575 },
  { x: 350, y: 575 },
  { x: 450, y: 575 },
  { x: 500, y: 600 },
  { x: 330, y: 200 },
  { x: 380, y: 200 },
  { x: 430, y: 200 },
];

/** Raio do corpo de quem anda e velocidade máxima (px por segundo). */
export const HALL_WALK_RADIUS = 10;
export const HALL_SPEED = 150;

export interface HallRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Tudo em que não se pode esbarrar: mesas com cadeiras, balcão, banquetas, banheiro, plantas… */
export const HALL_OBSTACLES: ReadonlyArray<HallRect> = [
  { x: 0, y: 0, w: 190, h: 164 }, // banheiro (porta fechada para quem anda)
  { x: 216, y: 44, w: 114, h: 76 }, // cavalete do cardápio
  { x: 336, y: 18, w: 316, h: 96 }, // prateleira, geladeira e balcão
  { x: 372, y: 118, w: 32, h: 32 }, // banquetas
  { x: 454, y: 118, w: 32, h: 32 },
  { x: 536, y: 118, w: 32, h: 32 },
  { x: 728, y: 146, w: 50, h: 50 }, // lixeira
  { x: 20, y: 190, w: 54, h: 52 }, // planta
  { x: 734, y: 574, w: 52, h: 52 }, // planta
  { x: 28, y: 550, w: 80, h: 60 }, // caixote de garrafas
  ...HALL_TABLE_CENTERS.map(([cx, cy]) => ({ x: cx - 90, y: cy - 76, w: 180, h: 152 })), // mesa + 6 cadeiras
];

/** Limites do chão (parede de cima, laterais e a linha da porta). */
const FLOOR = { x0: 22, y0: 26, x1: 778, y1: 616 };

/** Dá para ficar em (x, y) com o corpo de raio `r`? */
export function hallWalkable(x: number, y: number, r = HALL_WALK_RADIUS): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (x < FLOOR.x0 + r || x > FLOOR.x1 - r || y < FLOOR.y0 + r || y > FLOOR.y1 - r) return false;
  for (const o of HALL_OBSTACLES) {
    if (x > o.x - r && x < o.x + o.w + r && y > o.y - r && y < o.y + o.h + r) return false;
  }
  return true;
}

/** Anda de (x, y) até (nx, ny): se bater, desliza pelo eixo livre. */
export function hallSlide(x: number, y: number, nx: number, ny: number): { x: number; y: number } {
  if (hallWalkable(nx, ny)) return { x: nx, y: ny };
  if (hallWalkable(nx, y)) return { x: nx, y };
  if (hallWalkable(x, ny)) return { x, y: ny };
  return { x, y };
}

const CELL = 10;
const COLS = Math.ceil(HALL_W / CELL);
const ROWS = Math.ceil(HALL_H / CELL);

let grid: Uint8Array | null = null;
function walkGrid(): Uint8Array {
  if (grid) return grid;
  const g = new Uint8Array(COLS * ROWS);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) g[r * COLS + c] = hallWalkable(c * CELL + CELL / 2, r * CELL + CELL / 2) ? 1 : 0;
  grid = g;
  return g;
}

const cellOf = (v: number, n: number): number => Math.max(0, Math.min(n - 1, Math.floor(v / CELL)));

/** Ponto livre mais perto de (x, y) (ele mesmo, se já estiver livre). */
export function hallNearestWalkable(x: number, y: number): { x: number; y: number } | null {
  if (hallWalkable(x, y)) return { x, y };
  const g = walkGrid();
  const c0 = cellOf(x, COLS);
  const r0 = cellOf(y, ROWS);
  for (let d = 1; d < 40; d++) {
    let best: { x: number; y: number; dist: number } | null = null;
    for (let r = r0 - d; r <= r0 + d; r++) {
      for (let c = c0 - d; c <= c0 + d; c++) {
        if (Math.max(Math.abs(r - r0), Math.abs(c - c0)) !== d) continue;
        if (r < 0 || c < 0 || r >= ROWS || c >= COLS || !g[r * COLS + c]) continue;
        const px = c * CELL + CELL / 2;
        const py = r * CELL + CELL / 2;
        const dist = Math.hypot(px - x, py - y);
        if (!best || dist < best.dist) best = { x: px, y: py, dist };
      }
    }
    if (best) return { x: best.x, y: best.y };
  }
  return null;
}

/**
 * Caminho de (x0, y0) até (x1, y1) desviando dos obstáculos (A* em grade de 10 px).
 * Devolve os pontos a seguir (sem o de partida), ou null se não houver caminho.
 */
export function hallPath(x0: number, y0: number, x1: number, y1: number): Array<{ x: number; y: number }> | null {
  const goal = hallNearestWalkable(x1, y1);
  const start = hallNearestWalkable(x0, y0);
  if (!goal || !start) return null;
  const g = walkGrid();
  const sc = cellOf(start.x, COLS);
  const sr = cellOf(start.y, ROWS);
  const gc = cellOf(goal.x, COLS);
  const gr = cellOf(goal.y, ROWS);
  const idx = (r: number, c: number) => r * COLS + c;
  // O ponto de chegada e o de partida podem cair numa célula "bloqueada" por arredondamento: libera.
  const open = (r: number, c: number) => g[idx(r, c)] === 1 || (r === gr && c === gc) || (r === sr && c === sc);

  const dist = new Float32Array(COLS * ROWS).fill(Infinity);
  const prev = new Int32Array(COLS * ROWS).fill(-1);
  const heap: Array<[number, number]> = []; // [prioridade, índice]
  const push = (p: number, i: number) => {
    heap.push([p, i]);
    let k = heap.length - 1;
    while (k > 0) {
      const parent = (k - 1) >> 1;
      if (heap[parent]![0] <= heap[k]![0]) break;
      [heap[parent], heap[k]] = [heap[k]!, heap[parent]!];
      k = parent;
    }
  };
  const pop = (): number => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1;
        const r = l + 1;
        let m = k;
        if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l;
        if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k]!, heap[m]!];
        k = m;
      }
    }
    return top[1];
  };

  const si = idx(sr, sc);
  const gi = idx(gr, gc);
  dist[si] = 0;
  push(0, si);
  while (heap.length > 0) {
    const cur = pop();
    if (cur === gi) break;
    const cr = Math.floor(cur / COLS);
    const cc = cur % COLS;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = cr + dr;
        const nc = cc + dc;
        if (nr < 0 || nc < 0 || nr >= ROWS || nc >= COLS || !open(nr, nc)) continue;
        // Diagonal só se os dois lados estiverem livres (não corta quina).
        if (dr !== 0 && dc !== 0 && (!open(cr + dr, cc) || !open(cr, cc + dc))) continue;
        const step = dr !== 0 && dc !== 0 ? 1.414 : 1;
        const nd = dist[cur]! + step;
        const ni = idx(nr, nc);
        if (nd < dist[ni]!) {
          dist[ni] = nd;
          prev[ni] = cur;
          push(nd + Math.hypot(gr - nr, gc - nc), ni);
        }
      }
    }
  }
  if (!Number.isFinite(dist[gi]!)) return null;

  const cells: Array<{ x: number; y: number }> = [];
  for (let i = gi; i !== si && i !== -1; i = prev[i]!) cells.push({ x: (i % COLS) * CELL + CELL / 2, y: Math.floor(i / COLS) * CELL + CELL / 2 });
  cells.reverse();
  cells.push({ x: goal.x, y: goal.y });

  // Alisa: pula pontos quando dá para ir em linha reta.
  const clear = (a: { x: number; y: number }, b: { x: number; y: number }): boolean => {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4);
    for (let i = 1; i <= n; i++) if (!hallWalkable(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n)) return false;
    return true;
  };
  const out: Array<{ x: number; y: number }> = [];
  let from = { x: start.x, y: start.y };
  let i = 0;
  while (i < cells.length) {
    let j = cells.length - 1;
    while (j > i && !clear(from, cells[j]!)) j--;
    out.push(cells[j]!);
    from = cells[j]!;
    i = j + 1;
  }
  return out;
}
