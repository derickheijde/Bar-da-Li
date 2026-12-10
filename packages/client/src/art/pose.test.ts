import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { POSE_MS, poseAt, restPose } from './pose.ts';
import type { PoseKind } from './pose.ts';

const ctx = { rest: 66, reach: 140, spread: 18 };
const KINDS = Object.keys(POSE_MS) as PoseKind[];

describe('poses dos personagens', () => {
  it('todas as poses, em qualquer instante, têm só números finitos', () => {
    for (const k of KINDS) {
      for (let t = 0; t <= 5000; t += 37) {
        const p = poseAt(k, t, t * 3, ctx);
        const nums = [p.torso, p.headA, p.headB, p.tilt, p.r.a, p.r.b, p.r.s, p.l.a, p.l.b, p.l.s];
        assert.ok(nums.every(Number.isFinite), `${k} @${t}`);
      }
    }
  });

  it('jogar: a mão direita vai até o centro da mesa com a carta e volta; depois disso, repouso', () => {
    const rest = restPose(ctx, 0);
    const start = poseAt('play', 0, 0, ctx);
    assert.ok(Math.abs(start.r.a - rest.r.a) < 0.01);
    let maxA = 0;
    let cardSeen = false;
    let cardAfterDrop = false;
    for (let t = 0; t < 900; t += 10) {
      const p = poseAt('play', t, 0, ctx);
      maxA = Math.max(maxA, p.r.a);
      if (p.card) cardSeen = true;
      if (t > 500 && p.card) cardAfterDrop = true;
    }
    assert.ok(maxA >= ctx.reach - 9, 'chega à mesa');
    assert.ok(cardSeen && !cardAfterDrop, 'a carta fica na mesa depois da jogada');
    const end = poseAt('play', 900, 0, ctx);
    assert.deepEqual(end, restPose(ctx, 0));
  });

  it('vitória levanta as mãos (maiores e mais afastadas); derrota leva as mãos à cabeça', () => {
    const w = poseAt('win', 1000, 0, ctx);
    assert.ok(w.r.s > 1.2 && w.l.s > 1.2 && w.r.b > ctx.spread);
    const l = poseAt('lose', 1000, 0, ctx);
    assert.ok(l.r.a < 10 && l.l.a < 10, 'mãos perto da cabeça');
    assert.ok(l.torso < 0, 'ombros caídos');
  });

  it('comprar: a mão vai ao monte e volta carregando a carta; gritar UNO levanta as mãos', () => {
    let maxA = 0, cardOnReturn = false;
    for (let t = 0; t < 900; t += 10) {
      const p = poseAt('draw', t, 0, ctx);
      maxA = Math.max(maxA, p.r.a);
      if (t > 600 && p.card) cardOnReturn = true;
      if (t < 150) assert.equal(p.card, false);
    }
    assert.ok(maxA >= ctx.reach - 9 && cardOnReturn);
    const u = poseAt('uno', 700, 0, ctx);
    assert.ok(u.r.s > 1.2 && u.l.s > 1.2 && u.r.b > ctx.spread);
    assert.deepEqual(poseAt('draw', 901, 5, ctx), restPose(ctx, 5));
    assert.deepEqual(poseAt('uno', 1401, 5, ctx), restPose(ctx, 5));
  });

  it('pensar leva a mão ao queixo; provocar e ser atingido acabam sozinhos', () => {
    const t = poseAt('think', 1000, 0, ctx);
    assert.ok(t.r.a < 20 && t.tilt > 0.1);
    for (const k of ['taunt', 'hit'] as const) {
      assert.deepEqual(poseAt(k, POSE_MS[k]! + 1, 123, ctx), restPose(ctx, 123));
    }
  });
});
