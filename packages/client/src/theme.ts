/** Visual do bar: "classic" (boteco) ou "neon" (lounge). A escolha fica salva neste navegador. */
export const THEMES = ['classic', 'neon'] as const;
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

export function toggleTheme(): Theme {
  setTheme(current === 'classic' ? 'neon' : 'classic');
  return current;
}

/** Avisa quando o visual muda; devolve a função para parar de ouvir. */
export function onThemeChange(f: (t: Theme) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}
