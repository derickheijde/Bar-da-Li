import { playSfx, voiceDiff } from '../sfx.ts';
import type { Ack, VoiceIceServer, VoiceSignal } from '@boteco/shared';
import { h } from '../dom.ts';
import { makeDraggable } from '../ui-drag.ts';
import { levelOf, micErrorText, peersToClose, speakingNext, voiceOrder } from './logic.ts';

export interface VoiceApi {
  join(): Promise<Ack<{ iceServers: VoiceIceServer[]; peers: string[] }>>;
  leave(): Promise<Ack>;
  signal(to: string, data: VoiceSignal): void;
}

const NOTICE_KEY = 'boteco:voice-notice';
const HIDE_IP_KEY = 'boteco:voice-hideip';

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

/** O servidor de rede inclui um TURN (retransmissão)? Sem ele não dá para esconder o IP. */
function hasTurn(servers: VoiceIceServer[]): boolean {
  return servers.some((s) => (Array.isArray(s.urls) ? s.urls : [s.urls]).some((u) => /^turns?:/i.test(u)));
}

interface Peer {
  pc: RTCPeerConnection;
  audio: HTMLAudioElement;
  pending: RTCIceCandidateInit[];
  remoteSet: boolean;
  level: number;
  speaking: boolean;
  analyser: AnalyserNode | null;
  source: MediaStreamAudioSourceNode | null;
  muted: boolean;
  state: string;
}

/**
 * Chat de voz do salão (WebRTC em malha: cada pessoa liga direto para as outras, até 12).
 * O servidor só apresenta uma pessoa à outra; o áudio não passa por ele.
 * O painel fica no <body> (como o BarTube), então não some quando a tela redesenha.
 */
export class VoiceChat {
  private api: VoiceApi | null = null;
  private meId = '';
  private nameOf: (id: string) => string = (id) => id;
  private ids: string[] = [];
  private joined = false;
  private busy = false;
  /** Mostrando o aviso de privacidade antes da primeira vez na voz. */
  private confirming = false;
  /** "Esconder meu IP": só usa o servidor de retransmissão (gasta mais da cota dele). */
  private hideIp = readFlag(HIDE_IP_KEY);
  private hiding = false;
  private seenSelf = false;
  private micOn = true;
  private ice: VoiceIceServer[] = [];
  private stream: MediaStream | null = null;
  private peers = new Map<string, Peer>();
  private ctx: AudioContext | null = null;
  private myAnalyser: AnalyserNode | null = null;
  private myLevel = 0;
  private mySpeaking = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private error = '';
  private onSpeaking: (ids: string[]) => void = () => {};
  private lastSpeakKey = '';

  private root: HTMLElement = h('div', { class: 'voice-panel', hidden: true, 'aria-label': 'Chat de voz' });
  /** Lista à esquerda (meio transparente): quem está na voz, visível a todos do salão. */
  private list: HTMLElement = h('div', { class: 'voice-list', hidden: true, 'aria-label': 'Quem está na voz' });

  constructor() {
    document.body.append(this.list, this.root);
    makeDraggable(this.root, { key: 'voice-panel', ignore: 'button, input, label, a' });
  }

  /** Liga ao salão atual. */
  attach(api: VoiceApi, meId: string, nameOf: (id: string) => string, onSpeaking: (ids: string[]) => void): void {
    this.api = api;
    this.meId = meId;
    this.nameOf = nameOf;
    this.onSpeaking = onSpeaking;
    this.root.hidden = false;
    this.render();
  }

  /** Saiu do salão (ou a sessão acabou): desliga tudo. */
  detach(): void {
    this.teardown();
    this.api = null;
    this.ids = [];
    this.error = '';
    this.confirming = false;
    this.root.hidden = true;
    this.list.hidden = true;
    this.onSpeaking([]);
    this.lastSpeakKey = '';
    this.root.replaceChildren();
    this.list.replaceChildren();
  }

  /** Apelidos podem mudar; o painel redesenha. */
  refresh(): void {
    if (this.api) this.render();
  }

  /** `voice:state`: quem está na voz agora. */
  onState(ids: string[]): void {
    const prev = this.ids;
    this.ids = ids;
    if (this.joined) {
      if (this.seenSelf) {
        // como no Discord: um toquinho quando alguém entra ou sai da chamada
        const d = voiceDiff(prev, ids, this.meId);
        if (d.joined.length > 0) playSfx('peerJoin');
        else if (d.left.length > 0) playSfx('peerLeave');
      }
      if (ids.includes(this.meId)) this.seenSelf = true;
      else if (this.seenSelf) {
        // O servidor nos tirou da voz (conexão caiu e voltou).
        this.teardown();
        this.error = 'A conexão caiu e você saiu da voz. Entre de novo.';
      } else {
        // a lista ainda é anterior à nossa entrada
      }
      for (const id of peersToClose(this.peers.keys(), ids, this.meId)) this.closePeer(id);
    }
    this.render();
  }

  /** `voice:signal`: oferta, resposta ou caminho de rede de outra pessoa. */
  async onSignal(from: string, data: VoiceSignal): Promise<void> {
    if (!this.joined || !this.api) return;
    try {
      if ('sdp' in data) {
        let p = this.peers.get(from);
        if (data.sdp.type === 'offer') {
          if (p) this.closePeer(from); // nova oferta = recomeçar
          p = this.makePeer(from);
          await p.pc.setRemoteDescription(data.sdp);
          p.remoteSet = true;
          await this.flush(p);
          const answer = await p.pc.createAnswer();
          await p.pc.setLocalDescription(answer);
          if (p.pc.localDescription) this.api.signal(from, { sdp: { type: 'answer', sdp: p.pc.localDescription.sdp } });
        } else if (p && p.pc.signalingState === 'have-local-offer') {
          await p.pc.setRemoteDescription(data.sdp);
          p.remoteSet = true;
          await this.flush(p);
        }
      } else {
        const p = this.peers.get(from);
        if (!p || data.candidate === null) return;
        const cand: RTCIceCandidateInit = { candidate: data.candidate.candidate, sdpMid: data.candidate.sdpMid ?? null, sdpMLineIndex: data.candidate.sdpMLineIndex ?? null };
        if (p.remoteSet) await p.pc.addIceCandidate(cand).catch(() => {});
        else p.pending.push(cand);
      }
    } catch {
      this.closePeer(from);
    }
  }

  // ------------------------------------------------------------------ entrar e sair

  /** Primeiro clique: mostra o aviso (uma vez por navegador); depois entra direto. */
  private askJoin(): void {
    let seen = false;
    try {
      seen = localStorage.getItem(NOTICE_KEY) === '1';
    } catch {
      /* sem armazenamento: mostra sempre */
    }
    if (seen) void this.join();
    else {
      this.confirming = true;
      this.render();
    }
  }

  private acceptNotice(): void {
    try {
      localStorage.setItem(NOTICE_KEY, '1');
    } catch {
      /* sem armazenamento */
    }
    this.confirming = false;
    void this.join();
  }

  private async join(): Promise<void> {
    if (this.joined || this.busy || !this.api) return;
    this.busy = true;
    this.error = '';
    this.render();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('sem suporte'), { name: 'NotFoundError' });
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
    } catch (e) {
      this.busy = false;
      this.error = micErrorText((e as { name?: string }).name);
      this.render();
      return;
    }
    const api = this.api;
    if (!api) return this.abortJoin();
    const res = await api.join();
    if (!res.ok) {
      this.error = res.message;
      return this.abortJoin();
    }
    if (this.hideIp && !hasTurn(res.iceServers)) {
      // Sem servidor de retransmissão não há como esconder o IP: não entra (e avisa).
      await api.leave().catch(() => {});
      this.error = 'Não dá para esconder o IP: o servidor de retransmissão não está configurado. Desative a opção para entrar.';
      return this.abortJoin();
    }
    this.joined = true;
    playSfx('voiceJoin');
    this.busy = false;
    this.seenSelf = false;
    this.micOn = true;
    this.hiding = this.hideIp;
    this.ice = res.iceServers;
    this.setupContext();
    for (const id of res.peers) await this.call(id);
    this.timer = setInterval(() => this.tick(), 100);
    this.render();
  }

  private abortJoin(): void {
    this.busy = false;
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    this.stream = null;
    this.render();
  }

  private async leave(): Promise<void> {
    const api = this.api;
    if (this.joined) playSfx('voiceLeave');
    this.teardown();
    if (api) await api.leave().catch(() => {});
    this.render();
  }

  /** Solta microfone, conexões e áudio (sem falar com o servidor). */
  private teardown(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const id of [...this.peers.keys()]) this.closePeer(id);
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    this.stream = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.myAnalyser = null;
    this.joined = false;
    this.hiding = false;
    this.busy = false;
    this.seenSelf = false;
    this.mySpeaking = false;
    this.myLevel = 0;
    this.pushSpeaking();
  }

  // ------------------------------------------------------------------ conexões

  private setupContext(): void {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC || !this.stream) return;
    this.ctx = new AC();
    void this.ctx.resume().catch(() => {});
    this.myAnalyser = this.analyserFor(this.ctx.createMediaStreamSource(this.stream));
  }

  private analyserFor(source: MediaStreamAudioSourceNode): AnalyserNode | null {
    if (!this.ctx) return null;
    const a = this.ctx.createAnalyser();
    a.fftSize = 256;
    source.connect(a); // só medir: não ligamos ao alto-falante (evita eco)
    return a;
  }

  private makePeer(id: string): Peer {
    const pc = new RTCPeerConnection({ iceServers: this.ice, iceTransportPolicy: this.hiding ? 'relay' : 'all' });
    const audio = new Audio();
    audio.autoplay = true;
    const peer: Peer = { pc, audio, pending: [], remoteSet: false, level: 0, speaking: false, analyser: null, source: null, muted: false, state: 'new' };
    this.peers.set(id, peer);
    for (const t of this.stream?.getTracks() ?? []) pc.addTrack(t, this.stream as MediaStream);
    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        const c = ev.candidate;
        this.api?.signal(id, { candidate: { candidate: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex, usernameFragment: c.usernameFragment } });
      }
    };
    pc.ontrack = (ev) => {
      const stream = ev.streams[0] ?? new MediaStream([ev.track]);
      audio.srcObject = stream;
      void audio.play().catch(() => {
        this.error = 'O navegador bloqueou o som. Toque em "Ativar som".';
        this.render();
      });
      if (this.ctx) {
        peer.source = this.ctx.createMediaStreamSource(stream);
        peer.analyser = this.analyserFor(peer.source);
      }
    };
    pc.onconnectionstatechange = () => {
      peer.state = pc.connectionState;
      if (pc.connectionState === 'failed') {
        this.error = `Não consegui conectar a voz com ${this.nameOf(id)}. A rede dela ou a sua pode bloquear conexões diretas.`;
      }
      this.render();
    };
    return peer;
  }

  private async call(id: string): Promise<void> {
    const p = this.makePeer(id);
    try {
      const offer = await p.pc.createOffer();
      await p.pc.setLocalDescription(offer);
      if (p.pc.localDescription) this.api?.signal(id, { sdp: { type: 'offer', sdp: p.pc.localDescription.sdp } });
    } catch {
      this.closePeer(id);
    }
  }

  private async flush(p: Peer): Promise<void> {
    for (const c of p.pending.splice(0)) await p.pc.addIceCandidate(c).catch(() => {});
  }

  private closePeer(id: string): void {
    const p = this.peers.get(id);
    if (!p) return;
    this.peers.delete(id);
    p.pc.onicecandidate = null;
    p.pc.ontrack = null;
    p.pc.onconnectionstatechange = null;
    p.pc.close();
    p.audio.srcObject = null;
    try {
      p.source?.disconnect();
    } catch {
      /* já desligado */
    }
  }

  // ------------------------------------------------------------------ quem está falando

  private tick(): void {
    const buf = new Uint8Array(128);
    let changed = false;
    if (this.myAnalyser) {
      this.myAnalyser.getByteTimeDomainData(buf);
      // time-domain é centrado em 128: usamos o desvio
      const lvl = levelOf(buf.map((v) => Math.abs(v - 128) * 2));
      this.myLevel = lvl;
      const sp = this.micOn && speakingNext(this.mySpeaking, lvl);
      if (sp !== this.mySpeaking) changed = true;
      this.mySpeaking = sp;
    }
    for (const p of this.peers.values()) {
      if (!p.analyser) continue;
      p.analyser.getByteTimeDomainData(buf);
      p.level = levelOf(buf.map((v) => Math.abs(v - 128) * 2));
      const sp = !p.muted && speakingNext(p.speaking, p.level);
      if (sp !== p.speaking) changed = true;
      p.speaking = sp;
    }
    if (changed) {
      this.pushSpeaking();
      this.updateDots();
    }
  }

  private speakingIds(): string[] {
    const out: string[] = [];
    if (this.mySpeaking) out.push(this.meId);
    for (const [id, p] of this.peers) if (p.speaking) out.push(id);
    return out;
  }

  private pushSpeaking(): void {
    const ids = this.speakingIds();
    const key = ids.join(',');
    if (key === this.lastSpeakKey) return;
    this.lastSpeakKey = key;
    this.onSpeaking(ids);
  }

  private updateDots(): void {
    const sp = new Set(this.speakingIds());
    for (const el of this.list.querySelectorAll<HTMLElement>('[data-voice-id]')) {
      el.classList.toggle('speaking', sp.has(el.dataset.voiceId ?? ''));
    }
  }

  // ------------------------------------------------------------------ painel

  private setMic(on: boolean): void {
    this.micOn = on;
    for (const t of this.stream?.getAudioTracks() ?? []) t.enabled = on;
    if (!on) this.mySpeaking = false;
    this.pushSpeaking();
    this.render();
  }

  private mutePeer(id: string): void {
    const p = this.peers.get(id);
    if (!p) return;
    p.muted = !p.muted;
    p.audio.muted = p.muted;
    if (p.muted) p.speaking = false;
    this.pushSpeaking();
    this.render();
  }

  private hideToggle(): HTMLElement {
    const box = h('input', { type: 'checkbox', checked: this.hideIp, onchange: (e: Event) => this.setHideIp((e.target as HTMLInputElement).checked) });
    return h('label', { class: 'voice-hide', title: 'Todo o seu áudio passa pelo servidor de retransmissão: os outros não veem seu IP, mas gasta mais da cota do servidor.' }, box, h('span', {}, '🕶 Esconder meu IP'));
  }

  private setHideIp(on: boolean): void {
    this.hideIp = on;
    try {
      localStorage.setItem(HIDE_IP_KEY, on ? '1' : '0');
    } catch {
      /* sem armazenamento */
    }
  }

  private render(): void {
    if (!this.api) return;
    this.renderList();
    const kids: Array<Node | null> = [];
    const count = this.ids.length;
    if (!this.joined && this.confirming) {
      kids.push(
        h('div', { class: 'voice-title' }, 'Antes de entrar'),
        h('p', { class: 'voice-note' }, 'O áudio vai direto entre os participantes: não é gravado nem passa pelo servidor, e os outros na chamada podem ver o seu endereço de IP (a menos que você ative "Esconder meu IP").'),
        h(
          'div',
          { class: 'voice-actions' },
          h('button', { class: 'btn voice-accept', type: 'button', onclick: () => this.acceptNotice() }, 'Entendi, entrar'),
          h('button', { class: 'btn ghost', type: 'button', onclick: () => { this.confirming = false; this.render(); } }, 'Cancelar'),
        ),
        this.hideToggle(),
      );
    } else if (!this.joined) {
      kids.push(
        h(
          'button',
          { class: 'btn voice-join', type: 'button', disabled: this.busy, onclick: () => this.askJoin() },
          this.busy ? 'Ligando…' : '🎤 Entrar na voz',
        ),
        this.hideToggle(),
      );
    } else {
      kids.push(
        h('div', { class: 'voice-title' }, `Na voz (${count})` + (this.hiding ? ' · IP oculto' : '')),
        h(
          'div',
          { class: 'voice-actions' },
          h('button', { class: 'btn voice-mic' + (this.micOn ? '' : ' off'), type: 'button', onclick: () => this.setMic(!this.micOn) }, this.micOn ? '🎤 Mudo' : '🔇 Ligar mic'),
          h('button', { class: 'btn ghost voice-leave', type: 'button', onclick: () => void this.leave() }, 'Sair'),
        ),
      );
      if ([...this.peers.values()].some((p) => p.audio.paused && p.audio.srcObject)) {
        kids.push(
          h('button', { class: 'btn voice-unblock', type: 'button', onclick: () => { for (const p of this.peers.values()) void p.audio.play().catch(() => {}); this.error = ''; this.render(); } }, 'Ativar som'),
        );
      }
    }
    if (this.error) kids.push(h('div', { class: 'voice-err', role: 'alert' }, this.error));
    this.root.replaceChildren(...kids.filter((k): k is Node => k !== null));
  }

  /** Lista estilo Discord: bolinha (pisca quando fala) + nome de quem está na voz. */
  private renderList(): void {
    if (this.ids.length === 0) {
      this.list.hidden = true;
      this.list.replaceChildren();
      return;
    }
    this.list.hidden = false;
    const sp = new Set(this.speakingIds());
    const order = voiceOrder(this.ids, this.meId, sp, (id) => this.nameOf(id));
    const rows = order.map((id) => {
      const me = id === this.meId;
      const p = this.peers.get(id);
      const row = h('div', { class: 'voice-row' + (sp.has(id) ? ' speaking' : ''), 'data-voice-id': id });
      row.append(h('span', { class: 'voice-dot' }), h('span', { class: 'voice-name' }, me ? `${this.nameOf(id)} (você)` : this.nameOf(id)));
      if (this.joined && !me) {
        const st = p?.state === 'connected' ? '' : p?.state === 'failed' ? ' ⚠' : ' …';
        if (st) row.append(h('span', { class: 'voice-st' }, st));
        row.append(
          h(
            'button',
            { class: 'voice-mini', type: 'button', title: p?.muted ? 'Voltar a ouvir' : 'Silenciar para mim', 'aria-label': p?.muted ? `Voltar a ouvir ${this.nameOf(id)}` : `Silenciar ${this.nameOf(id)}`, onclick: () => this.mutePeer(id) },
            p?.muted ? '🔇' : '🔊',
          ),
        );
      } else if (this.joined && me && !this.micOn) {
        row.append(h('span', { class: 'voice-st' }, ' 🔇'));
      }
      return row;
    });
    this.list.replaceChildren(...rows);
  }
}
