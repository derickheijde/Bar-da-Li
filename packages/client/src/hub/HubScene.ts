import Phaser from 'phaser';
import { DEFAULT_LOOK } from '@boteco/shared';
import type { HallMember, HallView } from '@boteco/shared';
import { drawCharacter } from '../art/character.ts';
import { GraphicsPainter, PhaserPainter } from '../art/phaserPainter.ts';
import { restPose } from '../art/pose.ts';
import { SALON_COMPUTER, SALON_H, SALON_TABLES, SALON_W, drawSalon } from '../art/salon.ts';
import { placements } from './placements.ts';
import type { Placement } from './placements.ts';
import { findGame } from './games.ts';

export interface HubCallbacks {
  onTable(tableId: number): void;
  onComputer(): void;
}

export interface HubHandle {
  destroy(): void;
  /** Atualiza quem está no salão e onde (chamado a cada mudança). */
  update(view: HallView | null, meId: string | null): void;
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
  private placed = new Map<string, Placement>();
  private chars!: Phaser.GameObjects.Container;

  constructor(callbacks: HubCallbacks) {
    super('hub');
    this.callbacks = callbacks;
  }

  create(): void {
    const bg = this.add.container(0, 0);
    drawSalon(new PhaserPainter(this, bg));
    this.chars = this.add.container(0, 0);

    for (const t of SALON_TABLES) {
      // Brilho ao passar o dedo/mouse em cima da mesa
      const glow = this.add.graphics();
      glow.fillStyle(0xffffff, 0.16);
      glow.fillRoundedRect(t.x, t.y, t.w, t.h, 16);
      glow.lineStyle(4, 0xffd37a, 1);
      glow.strokeRoundedRect(t.x, t.y, t.w, t.h, 16);
      glow.setVisible(false);

      const cx = t.table.x + t.table.w / 2;
      const cy = t.table.y + t.table.h / 2;
      const plate = this.add.graphics();
      plate.fillStyle(0x2a1608, 0.9);
      plate.fillRoundedRect(cx - 40, cy + 12, 80, 20, 8);
      this.plates.push(
        this.add.text(cx, cy + 22, t.label, { fontFamily: FONT, fontSize: '11px', color: '#ffd37a', fontStyle: 'bold' }).setOrigin(0.5),
      );

      const zone = this.add.zone(cx, cy, t.w, t.h);
      zone.setInteractive({ useHandCursor: true });
      zone.on('pointerover', () => glow.setVisible(true));
      zone.on('pointerout', () => glow.setVisible(false));
      zone.on('pointerup', () => this.callbacks.onTable(t.id));
    }

    const c = SALON_COMPUTER;
    const pc = this.add.zone(c.x + c.w / 2, c.y + c.h / 2, c.w, c.h);
    pc.setInteractive({ useHandCursor: true });
    pc.on('pointerup', () => this.callbacks.onComputer());

    this.ready = true;
    this.apply();
  }

  setHall(view: HallView | null, meId: string | null): void {
    this.view = view;
    this.meId = meId;
    if (this.ready) this.apply();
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
      }
    }
    this.placed = view ? placements(view) : new Map();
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
      const pl = this.placed.get(m.id);
      const label = this.names.get(m.id);
      if (pl && label) {
        label.setText(m.nickname);
        label.setColor(m.id === this.meId ? '#ffd37a' : '#ffffff');
        label.setPosition(pl.x - pl.fx * 30, pl.y - pl.fy * 30 + (pl.seated ? 0 : 26));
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

  /** Redesenha os personagens a cada quadro (respiração). */
  update(time: number): void {
    const view = this.view;
    if (!view || !this.ready) return;
    view.members.forEach((m: HallMember, i) => {
      const g = this.figures.get(m.id);
      const pl = this.placed.get(m.id);
      if (!g || !pl) return;
      const ctx = { rest: pl.seated ? 62 : 40, reach: 112, spread: 20 };
      g.clear();
      const painter = new GraphicsPainter(g);
      if (m.id === this.meId) painter.circle(pl.x, pl.y, 24, 0x7be08f, 0.28);
      drawCharacter(painter, m.look ?? DEFAULT_LOOK, {
        x: pl.x,
        y: pl.y,
        fx: pl.fx,
        fy: pl.fy,
        pose: restPose(ctx, time + i * 700),
        ctx,
        cards: pl.cards,
        scale: CHAR_SCALE,
      });
      g.setAlpha(m.connected ? 1 : 0.45);
    });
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
    scene,
  });
  return { destroy: () => game.destroy(true), update: (view, meId) => scene.setHall(view, meId) };
}
