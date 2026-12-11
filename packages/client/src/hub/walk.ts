import { HALL_SPEED, hallPath, hallSlide } from '@boteco/shared';

/** Quem anda: posição, para onde olha e o caminho que ainda falta (toque no chão). */
export interface Walker {
  x: number;
  y: number;
  fx: number;
  fy: number;
  moving: boolean;
  path: Array<{ x: number; y: number }>;
}

export function newWalker(x: number, y: number, fx = 0, fy = 1): Walker {
  return { x, y, fx, fy, moving: false, path: [] };
}

/** Teclas de direção (setas e WASD) → vetor de movimento (0 se nenhuma). */
export function keysToVector(keys: ReadonlySet<string>): { dx: number; dy: number } {
  const dx = (keys.has('ArrowRight') || keys.has('d') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('a') ? 1 : 0);
  const dy = (keys.has('ArrowDown') || keys.has('s') ? 1 : 0) - (keys.has('ArrowUp') || keys.has('w') ? 1 : 0);
  return { dx, dy };
}

/** Manda o boneco ir até (x, y) desviando dos móveis. */
export function walkTo(w: Walker, x: number, y: number): boolean {
  const path = hallPath(w.x, w.y, x, y);
  w.path = path ?? [];
  return path !== null && path.length > 0;
}

/** Avança `dt` segundos: teclado tem prioridade sobre o caminho. Colide como o servidor. */
export function stepWalker(w: Walker, dt: number, input: { dx: number; dy: number }): void {
  const step = HALL_SPEED * Math.min(dt, 0.1);
  let tx = w.x;
  let ty = w.y;
  if (input.dx !== 0 || input.dy !== 0) {
    w.path = [];
    const len = Math.hypot(input.dx, input.dy);
    tx = w.x + (input.dx / len) * step;
    ty = w.y + (input.dy / len) * step;
  } else if (w.path.length > 0) {
    const goal = w.path[0]!;
    const dist = Math.hypot(goal.x - w.x, goal.y - w.y);
    if (dist <= step) {
      tx = goal.x;
      ty = goal.y;
      w.path.shift();
    } else {
      tx = w.x + ((goal.x - w.x) / dist) * step;
      ty = w.y + ((goal.y - w.y) / dist) * step;
    }
  }
  const next = hallSlide(w.x, w.y, tx, ty);
  const moved = Math.hypot(next.x - w.x, next.y - w.y);
  w.moving = moved > 0.01;
  if (w.moving) {
    w.fx = (next.x - w.x) / moved;
    w.fy = (next.y - w.y) / moved;
  } else if (input.dx === 0 && input.dy === 0) {
    w.path = []; // travou numa quina sem teclado: desiste do caminho
  }
  w.x = next.x;
  w.y = next.y;
}

/** Aproxima (x, y) de um alvo a `speed` px/s (usado para os outros e para sentar/levantar). */
export function easeToward(cur: { x: number; y: number; fx: number; fy: number; moving: boolean }, tx: number, ty: number, speed: number, dt: number): void {
  const dist = Math.hypot(tx - cur.x, ty - cur.y);
  const step = speed * Math.min(dt, 0.1);
  if (dist <= 0.5) {
    cur.moving = false;
    return;
  }
  const k = dist <= step ? 1 : step / dist;
  cur.fx = (tx - cur.x) / dist;
  cur.fy = (ty - cur.y) / dist;
  cur.x += (tx - cur.x) * k;
  cur.y += (ty - cur.y) * k;
  cur.moving = dist > step || dist > 2;
}
