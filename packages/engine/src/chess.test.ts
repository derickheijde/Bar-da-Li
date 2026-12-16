import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import type { ChessAction } from '@boteco/shared';
import {
  applyChessAction,
  applyMove,
  canClaimDraw,
  createChess,
  getChessView,
  insufficientMaterial,
  legalMoves,
  msUntilFlag,
  parseFen,
  perft,
  removeChessPlayer,
  startPosition,
  tickChess,
  toFen,
  toSan,
} from './chess.ts';
import type { ChessState } from './chess.ts';

let n = 0;
const id = (): string => `a${++n}`;
const sqOf = (name: string): number => 'abcdefgh'.indexOf(name[0]!) + (Number(name[1]) - 1) * 8;
const move = (s: ChessState, who: 'W' | 'B', from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') =>
  applyChessAction(s, who === 'W' ? 'W' : 'B', { type: 'move', actionId: id(), from: sqOf(from), to: sqOf(to), promotion } as ChessAction);
const ok = (r: { ok: boolean }, msg = ''): void => assert.ok(r.ok, msg + JSON.stringify(r));
const bad = (r: { ok: boolean; code?: string }, code: string): void => {
  assert.equal(r.ok, false);
  assert.equal((r as { code: string }).code, code);
};
const play = (s: ChessState, line: string): void => {
  // "e2e4 e7e5 ..." alternando brancas e pretas
  line.split(' ').forEach((m, i) => ok(move(s, i % 2 === 0 ? 'W' : 'B', m.slice(0, 2), m.slice(2, 4), m[4] as never), m));
};

describe('xadrez: gerador de lances (perft)', () => {
  it('posição inicial: 20, 400, 8902, 197281', () => {
    const p = startPosition();
    assert.equal(perft(p, 1), 20);
    assert.equal(perft(p, 2), 400);
    assert.equal(perft(p, 3), 8902);
    assert.equal(perft(p, 4), 197281);
  });
  it('Kiwipete (roques, en passant, promoção): 48, 2039, 97862', () => {
    const p = parseFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
    assert.equal(perft(p, 1), 48);
    assert.equal(perft(p, 2), 2039);
    assert.equal(perft(p, 3), 97862);
  });
  it('posição 3 (finais, en passant raro): 14, 191, 2812, 43238', () => {
    const p = parseFen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1');
    assert.deepEqual([1, 2, 3, 4].map((d) => perft(p, d)), [14, 191, 2812, 43238]);
  });
  it('posição 4 (promoções e xeques): 6, 264, 9467', () => {
    const p = parseFen('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1');
    assert.deepEqual([1, 2, 3].map((d) => perft(p, d)), [6, 264, 9467]);
  });
  it('posição 5: 44, 1486, 62379', () => {
    const p = parseFen('rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8');
    assert.deepEqual([1, 2, 3].map((d) => perft(p, d)), [44, 1486, 62379]);
  });
  it('FEN vai e volta', () => {
    const f = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
    assert.equal(toFen(parseFen(f)), f);
  });
});

describe('xadrez: regras', () => {
  it('só quem está na vez joga; lance ilegal é recusado', () => {
    const s = createChess('W', 'B');
    bad(move(s, 'B', 'e7', 'e5'), 'NOT_YOUR_TURN');
    bad(move(s, 'W', 'e2', 'e5'), 'INVALID_PLAY');
    ok(move(s, 'W', 'e2', 'e4'));
    assert.deepEqual(s.moves, ['e4']);
  });

  it('ação repetida (mesmo id) é recusada', () => {
    const s = createChess('W', 'B');
    const a: ChessAction = { type: 'move', actionId: 'x1', from: sqOf('e2'), to: sqOf('e4') };
    ok(applyChessAction(s, 'W', a));
    bad(applyChessAction(s, 'B', a), 'DUPLICATE_ACTION');
  });

  it('en passant: só logo depois do avanço duplo', () => {
    const s = createChess('W', 'B');
    play(s, 'e2e4 a7a6 e4e5 d7d5');
    ok(move(s, 'W', 'e5', 'd6')); // en passant
    assert.equal(s.pos.board[sqOf('d5')], null);
    assert.equal(s.capturedByWhite.length, 1);
    assert.equal(s.moves.at(-1), 'exd6');
    const t = createChess('W', 'B');
    play(t, 'e2e4 a7a6 e4e5 d7d5 h2h3 h7h6');
    bad(move(t, 'W', 'e5', 'd6'), 'INVALID_PLAY'); // a chance passou
  });

  it('roque curto e longo; perde o direito ao mexer o rei ou a torre; não passa por casa atacada', () => {
    const s = createChess('W', 'B');
    play(s, 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 e1g1');
    assert.equal(s.pos.board[sqOf('g1')], 'K');
    assert.equal(s.pos.board[sqOf('f1')], 'R');
    assert.equal(s.moves.at(-1), 'O-O');
    // direito perdido depois de mexer a torre
    const t = parseFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    const t2 = applyMove(applyMove(t, { from: sqOf('h1'), to: sqOf('h2') }).pos, { from: sqOf('a8'), to: sqOf('a7') }).pos;
    const t3 = applyMove(applyMove(t2, { from: sqOf('h2'), to: sqOf('h1') }).pos, { from: sqOf('a7'), to: sqOf('a8') }).pos;
    assert.ok(!legalMoves(t3).some((m) => m.castle === 'K'));
    assert.ok(legalMoves(t3).some((m) => m.castle === 'Q'));
    // casa de passagem atacada: sem roque curto
    const c = parseFen('4k3/8/8/8/8/8/5r2/4K2R w K - 0 1');
    assert.ok(!legalMoves(c).some((m) => m.castle));
    // em xeque: sem roque
    const d = parseFen('4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1');
    assert.ok(!legalMoves(d).some((m) => m.castle));
  });

  it('promoção exige escolher a peça e vira a peça escolhida (inclusive captura promovendo)', () => {
    const s = createChess('W', 'B', { fen: '1n2k3/P7/8/8/8/8/8/4K3 w - - 0 1' });
    bad(move(s, 'W', 'a7', 'a8'), 'INVALID_PLAY');
    ok(move(s, 'W', 'a7', 'b8', 'n'));
    assert.equal(s.pos.board[sqOf('b8')], 'N');
    assert.equal(s.moves.at(-1), 'axb8=N');
    assert.equal(s.capturedByWhite[0], 'n');
  });

  it('xeque-mate do pastor encerra a partida', () => {
    const s = createChess('W', 'B');
    play(s, 'e2e4 e7e5 d1h5 b8c6 f1c4 g8f6 h5f7');
    assert.equal(s.phase, 'finished');
    assert.deepEqual(s.result, { winnerId: 'W', reason: 'checkmate' });
    assert.equal(s.moves.at(-1), 'Qxf7#');
    bad(move(s, 'B', 'a7', 'a6'), 'GAME_NOT_ACTIVE');
  });

  it('mate do louco (o mais rápido): pretas vencem', () => {
    const s = createChess('W', 'B');
    play(s, 'f2f3 e7e5 g2g4 d8h4');
    assert.deepEqual(s.result, { winnerId: 'B', reason: 'checkmate' });
  });

  it('rei em xeque só pode sair do xeque; peça cravada não anda', () => {
    const p = parseFen('4k3/8/8/8/8/8/4r3/4K3 w - - 0 1');
    assert.ok(legalMoves(p).every((m) => m.from === sqOf('e1')));
    const pin = parseFen('4k3/4r3/8/8/8/8/4B3/4K3 w - - 0 1'); // bispo cravado na coluna e
    assert.equal(legalMoves(pin).filter((m) => m.from === sqOf('e2')).length, 0);
  });

  it('SAN: desambiguação por linha e coluna, e sufixo de xeque', () => {
    const p = parseFen('4k3/8/8/R7/8/8/8/R3K3 w - - 0 1');
    assert.equal(toSan(p, legalMoves(p).find((x) => x.from === sqOf('a5') && x.to === sqOf('a3'))!), 'R5a3');
    assert.equal(toSan(p, legalMoves(p).find((x) => x.from === sqOf('a1') && x.to === sqOf('a3'))!), 'R1a3');
    assert.equal(toSan(p, legalMoves(p).find((x) => x.from === sqOf('a5') && x.to === sqOf('a8'))!), 'Ra8+');
    const q = parseFen('4k3/8/8/8/8/8/8/R3K2R w - - 0 1');
    assert.equal(toSan(q, legalMoves(q).find((x) => x.from === sqOf('h1') && x.to === sqOf('f1'))!), 'Rf1');
    const r = parseFen('4k3/8/8/8/8/8/K7/R6R w - - 0 1');
    assert.equal(toSan(r, legalMoves(r).find((x) => x.from === sqOf('h1') && x.to === sqOf('d1'))!), 'Rhd1');
  });
});

describe('xadrez: empates', () => {
  it('afogamento', () => {
    const s = createChess('W', 'B', { fen: '7k/8/5QK1/8/8/8/8/8 w - - 0 1' });
    ok(move(s, 'W', 'f6', 'f7'));
    assert.deepEqual(s.result, { winnerId: null, reason: 'stalemate' });
  });

  it('material insuficiente (K×K, K+B×K, K+N×K, bispos da mesma cor) e não (K+P, bispos de cores diferentes)', () => {
    const b = (f: string) => parseFen(f).board;
    assert.ok(insufficientMaterial(b('4k3/8/8/8/8/8/8/4K3 w - - 0 1')));
    assert.ok(insufficientMaterial(b('4k3/8/8/8/8/8/8/3BK3 w - - 0 1')));
    assert.ok(insufficientMaterial(b('4k3/8/8/8/8/8/8/3NK3 w - - 0 1')));
    assert.ok(insufficientMaterial(b('2b1k3/8/8/8/8/8/8/3BK3 w - - 0 1'))); // d1 e c8: mesma cor de casa
    assert.ok(!insufficientMaterial(b('4k3/8/8/8/8/8/P7/4K3 w - - 0 1')));
    assert.ok(!insufficientMaterial(b('4kb2/8/8/8/8/8/8/4KB2 w - - 0 1'))); // f8 escura, f1 clara
    assert.ok(!insufficientMaterial(b('4k3/8/8/8/8/8/8/2NNK3 w - - 0 1'))); // dois cavalos: mate possível em tese
  });

  it('capturar a última peça que dá mate leva a empate imediato', () => {
    const s = createChess('W', 'B', { fen: '4k3/8/8/8/8/8/4r3/4K3 w - - 0 1' });
    ok(move(s, 'W', 'e1', 'e2'));
    assert.deepEqual(s.result, { winnerId: null, reason: 'insufficient' });
  });

  it('tripla repetição é reivindicada; cinco repetições são automáticas', () => {
    const s = createChess('W', 'B');
    const shuffle = 'g1f3 g8f6 f3g1 f6g8';
    play(s, shuffle);
    play(s, shuffle); // a posição inicial ocorre 3 vezes
    assert.ok(canClaimDraw(s));
    bad(applyChessAction(s, 'B', { type: 'claim_draw', actionId: id() }), 'NOT_YOUR_TURN');
    ok(applyChessAction(s, 'W', { type: 'claim_draw', actionId: id() }));
    assert.deepEqual(s.result, { winnerId: null, reason: 'threefold' });

    const t = createChess('W', 'B');
    for (let i = 0; i < 4; i++) play(t, shuffle);
    assert.deepEqual(t.result, { winnerId: null, reason: 'fivefold' });
  });

  it('regra dos 50 lances (reivindicada) e 75 (automática)', () => {
    const s = createChess('W', 'B', { fen: '4k3/8/8/8/8/8/4R3/R3K3 w - - 99 80' });
    assert.ok(!canClaimDraw(s));
    ok(move(s, 'W', 'e2', 'd2'));
    assert.ok(canClaimDraw(createChess('W', 'B', { fen: '4k3/8/8/8/8/8/4R3/R3K3 w - - 100 80' })));
    const t = createChess('W', 'B', { fen: '4k3/8/8/8/8/8/4R3/R3K3 w - - 149 90' });
    ok(move(t, 'W', 'e2', 'd2'));
    assert.deepEqual(t.result, { winnerId: null, reason: 'seventyfive' });
  });

  it('empate por acordo: oferta, recusa, aceite; a oferta cai quando o adversário joga', () => {
    const s = createChess('W', 'B');
    ok(applyChessAction(s, 'W', { type: 'offer_draw', actionId: id() }));
    bad(applyChessAction(s, 'W', { type: 'answer_draw', actionId: id(), accept: true }), 'WRONG_STATE');
    ok(applyChessAction(s, 'B', { type: 'answer_draw', actionId: id(), accept: false }));
    assert.equal(s.drawOffer, null);
    ok(applyChessAction(s, 'B', { type: 'offer_draw', actionId: id() }));
    ok(move(s, 'W', 'e2', 'e4')); // quem recebeu jogou: oferta caduca
    assert.equal(s.drawOffer, null);
    ok(applyChessAction(s, 'W', { type: 'offer_draw', actionId: id() }));
    ok(applyChessAction(s, 'B', { type: 'answer_draw', actionId: id(), accept: true }));
    assert.deepEqual(s.result, { winnerId: null, reason: 'agreement' });
  });

  it('desistir e abandonar dão a vitória ao outro', () => {
    const s = createChess('W', 'B');
    ok(applyChessAction(s, 'B', { type: 'resign', actionId: id() }));
    assert.deepEqual(s.result, { winnerId: 'W', reason: 'resign' });
    const t = createChess('W', 'B');
    removeChessPlayer(t, 'W');
    assert.deepEqual(t.result, { winnerId: 'B', reason: 'abandon' });
  });
});

describe('xadrez: visão e placar de material', () => {
  it('capturas somam pontos (peão 1, cavalo/bispo 3, torre 5, dama 9) e a diferença acompanha', () => {
    const s = createChess('W', 'B');
    play(s, 'e2e4 d7d5 e4d5 d8d5 b1c3 d5a5');
    let v = getChessView(s, 'W')!;
    assert.deepEqual(v.capturedByWhite, ['p']);
    assert.deepEqual(v.capturedByBlack, ['P']);
    assert.equal(v.materialDiff, 0);
    play(s, 'a2a3 a5c3'); // dama preta toma o cavalo
    v = getChessView(s, 'W')!;
    assert.equal(v.materialDiff, -3);
    assert.deepEqual(v.capturedByBlack, ['P', 'N']);
  });

  it('só o jogador da vez recebe os lances legais; o outro e quem não joga não', () => {
    const s = createChess('W', 'B');
    const w = getChessView(s, 'W')!;
    const b = getChessView(s, 'B')!;
    assert.equal(Object.values(w.legal).flat().length, 20);
    assert.deepEqual(b.legal, {});
    assert.equal(getChessView(s, 'X'), null);
    assert.equal(w.yourColor, 'w');
    assert.equal(b.yourColor, 'b');
  });

  it('xeque aparece na visão', () => {
    const s = createChess('W', 'B');
    play(s, 'e2e4 f7f6 d1h5');
    const v = getChessView(s, 'B')!;
    assert.ok(v.inCheck);
    assert.equal(v.checkSquare, sqOf('e8'));
    assert.equal(s.lastMoveKind, 'move');
  });
});

describe('xadrez: partidas aleatórias (invariantes)', () => {
  it('600 partidas aleatórias: nunca deixam o rei em xeque, 32 peças no máximo, material coerente', () => {
    let seed = 12345;
    const rnd = (): number => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let g = 0; g < 600; g++) {
      const s = createChess('W', 'B');
      let guard = 0;
      while (s.phase === 'playing' && guard++ < 400) {
        const mv = legalMoves(s.pos);
        const m = mv[Math.floor(rnd() * mv.length)]!;
        const who = s.pos.turn === 'w' ? 'W' : 'B';
        const r = applyChessAction(s, who, { type: 'move', actionId: id(), from: m.from, to: m.to, promotion: m.promotion });
        assert.ok(r.ok);
        const pieces = s.pos.board.filter(Boolean).length;
        assert.ok(pieces <= 32);
        assert.equal(pieces + s.capturedByWhite.length + s.capturedByBlack.length, 32);
        assert.ok(s.pos.board.includes('K') && s.pos.board.includes('k'));
      }
    }
  });
});

describe('xadrez: Jo-Ken-Po e escolha da cor', () => {
  const rps = (s: ChessState, who: string, choice: 'rock' | 'paper' | 'scissors') =>
    applyChessAction(s, who, { type: 'rps_pick', actionId: id(), choice });

  it('só dá para jogar depois do Jo-Ken-Po; empate repete a rodada; vencedor escolhe a cor', () => {
    const s = createChess('A', 'B', { rps: true });
    assert.equal(s.phase, 'setup');
    bad(move(s, 'W' as never, 'e2', 'e4'), 'INVALID_INPUT');
    bad(applyChessAction(s, 'A', { type: 'move', actionId: id(), from: 12, to: 28 }), 'WRONG_STATE');
    ok(rps(s, 'A', 'rock'));
    bad(rps(s, 'A', 'paper'), 'INVALID_PLAY'); // não dá para trocar
    assert.equal(getChessView(s, 'B')!.setup!.opponentPicked, true);
    assert.equal(getChessView(s, 'B')!.setup!.lastRound, null); // jogada de A segue secreta
    ok(rps(s, 'B', 'rock')); // empate
    assert.equal(s.setup!.stage, 'rps');
    assert.equal(s.setup!.lastRound!.winnerId, null);
    assert.deepEqual(s.setup!.picks, {});
    ok(rps(s, 'A', 'paper'));
    ok(rps(s, 'B', 'rock')); // papel vence pedra: A vence
    assert.equal(s.setup!.stage, 'choose');
    assert.equal(s.setup!.winnerId, 'A');
    bad(applyChessAction(s, 'B', { type: 'choose_color', actionId: id(), color: 'w' }), 'NOT_YOUR_TURN');
    ok(applyChessAction(s, 'A', { type: 'choose_color', actionId: id(), color: 'b' }));
    assert.equal(s.phase, 'playing');
    assert.equal(s.blackId, 'A');
    assert.equal(s.whiteId, 'B');
    bad(rps(s, 'A', 'rock'), 'WRONG_STATE');
    ok(applyChessAction(s, 'B', { type: 'move', actionId: id(), from: 12, to: 28 }));
  });

  it('tesoura vence papel, pedra vence tesoura', () => {
    for (const [a, b, winner] of [['scissors', 'paper', 'A'], ['rock', 'scissors', 'A'], ['paper', 'scissors', 'B']] as const) {
      const s = createChess('A', 'B', { rps: true });
      rps(s, 'A', a);
      rps(s, 'B', b);
      assert.equal(s.setup!.winnerId, winner);
    }
  });

  it('abandono durante o Jo-Ken-Po encerra a partida', () => {
    const s = createChess('A', 'B', { rps: true });
    removeChessPlayer(s, 'A');
    assert.deepEqual(s.result, { winnerId: 'B', reason: 'abandon' });
  });
});

describe('xadrez: relógio de torneio', () => {
  const T0 = 1_000_000;
  const mvAt = (s: ChessState, who: 'W' | 'B', from: string, to: string, at: number) =>
    applyChessAction(s, who, { type: 'move', actionId: id(), from: sqOf(from), to: sqOf(to) }, at);

  it('começa com 90 min, desconta o tempo gasto e soma 30 s por lance', () => {
    const s = createChess('W', 'B', { clock: true, now: T0 });
    assert.equal(s.clock!.wMs, 90 * 60_000);
    ok(mvAt(s, 'W', 'e2', 'e4', T0 + 10_000)); // gastou 10 s, ganha 30 s
    assert.equal(s.clock!.wMs, 90 * 60_000 - 10_000 + 30_000);
    assert.equal(s.clock!.bMs, 90 * 60_000);
    ok(mvAt(s, 'B', 'e7', 'e5', T0 + 25_000)); // pretas gastaram 15 s
    assert.equal(s.clock!.bMs, 90 * 60_000 - 15_000 + 30_000);
    const v = getChessView(s, 'W', T0 + 35_000)!;
    assert.equal(v.clock!.running, 'w');
    assert.equal(v.clock!.wMs, 90 * 60_000 + 20_000 - 10_000); // 10 s do lance 2 já corridos
  });

  it('+30 min ao completar o 40º lance de cada jogador', () => {
    const s = createChess('W', 'B', { clock: true, now: T0 });
    s.ply = 76; // 38 lances de cada lado já feitos; vez das brancas (39º)
    ok(mvAt(s, 'W', 'e2', 'e4', T0 + 1000)); // 39º: só o incremento
    assert.equal(s.clock!.wMs, 90 * 60_000 - 1000 + 30_000);
    s.ply = 78;
    ok(mvAt(s, 'B', 'e7', 'e5', T0 + 2000)); // 39º das pretas ainda sem bônus
    assert.equal(s.clock!.bMs, 90 * 60_000 - 1000 + 30_000);
    const t = createChess('W', 'B', { clock: true, now: T0 });
    t.ply = 78; // brancas vão fazer o 40º lance (ply 79)
    ok(mvAt(t, 'W', 'e2', 'e4', T0 + 1000));
    assert.equal(t.clock!.wMs, 90 * 60_000 - 1000 + 30_000 + 30 * 60_000);
    ok(mvAt(t, 'B', 'e7', 'e5', T0 + 2000)); // ply 80: 40º lance das pretas
    assert.equal(t.clock!.bMs, 90 * 60_000 - 1000 + 30_000 + 30 * 60_000);
  });

  it('bandeira cai: vitória do adversário; tickChess e msUntilFlag', () => {
    const s = createChess('W', 'B', { clock: true, now: T0 });
    assert.equal(msUntilFlag(s, T0), 90 * 60_000);
    tickChess(s, T0 + 90 * 60_000 - 1);
    assert.equal(s.phase, 'playing');
    tickChess(s, T0 + 90 * 60_000 + 5);
    assert.deepEqual(s.result, { winnerId: 'B', reason: 'timeout' });
    assert.equal(s.clock!.wMs, 0);
  });

  it('lance feito depois da bandeira é recusado', () => {
    const s = createChess('W', 'B', { clock: true, now: T0 });
    bad(mvAt(s, 'W', 'e2', 'e4', T0 + 91 * 60_000), 'GAME_NOT_ACTIVE');
    assert.equal(s.result!.reason, 'timeout');
  });

  it('tempo esgotado contra adversário sem material para o mate vira empate', () => {
    const t = createChess('W', 'B', { clock: true, fen: '4k3/8/8/8/8/8/P7/4K3 w - - 0 1', now: T0 });
    tickChess(t, T0 + 100 * 60_000); // brancas sem tempo; pretas só com o rei: não dão mate
    assert.deepEqual(t.result, { winnerId: null, reason: 'timeoutdraw' });
    const u = createChess('W', 'B', { clock: true, fen: '4k3/8/8/8/8/8/P7/4K3 b - - 0 1', now: T0 });
    tickChess(u, T0 + 100 * 60_000); // pretas sem tempo; brancas têm peão: vencem
    assert.deepEqual(u.result, { winnerId: 'W', reason: 'timeout' });
  });

  it('o relógio só começa a correr depois que o vencedor escolhe a cor', () => {
    const s = createChess('A', 'B', { rps: true, clock: true });
    assert.equal(msUntilFlag(s, T0), null);
    applyChessAction(s, 'A', { type: 'rps_pick', actionId: id(), choice: 'rock' });
    applyChessAction(s, 'B', { type: 'rps_pick', actionId: id(), choice: 'scissors' });
    applyChessAction(s, 'A', { type: 'choose_color', actionId: id(), color: 'w' }, T0);
    assert.equal(msUntilFlag(s, T0 + 1000), 90 * 60_000 - 1000);
    assert.equal(getChessView(s, 'B', T0 + 1000)!.clock!.running, 'w');
  });
});

