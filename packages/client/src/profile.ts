// "Lembrar o jogador": o que fica guardado NESTE navegador para voltar mais rápido.
// Apelido, personagem, visual (tema), som e último salão. Nada disso vai para o servidor além do que
// o jogador já envia ao entrar. "Esquecer meus dados" apaga tudo (útil em computador compartilhado).

/** Chave de dono de cada mesa reservada criada neste navegador (`boteco:owner:CODIGO`). */
export const OWNER_PREFIX = 'boteco:owner:';

export const PROFILE_KEYS = {
  nickname: 'boteco:nickname',
  look: 'boteco:look',
  lastCode: 'boteco:lastcode',
} as const;

/** Chaves extras (visual, mudo, voz...) apagadas junto em "Esquecer meus dados". */
const EXTRA_PREFIXES = ['boteco:theme', 'boteco:mute', 'boteco:voice', 'boteco:pos', OWNER_PREFIX];

export function loadLastCode(): string {
  try {
    return localStorage.getItem(PROFILE_KEYS.lastCode) ?? '';
  } catch {
    return '';
  }
}

export function saveLastCode(code: string): void {
  try {
    if (code) localStorage.setItem(PROFILE_KEYS.lastCode, code);
    else localStorage.removeItem(PROFILE_KEYS.lastCode);
  } catch {
    /* sem armazenamento */
  }
}

/** Há algo do jogador guardado (apelido ou personagem escolhido antes)? */
export function hasSavedProfile(): boolean {
  try {
    return Boolean(localStorage.getItem(PROFILE_KEYS.nickname)) || localStorage.getItem(PROFILE_KEYS.look) !== null;
  } catch {
    return false;
  }
}

/** Apaga tudo que o navegador guarda deste jogador (a sessão de salão fica de fora: quem cuida dela é sair do salão). */
export function forgetProfile(): void {
  try {
    for (const k of Object.values(PROFILE_KEYS)) localStorage.removeItem(k);
    const drop: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && EXTRA_PREFIXES.some((p) => k.startsWith(p))) drop.push(k);
    }
    for (const k of drop) localStorage.removeItem(k);
  } catch {
    /* sem armazenamento */
  }
}

export function loadOwnerKey(code: string): string {
  try {
    return localStorage.getItem(OWNER_PREFIX + code) ?? '';
  } catch {
    return '';
  }
}

export function saveOwnerKey(code: string, key: string): void {
  try {
    if (key) localStorage.setItem(OWNER_PREFIX + code, key);
    else localStorage.removeItem(OWNER_PREFIX + code);
  } catch {
    /* sem armazenamento */
  }
}
