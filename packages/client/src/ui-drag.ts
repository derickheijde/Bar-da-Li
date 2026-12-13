/**
 * Deixa um elemento fixo na tela "flutuante": dá para segurar (mouse ou toque) e arrastar para qualquer canto.
 * A posição fica salva neste navegador e é mantida dentro da tela (também quando a janela muda de tamanho).
 */
const KEY = 'boteco:pos:';
const THRESHOLD = 5; // px: abaixo disso é um clique normal, não um arrasto
const KEEP = 44; // pedaço mínimo que sempre fica à vista

interface Opts {
  /** Nome para guardar a posição. */
  key: string;
  /** Onde se pega para arrastar (padrão: o próprio elemento). */
  handle?: HTMLElement;
  /** Cliques em quem casar com este seletor não iniciam arrasto (botões, campos…). */
  ignore?: string;
}

export function clampPos(x: number, y: number, w: number, h: number, vw: number, vh: number): { x: number; y: number } {
  const maxX = Math.max(0, vw - Math.min(w, KEEP));
  const maxY = Math.max(0, vh - Math.min(h, KEEP));
  return { x: Math.min(Math.max(0, x), maxX), y: Math.min(Math.max(0, y), maxY) };
}

function load(key: string): { x: number; y: number } | null {
  try {
    const raw = localStorage.getItem(KEY + key);
    if (!raw) return null;
    const v = JSON.parse(raw) as { x?: unknown; y?: unknown };
    return typeof v.x === 'number' && typeof v.y === 'number' ? { x: v.x, y: v.y } : null;
  } catch {
    return null;
  }
}

function save(key: string, pos: { x: number; y: number }): void {
  try {
    localStorage.setItem(KEY + key, JSON.stringify(pos));
  } catch {
    /* sem armazenamento */
  }
}

function place(el: HTMLElement, x: number, y: number): void {
  el.style.left = `${Math.round(x)}px`;
  el.style.top = `${Math.round(y)}px`;
  el.style.right = 'auto';
  el.style.bottom = 'auto';
}

export function makeDraggable(el: HTMLElement, opts: Opts): void {
  const handle = opts.handle ?? el;
  handle.classList.add('drag-handle');
  const saved = load(opts.key);
  if (saved) place(el, saved.x, saved.y);

  const reclamp = (): void => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || !el.style.left) return; // escondido ou nunca movido
    const c = clampPos(r.left, r.top, r.width, r.height, window.innerWidth, window.innerHeight);
    if (Math.abs(c.x - r.left) > 0.5 || Math.abs(c.y - r.top) > 0.5) place(el, c.x, c.y);
  };
  window.addEventListener('resize', reclamp);

  let moved = false;
  // Depois de um arrasto, o "click" que o navegador solta no fim não deve acionar o botão.
  el.addEventListener(
    'click',
    (e) => {
      if (moved) {
        e.stopPropagation();
        e.preventDefault();
        moved = false;
      }
    },
    true,
  );

  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (opts.ignore && (e.target as HTMLElement).closest(opts.ignore)) return;
    const r = el.getBoundingClientRect();
    const dx = e.clientX - r.left;
    const dy = e.clientY - r.top;
    const sx = e.clientX;
    const sy = e.clientY;
    let dragging = false;
    moved = false;
    const move = (ev: PointerEvent): void => {
      if (!dragging) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < THRESHOLD) return;
        dragging = true;
      }
      const c = clampPos(ev.clientX - dx, ev.clientY - dy, r.width, r.height, window.innerWidth, window.innerHeight);
      place(el, c.x, c.y);
      ev.preventDefault();
    };
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (dragging) {
        moved = true;
        const b = el.getBoundingClientRect();
        save(opts.key, { x: b.left, y: b.top });
        setTimeout(() => (moved = false), 0); // se nenhum click veio, não deixa a marca presa
      }
    };
    // Na janela (não no elemento): com o mouse rápido o ponteiro sai do elemento antes do 1º movimento.
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  });
}
