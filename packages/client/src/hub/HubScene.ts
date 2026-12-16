import Phaser from 'phaser';
import { DEFAULT_LOOK } from '@boteco/shared';
import type { EmotePayload, HallMember, HallPos, HallView } from '@boteco/shared';
import { drawCharacter, toLocal } from '../art/character.ts';
import { GraphicsPainter, PhaserPainter } from '../art/phaserPainter.ts';
import { POSE_MS, poseAt, poseForEmote, restPose } from '../art/pose.ts';
import type { PoseCtx, PoseKind } from '../art/pose.ts';
import { SALON_COMPUTER, SALON_H, SALON_TABLES, SALON_W } from '../art/salon.ts';
import { themeArt } from '../art/themes.ts';
import { currentTheme, onThemeChange } from '../theme.ts';
import type { Theme } from '../theme.ts';
import { placements } from './placements.ts';
import type { Placement } from './placements.ts';
import { easeToward, keysToVector, newWalker, stepWalker, walkTo } from './walk.ts';
import type { Walker } from './walk.ts';
import { findGame } from './games.ts';

export interface HubCallbacks {
  onTable(tableId: number): void;
  onComputer(): void;
  /** O seu boneco andou: informa a posição ao servidor. */
  onMove(x: number, y: number): void;
}

export interface HubHandle {
  destroy(): void;
  /** Atualiza quem está no salão e onde (chamado a cada mudança). */
  update(view: HallView | null, meId: string | null): void;
  /** Posições de todo mundo, como o servidor mandou. */
  setPositions(list: HallPos[]): void;
  /** Alguém provocou (balão, animação e reação de quem foi provocado). */
  emote(e: EmotePayload): void;
  /** Quem está falando na voz agora (anel em volta do boneco). */
  setSpeaking(ids: string[]): void;
  /** Com uma janela aberta por cima (mesa, personagem…), o salão não reage a cliques nem teclas. */
  setBlocked(blocked: boolean): void;
  correctMe(x: number, y: number): void;
}

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const CHAR_SCALE = 0.62;

class HubScene extends Phaser.Scene {
  private callbacks: HubCallbacks;
  private view: HallView | null = null;
  private meId: string | null = null;
  private ready = false;
  private figures = new Map<string, Phaser.GameObjects.Graphics>();
  private names = new Map<string, Phaser.GameObjects.Text>();
  private plates: Phaser.GameObjects.Text[] = [];
  /** Fundo do salão (redesenhado quando o visual muda) e as luzes neon animadas por cima dele. */
  private bg!: Phaser.GameObjects.Container;
  private neonLayer: Phaser.GameObjects.Graphics | null = null;
  private neonPainter: GraphicsPainter | null = null;
  private plateGfx: Array<{ g: Phaser.GameObjects.Graphics; cx: number; cy: number }> = [];
  private hoverGfx: Array<{ g: Phaser.GameObjects.Graphics; t: (typeof SALON_TABLES)[number] }> = [];
  private theme: Theme = currentTheme();
  private placed = new Map<string, Placement>();
  /** Última posição de cada pessoa que o servidor mandou. */
  private server = new Map<string, HallPos>();
  /** O que está na tela agora (suaviza o movimento). */
  private disp = new Map<string, { x: number; y: number; fx: number; fy: number; moving: boolean }>();
  /** O seu boneco andando (previsão local; o servidor confere). */
  private me: Walker | null = null;
  private keys = new Set<string>();
  private lastSent = { x: -1, y: -1, at: 0 };
  private downAt: { x: number; y: number } | null = null;
  private chars!: Phaser.GameObjects.Container;
  private cleanup: Array<() => void> = [];
  private clock = 0;
  private speaking = new Set<string>();
  private blocked = false;
  private rings: Phaser.GameObjects.Graphics | null = null;
  private moves = new Map<string, { kind: PoseKind; since: number; until: number; aim?: { a: number; b: number } }>();

  constructor(callbacks: HubCallbacks) {
    super('hub');
    this.callbacks = callbacks;
  }

  create(): void {
    this.bg = this.add.container(0, 0);
    this.neonLayer = this.add.graphics();
    this.neonPainter = new GraphicsPainter(this.neonLayer);
    this.chars = this.add.container(0, 0);

    for (const t of SALON_TABLES) {
      // Brilho ao passar o dedo/mouse em cima da mesa
      const glow = this.add.graphics();
      glow.setVisible(false);
      this.hoverGfx.push({ g: glow, t });

      const cx = t.table.x + t.table.w / 2;
      const cy = t.table.y + t.table.h / 2;
      const plate = this.add.graphics();
      this.plateGfx.push({ g: plate, cx, cy });
      this.plates.push(
        this.add.text(cx, cy + 22, t.label, { fontFamily: FONT, fontSize: '11px', color: '#ffd37a', fontStyle: 'bold' }).setOrigin(0.5),
      );

      const zone = this.add.zone(cx, cy, t.w, t.h);
      zone.setInteractive({ useHandCursor: true });
      zone.on('pointerover', () => glow.setVisible(true));
      zone.on('pointerout', () => glow.setVisible(false));
      zone.on('pointerup', () => {
        if (!this.blocked) this.callbacks.onTable(t.id);
      });
    }

    const c = SALON_COMPUTER;
    const pc = this.add.zone(c.x + c.w / 2, c.y + c.h / 2, c.w, c.h);
    pc.setInteractive({ useHandCursor: true });
    pc.on('pointerup', () => {
      if (!this.blocked) this.callbacks.onComputer();
    });

    // Tocar no chão: o boneco vai até lá (desviando dos móveis). Arrastar ou tocar em mesa/computador não conta.
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.downAt = { x: p.x, y: p.y };
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer, over: unknown[]) => {
      const d = this.downAt;
      this.downAt = null;
      if (this.blocked || over.length > 0 || !this.me || !d || Math.hypot(p.x - d.x, p.y - d.y) > 12) return;
      walkTo(this.me, p.worldX, p.worldY);
    });

    // Teclado (setas e WASD), sem atrapalhar quem está digitando.
    const typing = (): boolean => {
      const el = document.activeElement as HTMLElement | null;
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
    };
    const norm = (k: string) => (k.length === 1 ? k.toLowerCase() : k);
    const MOVE_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd']);
    const down = (e: KeyboardEvent) => {
      const k = norm(e.key);
      if (this.blocked || !MOVE_KEYS.has(k) || typing() || e.ctrlKey || e.metaKey || e.altKey) return;
      this.keys.add(k);
      if (k.startsWith('Arrow')) e.preventDefault(); // setas não rolam a página
    };
    const up = (e: KeyboardEvent) => this.keys.delete(norm(e.key));
    const blur = () => this.keys.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    this.cleanup.push(() => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    });
    this.paintTheme();
    this.cleanup.push(
      onThemeChange((th) => {
        this.theme = th;
        this.paintTheme();
      }),
    );
    this.events.once('shutdown', () => this.cleanup.forEach((f) => f()));
    this.events.once('destroy', () => this.cleanup.forEach((f) => f()));

    this.ready = true;
    this.setBlocked(this.blocked);
    this.apply();
  }

  setHall(view: HallView | null, meId: string | null): void {
    this.view = view;
    this.meId = meId;
    if (this.ready) this.apply();
  }

  setPositions(list: HallPos[]): void {
    this.server = new Map(list.map((p) => [p.id, p]));
    // A posição que chega aqui é de alguns instantes atrás (rede): usá-la para o meu boneco o faria
    // "teleportar" para trás. Só o aviso explícito do servidor (correctMe) move o meu boneco.
  }

  /** O servidor recusou um passo: volta para onde ele diz. */
  correctMe(x: number, y: number): void {
    if (!this.me || !this.ready) return;
    this.me.x = x;
    this.me.y = y;
    this.me.path = [];
  }

  private startMove(id: string, kind: PoseKind, aim?: { a: number; b: number }): void {
    const dur = POSE_MS[kind] ?? 1500;
    this.moves.set(id, { kind, since: this.clock, until: this.clock + dur, aim });
  }

  /** Provocação: quem provocou faz a animação do emoji; o alvo recebe o emoji voando e reage. */
  emote(e: EmotePayload): void {
    if (!this.ready) return;
    const from = this.disp.get(e.fromId);
    const to = e.toId ? this.disp.get(e.toId) : undefined;
    let aim: { a: number; b: number } | undefined;
    if (from) {
      const goal = to ?? { x: from.x + from.fx * 60, y: from.y + from.fy * 60 };
      aim = toLocal(from, from.fx, from.fy, goal);
    }
    this.startMove(e.fromId, poseForEmote(e.emoji), aim);
    this.bubble(e.fromId, e.emoji);
    if (from && to && e.toId && e.toId !== e.fromId) {
      const proj = this.add.text(from.x, from.y, e.emoji, { fontFamily: FONT, fontSize: '26px' }).setOrigin(0.5);
      this.chars.add(proj);
      this.tweens.add({
        targets: proj,
        x: to.x,
        y: to.y,
        scale: 1.3,
        duration: 420,
        ease: 'Quad.easeIn',
        onComplete: () => {
          proj.destroy();
          this.startMove(e.toId!, 'hit');
          this.bubble(e.toId!, e.emoji === '😭' || e.emoji === '👏' ? '🙄' : e.n % 2 === 0 ? '😠' : '😮');
        },
      });
    }
  }

  /** Balão com um emoji acima da cabeça. */
  private bubble(id: string, emoji: string): void {
    const d = this.disp.get(id);
    if (!d) return;
    const x = Math.max(30, Math.min(SALON_W - 30, d.x));
    const y = Math.max(40, d.y - 46);
    const bg = this.add.graphics();
    bg.fillStyle(0xfff8ea, 1);
    bg.fillRoundedRect(-22, -22, 44, 40, 14);
    bg.fillTriangle(-6, 16, 6, 16, 0, 26);
    bg.lineStyle(2, 0x3a2410, 1);
    bg.strokeRoundedRect(-22, -22, 44, 40, 14);
    const label = this.add.text(0, -2, emoji, { fontFamily: FONT, fontSize: '26px' }).setOrigin(0.5);
    const box = this.add.container(x, y, [bg, label]).setScale(0.2).setAlpha(0);
    this.chars.add(box);
    this.tweens.add({ targets: box, scale: 1, alpha: 1, duration: 200, ease: 'Back.easeOut' });
    this.tweens.add({ targets: box, alpha: 0, y: y - 12, delay: 1800, duration: 400, onComplete: () => box.destroy() });
  }

  private meSeated(): boolean {
    const m = this.view?.members.find((x) => x.id === this.meId);
    return !!m && m.table !== null;
  }

  private apply(): void {
    const view = this.view;
    const alive = new Set(view?.members.map((m) => m.id) ?? []);
    for (const [id, g] of [...this.figures]) {
      if (!alive.has(id)) {
        g.destroy();
        this.figures.delete(id);
        this.names.get(id)?.destroy();
        this.names.delete(id);
        this.disp.delete(id);
      }
    }
    this.placed = view ? placements(view, this.server) : new Map();
    for (const m of view?.members ?? []) {
      if (!this.figures.has(m.id)) {
        const g = this.add.graphics();
        this.chars.add(g);
        this.figures.set(m.id, g);
        const label = this.add
          .text(0, 0, m.nickname, { fontFamily: FONT, fontSize: '11px', color: '#ffffff', fontStyle: 'bold', stroke: '#2a1608', strokeThickness: 3 })
          .setOrigin(0.5);
        this.chars.add(label);
        this.names.set(m.id, label);
      }
      const label = this.names.get(m.id);
      if (label) {
        label.setText(m.nickname);
        label.setColor(m.id === this.meId ? '#ffd37a' : '#ffffff');
        label.setAlpha(m.connected ? 1 : 0.5);
      }
    }
    SALON_TABLES.forEach((t, i) => {
      const info = view?.tables[i];
      const plate = this.plates[i];
      if (!plate) return;
      if (!info || info.status === 'free') plate.setText(t.label);
      else {
        const game = info.gameId ? findGame(info.gameId) : undefined;
        const short = game ? (game.id === 'uno' ? 'UNO' : 'Presidente') : '';
        plate.setText(info.status === 'playing' ? `${short} · jogando` : `${short} ${info.memberIds.length}/${info.maxPlayers}`);
      }
    });
  }

  /** Desenha o salão no visual escolhido (clássico, neon…): mesmas posições, só muda a aparência. */
  private paintTheme(): void {
    const art = themeArt(this.theme);
    this.bg.removeAll(true);
    art.salon(new PhaserPainter(this, this.bg));
    this.neonLayer?.clear();
    this.neonLayer?.setVisible(!!art.salonLights);
    for (const { g, cx, cy } of this.plateGfx) {
      g.clear();
      g.fillStyle(art.plate.fill, art.plate.fillAlpha);
      g.fillRoundedRect(cx - 40, cy + 12, 80, 20, 8);
      if (art.plate.stroke !== null) {
        g.lineStyle(1.5, art.plate.stroke, 1);
        g.strokeRoundedRect(cx - 40, cy + 12, 80, 20, 8);
      }
    }
    for (const pl of this.plates) pl.setColor(art.plate.text);
    for (const { g, t } of this.hoverGfx) {
      g.clear();
      g.fillStyle(art.hover.fill, art.hover.fillAlpha);
      g.fillRoundedRect(t.x, t.y, t.w, t.h, 16);
      g.lineStyle(4, art.hover.stroke, 1);
      g.strokeRoundedRect(t.x, t.y, t.w, t.h, 16);
    }
  }

  setSpeaking(ids: string[]): void {
    this.speaking = new Set(ids);
  }

  setBlocked(blocked: boolean): void {
    this.blocked = blocked;
    // Antes do create() a cena ainda não tem `input`: o valor fica guardado e é aplicado ao ficar pronta.
    if (!this.ready) return;
    this.input.enabled = !blocked;
    if (blocked) {
      this.keys.clear();
      this.downAt = null;
      for (const { g } of this.hoverGfx) g.setVisible(false);
    }
  }

  /** Anel pulsando em volta de quem está falando. */
  private drawRings(time: number): void {
    if (!this.rings) {
      this.rings = this.add.graphics();
      this.rings.setDepth(5);
    }
    const g = this.rings;
    g.clear();
    for (const id of this.speaking) {
      const d = this.disp.get(id);
      if (!d) continue;
      const pulse = 1 + 0.12 * Math.sin(time / 120);
      g.lineStyle(3, 0x7dff9a, 0.9);
      g.strokeEllipse(d.x, d.y + 4, 40 * pulse, 18 * pulse);
    }
  }

  /** A cada quadro: anda, suaviza os outros e redesenha os personagens. */
  update(time: number, delta: number): void {
    const view = this.view;
    if (!view || !this.ready) return;
    const dt = delta / 1000;
    this.clock = time;
    this.placed = placements(view, this.server);

    // Seu boneco: só anda em pé; sentado, fica no assento.
    if (this.meId && !this.meSeated()) {
      if (!this.me) {
        const p = this.server.get(this.meId) ?? this.placed.get(this.meId);
        if (p) this.me = newWalker(p.x, p.y, p.fx, p.fy);
      }
      if (this.me) {
        stepWalker(this.me, dt, keysToVector(this.keys));
        const moved = Math.hypot(this.me.x - this.lastSent.x, this.me.y - this.lastSent.y) > 0.5;
        if (moved && time - this.lastSent.at >= 100) {
          this.callbacks.onMove(Math.round(this.me.x), Math.round(this.me.y));
          this.lastSent = { x: this.me.x, y: this.me.y, at: time };
        }
      }
    } else {
      this.me = null;
      this.keys.clear();
    }

    view.members.forEach((m: HallMember, i) => {
      const g = this.figures.get(m.id);
      const pl = this.placed.get(m.id);
      if (!g || !pl) return;
      let d = this.disp.get(m.id);
      if (!d) {
        d = { x: pl.x, y: pl.y, fx: pl.fx, fy: pl.fy, moving: false };
        this.disp.set(m.id, d);
      }
      if (m.id === this.meId && this.me) {
        d.x = this.me.x;
        d.y = this.me.y;
        d.fx = this.me.fx;
        d.fy = this.me.fy;
        d.moving = this.me.moving;
      } else {
        const far = Math.hypot(pl.x - d.x, pl.y - d.y) > 180;
        easeToward(d, pl.x, pl.y, far ? 420 : pl.seated ? 160 : 190, dt);
        if (!d.moving && pl.seated) {
          d.fx = pl.fx;
          d.fy = pl.fy;
        }
      }
      const seatedNow = pl.seated && !d.moving;
      const ctx: PoseCtx = { rest: seatedNow ? 62 : 40, reach: 112, spread: 20 };
      const mv = this.moves.get(m.id);
      const live = mv && time < mv.until ? mv : null;
      if (!live && mv) this.moves.delete(m.id);
      if (live?.aim) ctx.aim = live.aim;
      g.clear();
      const painter = new GraphicsPainter(g);
      if (m.id === this.meId) painter.circle(d.x, d.y, 24, 0x7be08f, 0.28);
      drawCharacter(painter, m.look ?? DEFAULT_LOOK, {
        x: d.x,
        y: d.y,
        fx: d.fx,
        fy: d.fy,
        pose: live ? poseAt(live.kind, time - live.since, time + i * 700, ctx) : d.moving ? poseAt('walk', 0, time + i * 130, ctx) : restPose(ctx, time + i * 700),
        ctx,
        cards: seatedNow ? pl.cards : 0,
        props: seatedNow,
        scale: CHAR_SCALE,
      });
      g.setAlpha(m.connected ? 1 : 0.45);
      const label = this.names.get(m.id);
      if (label) label.setPosition(d.x - (seatedNow ? pl.fx : 0) * 30, d.y - (seatedNow ? pl.fy * 30 : -26));
    });
    this.drawRings(time);
    const lightsFor = themeArt(this.theme).salonLights;
    if (lightsFor && this.neonLayer && this.neonPainter) {
      this.neonLayer.clear();
      lightsFor(this.neonPainter, time);
    }
  }
}

/** Cria o salão (Phaser) dentro de `host`. */
export function createHub(host: HTMLElement, callbacks: HubCallbacks): HubHandle {
  const scene = new HubScene(callbacks);
  const game = new Phaser.Game({
    type: Phaser.CANVAS,
    parent: host,
    width: SALON_W,
    height: SALON_H,
    backgroundColor: '#4a2710',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_HORIZONTALLY },
    audio: { noAudio: true },
    banner: false,
    // O Phaser também ouve a JANELA inteira: sem isto, soltar o clique num popup por cima do salão "clicava" na mesa de baixo.
    input: { windowEvents: false },
    scene,
  });
  return { destroy: () => game.destroy(true), update: (view, meId) => scene.setHall(view, meId), setPositions: (list) => scene.setPositions(list), emote: (e) => scene.emote(e), setSpeaking: (ids) => scene.setSpeaking(ids), setBlocked: (b) => scene.setBlocked(b), correctMe: (x, y) => scene.correctMe(x, y) };
}
