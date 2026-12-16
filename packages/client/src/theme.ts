/** Visual do bar: "classic" (boteco), "neon" (lounge) ou "cabare" (veludo, velas e dourado). A escolha fica salva neste navegador. */
export const THEMES = ['classic', 'neon', 'cabare'] as const;
export type Theme = (typeof THEMES)[number];

const KEY = 'boteco:theme';
const listeners = new Set<(t: Theme) => void>();

export function isTheme(v: unknown): v is Theme {
  return typeof v === 'string' && (THEMES as readonly string[]).includes(v);
}

function load(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    if (isTheme(v)) return v;
  } catch {
    /* sem armazenamento */
  }
  return 'classic';
}

let current: Theme = load();

function apply(): void {
  if (typeof document !== 'undefined') document.documentElement.dataset.theme = current;
}
apply();

export function currentTheme(): Theme {
  return current;
}

export function setTheme(t: Theme): void {
  if (t === current) return;
  current = t;
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* sem armazenamento */
  }
  apply();
  for (const f of [...listeners]) f(t);
}

/** Passa para o próximo visual da lista (e volta ao primeiro depois do último). */
export function toggleTheme(): Theme {
  setTheme(THEMES[(THEMES.indexOf(current) + 1) % THEMES.length]!);
  return current;
}

/** Avisa quando o visual muda; devolve a função para parar de ouvir. */
export function onThemeChange(f: (t: Theme) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}
