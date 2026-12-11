/** Regras puras do chat de voz (sem navegador), para poder testar. */

/** Nível de som (0 a 1) a partir de amostras de volume 0..255 (do analisador). */
export function levelOf(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] ?? 0;
  return sum / samples.length / 255;
}

const ON = 0.05;
const OFF = 0.025;

/** "Está falando?" com histerese: liga com som claro e só desliga quando fica bem baixo (não pisca). */
export function speakingNext(prev: boolean, level: number): boolean {
  return prev ? level > OFF : level > ON;
}

/** Quem tem conexão aberta mas saiu da voz (fechar). */
export function peersToClose(open: Iterable<string>, inVoice: readonly string[], meId: string): string[] {
  const keep = new Set(inVoice);
  const out: string[] = [];
  for (const id of open) if (id === meId || !keep.has(id)) out.push(id);
  return out;
}

/** Ordem da lista: você primeiro, depois quem fala, depois por nome. */
export function voiceOrder(ids: readonly string[], meId: string, speaking: ReadonlySet<string>, nameOf: (id: string) => string): string[] {
  return [...ids].sort((a, b) => {
    if (a === meId) return -1;
    if (b === meId) return 1;
    const sa = speaking.has(a) ? 0 : 1;
    const sb = speaking.has(b) ? 0 : 1;
    if (sa !== sb) return sa - sb;
    return nameOf(a).localeCompare(nameOf(b), 'pt-BR');
  });
}

/** Mensagem em português para um erro ao pegar o microfone. */
export function micErrorText(name: string | undefined): string {
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'O navegador bloqueou o microfone. Libere o acesso (ícone de cadeado ao lado do endereço) e tente de novo.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'Nenhum microfone encontrado neste aparelho.';
    case 'NotReadableError':
      return 'O microfone está sendo usado por outro programa.';
    default:
      return 'Não foi possível ligar o microfone.';
  }
}
