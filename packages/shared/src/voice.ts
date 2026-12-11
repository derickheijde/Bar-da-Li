/** Chat de voz do salão (WebRTC): tipos do que passa pelo servidor. O áudio vai direto entre as pessoas. */

/** Servidor de rede para o WebRTC achar caminho (STUN/TURN). */
export interface VoiceIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface VoiceCandidate {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

/** O que dois participantes trocam para combinar a conexão: uma oferta/resposta ou um caminho de rede. */
export type VoiceSignal =
  | { sdp: { type: 'offer' | 'answer'; sdp: string } }
  | { candidate: VoiceCandidate | null };

/** Tamanho máximo (em texto JSON) de um sinal: ofertas só de áudio cabem com folga. */
export const VOICE_SIGNAL_MAX = 8000;

/** Valida um sinal vindo da rede (o servidor só repassa o que tem esta forma). */
export function parseVoiceSignal(raw: unknown): VoiceSignal | null {
  if (typeof raw !== 'object' || raw === null) return null;
  let size = 0;
  try {
    size = JSON.stringify(raw).length;
  } catch {
    return null;
  }
  if (size > VOICE_SIGNAL_MAX) return null;
  const o = raw as { sdp?: unknown; candidate?: unknown };
  if (o.sdp !== undefined) {
    const s = o.sdp as { type?: unknown; sdp?: unknown } | null;
    if (!s || (s.type !== 'offer' && s.type !== 'answer') || typeof s.sdp !== 'string') return null;
    return { sdp: { type: s.type, sdp: s.sdp } };
  }
  if (o.candidate === null) return { candidate: null };
  const c = o.candidate as { candidate?: unknown; sdpMid?: unknown; sdpMLineIndex?: unknown; usernameFragment?: unknown } | undefined;
  if (!c || typeof c.candidate !== 'string' || c.candidate.length > 1000) return null;
  return {
    candidate: {
      candidate: c.candidate,
      sdpMid: typeof c.sdpMid === 'string' ? c.sdpMid : null,
      sdpMLineIndex: typeof c.sdpMLineIndex === 'number' ? c.sdpMLineIndex : null,
      usernameFragment: typeof c.usernameFragment === 'string' ? c.usernameFragment : null,
    },
  };
}
