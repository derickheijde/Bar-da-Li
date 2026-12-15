/**
 * Sons de interface do bar (entrar no salão, entrar/sair da voz), sintetizados na hora com Web Audio:
 * nenhum arquivo, nenhum direito autoral. Respeitam o "Som desligado" das mesas (boteco:muted).
 * Sem áudio no navegador (ou bloqueado), tudo vira silêncio sem erro.
 */
import { loadMuted } from './table/sound.ts';

export type SfxName = 'hallEnter' | 'voiceJoin' | 'voiceLeave' | 'peerJoin' | 'peerLeave' | 'chessMove' | 'chessCapture' | 'chessCheck' | 'chessEnd';

interface Note {
  freq: number;
  at: number;
  dur: number;
  type?: OscillatorType;
  gain?: number;
  slideTo?: number;
}

export const SFX_SCORES: Record<SfxName, Note[]> = {
  // boas-vindas: três notas subindo, como um sininho de balcão
  hallEnter: [
    { freq: 523, at: 0, dur: 0.16, type: 'triangle', gain: 0.16 },
    { freq: 659, at: 0.11, dur: 0.16, type: 'triangle', gain: 0.16 },
    { freq: 784, at: 0.22, dur: 0.34, type: 'triangle', gain: 0.18 },
    { freq: 1568, at: 0.22, dur: 0.3, type: 'sine', gain: 0.04 },
  ],
  // entrou na chamada: dois "blips" subindo
  voiceJoin: [
    { freq: 440, at: 0, dur: 0.1, type: 'sine', gain: 0.2 },
    { freq: 660, at: 0.1, dur: 0.16, type: 'sine', gain: 0.2 },
  ],
  // saiu da chamada: dois "blips" descendo
  voiceLeave: [
    { freq: 660, at: 0, dur: 0.1, type: 'sine', gain: 0.2 },
    { freq: 392, at: 0.1, dur: 0.18, type: 'sine', gain: 0.2 },
  ],
  // outra pessoa entrou / saiu da chamada (mais baixinho)
  peerJoin: [{ freq: 600, at: 0, dur: 0.09, type: 'sine', gain: 0.09, slideTo: 760 }],
  peerLeave: [{ freq: 520, at: 0, dur: 0.1, type: 'sine', gain: 0.09, slideTo: 380 }],
  // xadrez: peça na madeira, captura (mais forte), xeque (alerta) e fim de partida
  chessMove: [{ freq: 220, at: 0, dur: 0.07, type: 'triangle', gain: 0.18, slideTo: 150 }],
  chessCapture: [
    { freq: 200, at: 0, dur: 0.09, type: 'triangle', gain: 0.24, slideTo: 110 },
    { freq: 330, at: 0.04, dur: 0.07, type: 'square', gain: 0.06 },
  ],
  chessCheck: [
    { freq: 660, at: 0, dur: 0.08, type: 'square', gain: 0.07 },
    { freq: 880, at: 0.09, dur: 0.12, type: 'square', gain: 0.07 },
  ],
  chessEnd: [
    { freq: 392, at: 0, dur: 0.18, type: 'triangle', gain: 0.16 },
    { freq: 523, at: 0.16, dur: 0.18, type: 'triangle', gain: 0.16 },
    { freq: 659, at: 0.32, dur: 0.4, type: 'triangle', gain: 0.18 },
  ],
};

/** Quem chegou e quem saiu da chamada entre duas listas (sem contar a mim). Puro e testável. */
export function voiceDiff(prev: readonly string[], next: readonly string[], me: string): { joined: string[]; left: string[] } {
  const before = new Set(prev);
  const after = new Set(next);
  return {
    joined: next.filter((id) => id !== me && !before.has(id)),
    left: prev.filter((id) => id !== me && !after.has(id)),
  };
}

let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  if (ctx) return ctx;
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  } catch {
    ctx = null;
  }
  return ctx;
}

export function playSfx(name: SfxName): void {
  if (loadMuted()) return;
  const c = context();
  if (!c) return;
  try {
    if (c.state === 'suspended') void c.resume();
    const t0 = c.currentTime;
    for (const n of SFX_SCORES[name]) {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = n.type ?? 'sine';
      osc.frequency.setValueAtTime(n.freq, t0 + n.at);
      if (n.slideTo) osc.frequency.exponentialRampToValueAtTime(n.slideTo, t0 + n.at + n.dur);
      g.gain.setValueAtTime(0.0001, t0 + n.at);
      g.gain.exponentialRampToValueAtTime(n.gain ?? 0.15, t0 + n.at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.dur);
      osc.connect(g).connect(c.destination);
      osc.start(t0 + n.at);
      osc.stop(t0 + n.at + n.dur + 0.03);
    }
  } catch {
    /* áudio indisponível: segue em silêncio */
  }
}
