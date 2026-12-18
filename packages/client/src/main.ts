import { playSfx } from './sfx.ts';
import {
  AVATAR_COUNT,
  EMOTE_COOLDOWN_MS,
  COLORS,
  COLOR_LABELS,
  CHESS_NAME,
  TELEFONE_NAME,
  TEL_DRAW_MS,
  TEL_PROMPT_MS,
  TEL_WRITE_MS,
  GAME_NAME,
  HUB_NAME,
  NICKNAME_MAX_LENGTH,
  PRESIDENTE_NAME,
  REMOVE_AFTER_MS,
  STEAL_LABELS,
  ROOM_CODE_LENGTH,
  isWildKind,
  normalizeRoomCode,
  randomAppearance,
  validateTableName,
  validateTablePassword,
  TABLE_NAME_MIN,
  TABLE_NAME_MAX,
  TABLE_PASSWORD_MAX,
} from '@boteco/shared';
import type { ReservedSummary } from '@boteco/shared';
import type { Appearance, Card, ChessClockMode, ChessView, Color, GameId, GameMode, GameView, HardcoreReportItem, StealKind, HallJoinedPayload, HallView, JoinedPayload, PresView, RoomView, SessionInfo, TelView, VoiceSignal } from '@boteco/shared';
import type { HallSession } from '@boteco/shared';
import { h } from './dom.ts';
import {
  api,
  clearSession,
  loadLook,
  loadNickname,
  saveLook,
  loadSession,
  saveNickname,
  saveSession,
  socket,
} from './net.ts';
import type { ChessInput } from './net.ts';
import {
  emptySelection,
  isMyTurn,
  moveCard,
  previewSelection,
  pruneSelection,
  setCardColor,
  toggleCard,
} from './selection.ts';
import type { SelectionPreview, SelectionState } from './selection.ts';
import { GAMES } from './hub/games.ts';
import { HubController } from './hub/index.ts';
import { PresTableController } from './presidente/index.ts';
import { pruneIds } from './presidente/cards.ts';
import { presScreen } from './presidente/screen.ts';
import { chessScreen, formatClock } from './chess/screen.ts';
import { telMsLeft, telScreen, updateTelTimer } from './telefone/screen.ts';
import { padClear, padCommit, padIsStroking, padOnStrokeEnd, padReset, padSetColor, padSetFill, padSetTool, padSetWidth, padStrokes, padTool, padUndo } from './telefone/pad.ts';
import { TableController } from './table/index.ts';
import type { TableSeatInfo } from './table/index.ts';
import { characterEditor, characterThumb } from './character/editor.ts';
import { emotePanelFor } from './character/emotePanel.ts';
import type { EmoteCtx } from './character/emotePanel.ts';
import { BarTube } from './media/bartube.ts';
import { VoiceChat } from './voice/voice.ts';
import { rulebookButton } from './rulebook/book.ts';
import { Legal, themeLabel } from './legal/legal.ts';
import { setTheme, toggleTheme } from './theme.ts';
import { forgetProfile, hasSavedProfile, loadLastCode, loadOwnerKey, saveLastCode, saveOwnerKey } from './profile.ts';
import { filterTables, isFull, seatsLabel } from './reserved.ts';
import './style.css';

const AVATARS = ['🍺', '🍻', '🧉', '⚽', '🎲', '🥃', '🍢', '🍤', '🎸', '🕺', '🐓', '🐶'];
if (AVATARS.length !== AVATAR_COUNT) throw new Error('AVATARS deve ter AVATAR_COUNT itens');

// ---------------------------------------------------------------- estado

const state = {
  ready: false, // primeira tentativa de conexão/retomada concluída
  connected: false,
  busy: false,
  /** Sua vaga na mesa em que está sentado (null = não está sentado). */
  session: null as SessionInfo | null,
  /** Sua vaga no salão e o que se vê dele. */
  hallSession: null as HallSession | null,
  hall: null as HallView | null,
  /** Mostrando a mesa de jogo (true) ou voltou ao salão depois do fim da partida (false). */
  tableView: false,
  /** Janela de personagem aberta no salão. */
  showLook: false,
  room: null as RoomView | null,
  game: null as GameView | null,
  /** Visão do Presidente (quando a sala joga o Presidente) e as cartas escolhidas na mão. */
  pres: null as PresView | null,
  presSelection: [] as string[],
  /** Xadrez: visão, casa selecionada, promoção pendente e confirmação de desistência. */
  chess: null as ChessView | null,
  chessSel: null as number | null,
  chessPromo: null as { from: number; to: number } | null,
  chessResign: false,
  chessClockAt: 0,
  /** Telefone Sem Fio: visão da etapa, instante em que chegou, texto digitado, álbum aberto no fim e etapa já enviada automaticamente. */
  tel: null as TelView | null,
  telAt: 0,
  telText: '',
  telAlbum: 0,
  telAutoKey: '',
  /** Cartas escolhidas para a jogada, na ordem, e as cores dos coringas. */
  selection: emptySelection() as SelectionState,
  /** Fim (Date.now) de cada janela de denúncia de UNO, por jogador; o servidor manda o tempo restante. */
  deadlines: {} as Record<string, number>,
  /** Quando (Date.now) cada jogador desconectado caiu; serve para liberar o botão "Remover" aos 60 s. */
  offlineSince: {} as Record<string, number>,
  nickname: loadNickname(),
  /** Aparência do seu personagem (guardada no navegador). */
  look: loadLook(),
  /** Provocações: quem é o alvo escolhido (null = todos) e até quando o botão fica travado. */
  emoteTarget: null as string | null,
  emoteLockUntil: 0,
  /** Provocações no salão: alvo (id de quem está no salão) e travamento do botão. */
  hallEmoteTarget: null as string | null,
  hallEmoteLockUntil: 0,
  code: '',
  /** Último salão em que este navegador entrou (para voltar com um toque). */
  lastCode: loadLastCode(),
  forgetAsk: false,
  /** Este navegador já tinha um jogador guardado ao abrir (mostra "bem-vindo de volta"). */
  knownPlayer: hasSavedProfile(),
  error: null as string | null,
  notice: null as string | null,
  copied: false,
  /** Hardcore: janela aberta (escolher jogador para passar carta / denunciar roubo). */
  hcDialog: null as null | 'pass' | 'accuse',
  accuseTarget: null as string | null,
  accuseClaim: null as StealKind | null,
  /** Lista com todas as cartas já jogadas (aberta ao tocar no descarte). */
  showHistory: false,
  /** Mesa do salão em que a pessoa tocou (abre a lista de jogos). */
  pickTable: null as number | null,
  /** Mesas Reservadas (lista da entrada) e janelas relacionadas. */
  reserved: { list: [] as ReservedSummary[], persistent: true, loaded: false, loading: false, failed: false, query: '' },
  rModal: null as
    | null
    | { kind: 'reserve' }
    | { kind: 'password'; code: string; name: string; wrong: boolean }
    | { kind: 'ownerkey'; code: string; name: string; key: string }
    | { kind: 'manage' }
    | { kind: 'claim' },
  rForm: { name: '', pass: '', joinPass: '', newName: '', newPass: '', claim: '', delAsk: false, error: null as string | null },
};

/** Código vindo do link de convite (?sala=ABCDE). */
const inviteCode = normalizeRoomCode(new URLSearchParams(location.search).get('sala'));
if (inviteCode) state.code = inviteCode;

const root = document.getElementById('app')!;

/** Salão do bar (Phaser): tocar numa mesa abre a escolha de jogo. */
const hub = new HubController({
  onTable: (id) => {
    state.pickTable = id;
    render();
  },
  onComputer: () => bartube.open(),
  onMove: (x, y) => api.hallMove(x, y),
});

/** Mesa gráfica (Phaser): criada uma vez; tocar no monte compra, tocar no descarte abre o histórico. */
const table = new TableController({
  onDraw: () => {
    if (state.game?.canDraw && !state.busy) void gameAction(() => api.draw(), false);
  },
  onHistory: () => {
    state.showHistory = true;
    render();
  },
  onComputer: () => bartube.open(),
});

/** Mesa gráfica do Presidente (Phaser): criada uma vez, como a do UNO. */
const presTable = new PresTableController({ onComputer: () => bartube.open() });

/** BarTube: vídeo compartilhado da sala (janelas ficam fora da tela redesenhada). */
const bartube = new BarTube();
const mediaApi = {
  add: (url: string) => api.mediaAdd(url),
  next: (uid: number) => api.mediaNext(uid),
  step: (uid: number) => api.mediaStep(uid),
  stop: () => api.mediaStop(),
  ended: (uid: number) => api.mediaEnded(uid),
};

/** Link e janela de privacidade/regras (ficam no <body>). */
new Legal();

/** Chat de voz do salão (painel no <body>, como o BarTube). */
const voice = new VoiceChat();
const voiceApi = {
  join: () => api.voiceJoin(),
  leave: () => api.voiceLeave(),
  signal: (to: string, data: VoiceSignal) => api.voiceSignal(to, data),
};
function attachVoice(): void {
  const me = state.hallSession?.memberId;
  if (!me) return;
  voice.attach(
    voiceApi,
    me,
    (id) => state.hall?.members.find((m) => m.id === id)?.nickname ?? '?',
    (ids) => hub.setSpeaking(ids),
  );
}

const GAME_TITLES: Record<GameId, { name: string; tagline: string }> = {
  uno: { name: GAME_NAME, tagline: 'Cartas, cerveja gelada e a velha rivalidade da mesa.' },
  presidente: { name: PRESIDENTE_NAME, tagline: 'Cubra a mesa, suba de cargo e brinde no fim.' },
  xadrez: { name: CHESS_NAME, tagline: 'Pense antes de mexer, e não derrube o copo do vizinho.' },
  telefone: { name: TELEFONE_NAME, tagline: 'Escreva, desenhe e passe adiante. No fim, ninguém se entende.' },
};

function gameBrand(id: GameId): HTMLElement {
  const g = GAME_TITLES[id];
  return brand(g.name, g.tagline);
}

function setError(message: string | null): void {
  state.error = message;
  state.notice = null;
}

function inviteLink(code: string): string {
  return `${location.origin}/?sala=${code}`;
}

function syncOffline(room: RoomView): void {
  const now = Date.now();
  state.offlineSince = {};
  for (const p of room.players) if (p.offlineMs !== null) state.offlineSince[p.id] = now - p.offlineMs;
}

function setUrlForRoom(code: string | null): void {
  history.replaceState(null, '', code ? `/?sala=${code}` : '/');
}

// ---------------------------------------------------------------- ações

/** Some com a mesa de jogo da tela (o salão continua). */
function resetTable(): void {
  state.session = null;
  state.room = null;
  state.game = null;
  state.pres = null;
  state.presSelection = [];
  resetChess();
  resetTel();
  table.reset();
  presTable.reset();
  state.selection = emptySelection();
  state.deadlines = {};
  state.tableView = false;
  state.showHistory = false;
}

/** Sentou numa mesa: guarda a vaga e mostra a mesa. */
function enterRoom(payload: JoinedPayload): void {
  state.session = payload.session;
  state.room = payload.room;
  syncOffline(payload.room);
  state.tableView = true;
  state.error = null;
  state.notice = null;
}

/** Entrou (ou voltou) ao salão. Se já estava sentado numa mesa, a mesa volta junto. */
function enterHall(payload: HallJoinedPayload): void {
  state.lastCode = payload.hall.code;
  saveLastCode(payload.hall.code);
  saveLook(state.look);
  state.hallSession = payload.session;
  state.hall = payload.hall;
  state.error = null;
  state.notice = null;
  saveSession(payload.session);
  saveNickname(state.nickname);
  setUrlForRoom(payload.hall.code);
  if (payload.table) enterRoom(payload.table);
  else resetTable();
  bartube.attach(mediaApi);
  attachVoice();
}

/** Volta para a entrada (saiu do salão, sessão expirou…). */
function leaveToHome(notice: string | null): void {
  bartube.detach();
  voice.detach();
  clearSession();
  resetTable();
  state.hallSession = null;
  state.hall = null;
  state.code = '';
  state.pickTable = null;
  state.showLook = false;
  state.notice = notice;
  state.copied = false;
  state.rModal = null;
  state.rForm.delAsk = false;
  state.rForm.error = null;
  setUrlForRoom(null);
  void loadReserved();
}

async function createHall(): Promise<void> {
  if (state.busy) return;
  state.busy = true;
  setError(null);
  render();
  const res = await api.hallCreate(state.nickname, state.look);
  state.busy = false;
  if (res.ok) {
    enterHall(res);
    playSfx('hallEnter');
  }
  else setError(res.message);
  render();
}

async function joinHall(fixedCode?: string, password?: string): Promise<void> {
  if (state.busy) return;
  const code = normalizeRoomCode(fixedCode ?? state.code);
  if (!code) {
    setError(`Digite o código do salão (${ROOM_CODE_LENGTH} caracteres).`);
    render();
    return;
  }
  state.busy = true;
  setError(null);
  render();
  const res = await api.hallJoin(code, state.nickname, state.look, password);
  state.busy = false;
  if (res.ok) {
    state.rModal = null;
    state.rForm.joinPass = '';
    enterHall(res);
    playSfx('hallEnter');
  } else if (res.code === 'PASSWORD_REQUIRED' || res.code === 'WRONG_PASSWORD') {
    const known = state.reserved.list.find((t) => t.code === code);
    state.rModal = { kind: 'password', code, name: known?.name ?? `Mesa ${code}`, wrong: res.code === 'WRONG_PASSWORD' };
    state.rForm.joinPass = '';
    state.rForm.error = res.code === 'WRONG_PASSWORD' ? res.message : null;
  } else {
    if (res.code === 'HALL_NOT_FOUND' && code === state.lastCode) {
      state.lastCode = '';
      saveLastCode('');
    }
    setError(res.message);
  }
  render();
}

// ---------------------------------------------------------------- mesas reservadas

async function loadReserved(): Promise<void> {
  if (state.reserved.loading) return;
  state.reserved.loading = true;
  const res = await api.reservedList();
  state.reserved.loading = false;
  if (res.ok) {
    state.reserved.list = res.tables;
    state.reserved.persistent = res.persistent;
    state.reserved.loaded = true;
    state.reserved.failed = false;
  } else {
    state.reserved.failed = true;
  }
  if (!state.hall && !pressedRecently()) render();
}

function pressedRecently(): boolean {
  return pressedAt !== 0 && Date.now() - pressedAt < PRESS_MAX_MS;
}

function openReserve(): void {
  state.rForm.name = '';
  state.rForm.pass = '';
  state.rForm.error = null;
  state.rModal = { kind: 'reserve' };
  render();
}

function closeReservedModal(): void {
  state.rModal = null;
  state.rForm.error = null;
  state.rForm.delAsk = false;
  render();
}

function joinReserved(t: ReservedSummary): void {
  if (t.locked) {
    state.rModal = { kind: 'password', code: t.code, name: t.name, wrong: false };
    state.rForm.joinPass = '';
    state.rForm.error = null;
    render();
  } else void joinHall(t.code);
}

async function reserveTable(): Promise<void> {
  if (state.busy) return;
  const name = validateTableName(state.rForm.name);
  if (!name.ok) { state.rForm.error = name.message; render(); return; }
  const pass = validateTablePassword(state.rForm.pass);
  if (!pass.ok) { state.rForm.error = pass.message; render(); return; }
  if (!state.nickname.trim()) { state.rForm.error = 'Escreva seu apelido antes de reservar a mesa.'; render(); return; }
  state.busy = true;
  state.rForm.error = null;
  render();
  const res = await api.reservedCreate(name.value, pass.value, state.nickname, state.look);
  state.busy = false;
  if (res.ok) {
    saveOwnerKey(res.hall.code, res.ownerKey);
    const keyInfo = { kind: 'ownerkey' as const, code: res.hall.code, name: name.value, key: res.ownerKey };
    enterHall(res);
    playSfx('hallEnter');
    state.rModal = keyInfo;
  } else {
    state.rForm.error = res.message;
  }
  render();
}

async function manageSave(): Promise<void> {
  const hall = state.hall;
  if (!hall?.reserved || state.busy) return;
  const key = loadOwnerKey(hall.code);
  const patch: { name?: string; password?: string | null } = {};
  if (state.rForm.newName.trim()) {
    const n = validateTableName(state.rForm.newName);
    if (!n.ok) { state.rForm.error = n.message; render(); return; }
    patch.name = n.value;
  }
  if (state.rForm.newPass !== '') {
    const p = validateTablePassword(state.rForm.newPass);
    if (!p.ok) { state.rForm.error = p.message; render(); return; }
    patch.password = p.value;
  }
  if (Object.keys(patch).length === 0) { state.rForm.error = 'Nada para mudar: escreva um novo nome ou uma nova senha.'; render(); return; }
  state.busy = true;
  state.rForm.error = null;
  render();
  const res = await api.reservedUpdate(hall.code, key, patch);
  state.busy = false;
  if (res.ok) {
    state.rForm.newName = '';
    state.rForm.newPass = '';
    state.rModal = null;
    state.notice = 'Mesa atualizada.';
  } else state.rForm.error = res.message;
  render();
}

async function manageMakePublic(): Promise<void> {
  const hall = state.hall;
  if (!hall?.reserved || state.busy) return;
  state.busy = true;
  state.rForm.error = null;
  render();
  const res = await api.reservedUpdate(hall.code, loadOwnerKey(hall.code), { password: null });
  state.busy = false;
  if (res.ok) {
    state.rModal = null;
    state.notice = 'A mesa agora é pública (sem senha).';
  } else state.rForm.error = res.message;
  render();
}

async function manageDelete(): Promise<void> {
  const hall = state.hall;
  if (!hall?.reserved || state.busy) return;
  if (!state.rForm.delAsk) { state.rForm.delAsk = true; render(); return; }
  state.busy = true;
  state.rForm.error = null;
  render();
  const res = await api.reservedDelete(hall.code, loadOwnerKey(hall.code));
  state.busy = false;
  if (res.ok) {
    saveOwnerKey(hall.code, '');
    state.rModal = null;
    state.rForm.delAsk = false;
    state.notice = 'Reserva cancelada. O salão continua aberto até todos saírem.';
  } else state.rForm.error = res.message;
  render();
}

function claimOwner(): void {
  const hall = state.hall;
  if (!hall?.reserved) return;
  const key = state.rForm.claim.trim();
  if (key.length < 8) { state.rForm.error = 'Cole a chave de dono inteira.'; render(); return; }
  saveOwnerKey(hall.code, key);
  state.rForm.claim = '';
  state.rForm.error = null;
  state.rModal = { kind: 'manage' };
  render();
}

async function copyText(text: string, ask: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    state.copied = true;
    render();
    setTimeout(() => { state.copied = false; render(); }, 1800);
  } catch {
    window.prompt(ask, text);
  }
}

/** Apaga o que este navegador guarda do jogador (apelido, personagem, visual, som, último salão). */
function forgetMe(): void {
  setTheme('classic'); // antes de apagar: setTheme grava a escolha
  forgetProfile();
  state.nickname = '';
  state.look = randomAppearance();
  state.lastCode = '';
  state.forgetAsk = false;
  state.knownPlayer = false;
  setError(null);
  render();
}

/** Sai do salão (e da mesa, se estiver sentado) e volta para a entrada. */
async function leaveHall(): Promise<void> {
  if (state.busy) return;
  state.busy = true;
  render();
  await api.hallLeave(); // mesmo que falhe, voltamos; o servidor limpa por tempo
  state.busy = false;
  leaveToHome(null);
  render();
}

/** Senta numa mesa do salão (mesa livre: abre o jogo escolhido; mesa em espera: entra nela). */
async function sitTable(tableId: number, gameId?: GameId): Promise<void> {
  state.pickTable = null;
  if (state.busy) return;
  state.busy = true;
  setError(null);
  render();
  const res = await api.hallSit(tableId - 1, gameId);
  state.busy = false;
  if (res.ok) enterRoom(res);
  else setError(res.message);
  render();
}

/** Levanta da mesa e fica no salão (no meio da partida, vale como abandono). */
async function leaveRoom(): Promise<void> {
  if (state.busy) return;
  state.busy = true;
  render();
  await api.leave(); // mesmo que falhe, voltamos ao salão; o servidor acerta por tempo
  state.busy = false;
  resetTable();
  render();
}

async function startGame(): Promise<void> {
  if (state.busy) return;
  state.busy = true;
  setError(null);
  render();
  const res = await api.start();
  state.busy = false;
  if (!res.ok) setError(res.message);
  render();
}

/** Envia uma ação de jogo. O servidor decide; se recusar, mostramos o motivo. */
async function gameAction(
  send: () => ReturnType<typeof api.draw>,
  clearSelectionOnSuccess = true,
): Promise<void> {
  if (state.busy) return;
  state.busy = true;
  setError(null);
  render();
  const res = await send();
  state.busy = false;
  // DUPLICATE_ACTION = o servidor já tinha processado: não é erro para o jogador.
  if (!res.ok && res.code !== 'DUPLICATE_ACTION') setError(res.message);
  if (res.ok && clearSelectionOnSuccess) state.selection = emptySelection();
  render();
}

/** Envia uma ação do Presidente. O servidor decide; se recusar, mostramos o motivo. */
async function presAction(send: () => ReturnType<typeof api.presPass>, clearSelectionOnSuccess = true): Promise<void> {
  if (state.busy) return;
  state.busy = true;
  setError(null);
  render();
  const res = await send();
  state.busy = false;
  if (!res.ok && res.code !== 'DUPLICATE_ACTION') setError(res.message);
  if (res.ok && clearSelectionOnSuccess) state.presSelection = [];
  render();
}

function togglePresCard(id: string): void {
  state.presSelection = state.presSelection.includes(id)
    ? state.presSelection.filter((x) => x !== id)
    : [...state.presSelection, id];
  setError(null);
  render();
}

/** UNO e denúncia são urgentes (prazo de 3 s): não esperam outra ação em andamento. */
async function fastAction(send: () => ReturnType<typeof api.draw>): Promise<void> {
  const res = await send();
  if (!res.ok && res.code !== 'DUPLICATE_ACTION') setError(res.message);
  else if (res.ok) setError(null);
  render();
}

function toggleSelect(card: Card): void {
  state.selection = toggleCard(state.selection, card.id);
  setError(null);
  render();
}

async function confirmPlay(): Promise<void> {
  if (!state.game) return;
  const preview = previewSelection(state.game, state.selection);
  if (!preview.canConfirm) return;
  const ids = preview.cards.map((c) => c.id);
  const colors = preview.colors.length > 0 ? preview.colors : undefined;
  if (state.game.hc?.armed && preview.message?.startsWith('🕵️')) {
    await gameAction(() => api.hc({ kind: 'steal_play', cardIds: ids, chosenColors: colors }));
    return;
  }
  await gameAction(() => api.play(ids, colors));
}

/** Ação do modo Hardcore (ROUBAR, esconder, passar carta, denunciar...). */
async function hcAction(send: () => ReturnType<typeof api.draw>, clearSelection = false): Promise<void> {
  const res = await send();
  if (!res.ok && res.code !== 'DUPLICATE_ACTION') setError(res.message);
  else {
    setError(null);
    if (clearSelection) state.selection = emptySelection();
  }
  render();
}

async function setRoomMode(mode: GameMode): Promise<void> {
  if (state.busy) return;
  state.busy = true;
  const res = await api.setMode(mode);
  state.busy = false;
  if (!res.ok) setError(res.message);
  render();
}

async function setRoomClock(clock: ChessClockMode): Promise<void> {
  if (state.busy) return;
  state.busy = true;
  const res = await api.setClock(clock);
  state.busy = false;
  if (!res.ok) setError(res.message);
  render();
}

async function removeOffline(playerId: string): Promise<void> {
  await gameAction(() => api.remove(playerId), false);
}

/** Texto e estado do botão "Remover": só habilita depois de 60 s com o jogador desconectado. */
function syncRemoveButton(el: HTMLButtonElement): void {
  const left = Number(el.dataset.enableAt) - Date.now();
  el.disabled = left > 0;
  el.textContent = left > 0 ? `Remover (${Math.ceil(left / 1000)}s)` : 'Remover';
}

async function backToLobby(): Promise<void> {
  if (state.busy) return;
  state.busy = true;
  setError(null);
  render();
  const res = await api.lobby();
  state.busy = false;
  if (!res.ok) setError(res.message);
  render();
}

async function copyInvite(): Promise<void> {
  if (!state.hall) return;
  const link = inviteLink(state.hall.code);
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title: HUB_NAME, text: 'Bora para o salão do Bar da Li?', url: link });
      return;
    }
    await navigator.clipboard.writeText(link);
    state.copied = true;
    render();
    setTimeout(() => {
      state.copied = false;
      render();
    }, 2000);
  } catch {
    window.prompt('Copie o link do salão:', link);
  }
}

// ---------------------------------------------------------------- telas

function brand(title: string = GAME_NAME, tagline = 'Cartas, cerveja gelada e a velha rivalidade da mesa.'): HTMLElement {
  return h(
    'header',
    { class: 'brand' },
    h('div', { class: 'brand-mug', 'aria-hidden': 'true' }, '🍺'),
    h('h1', {}, title),
    h('p', { class: 'tagline' }, tagline),
  );
}

/** O salão: mesas, gente sentada e em pé, computador do BarTube. Tocar numa mesa abre as opções dela. */
function hallScreen(hall: HallView): HTMLElement {
  const meId = state.hallSession?.memberId ?? null;
  hub.setHall(hall, meId);
  hub.setBlocked(state.pickTable !== null || state.showLook);
  const wrap = h('div', { class: 'hub-wrap' });
  hub.mount(wrap);
  hub.start();
  const pick = (id: number) => () => {
    state.pickTable = id;
    render();
  };
  return h(
    'main',
    { class: 'screen hub-screen fit-screen' },
    h(
      'div',
      { class: 'fit-head' },
      brand(HUB_NAME, 'Sente numa mesa e bora jogar.'),
      h(
        'section',
        { class: 'hall-bar' },
        h('button', { type: 'button', class: 'secondary leave-hall', disabled: state.busy, onClick: () => void leaveHall() }, '🚪 Sair do salão'),
        hall.reserved
          ? h('span', { class: 'hall-code reserved-name' }, `🍷 ${hall.reserved.name}${hall.reserved.locked ? ' 🔒' : ''} · `, h('strong', {}, hall.code))
          : h('span', { class: 'hall-code' }, 'Salão ', h('strong', {}, hall.code)),
        h('span', { class: 'muted small' }, `${hall.members.length}/${hall.maxMembers} no salão`),
        h('button', { type: 'button', class: 'secondary', onClick: () => void copyInvite() }, state.copied ? '✔ Link copiado!' : hall.reserved ? 'Copiar link da mesa' : 'Copiar link do salão'),
        hall.reserved &&
          (loadOwnerKey(hall.code)
            ? h('button', { type: 'button', class: 'secondary', onClick: () => { state.rForm.error = null; state.rModal = { kind: 'manage' }; render(); } }, '⚙️ Gerenciar')
            : h('button', { type: 'button', class: 'link-btn', title: 'Tenho a chave de dono desta mesa', onClick: () => { state.rForm.error = null; state.rModal = { kind: 'claim' }; render(); } }, '🔑 Sou o dono')),
      ),
    ),
    banner(),
    h(
      'div',
      { class: 'fit-body' },
      h(
        'div',
        { class: 'fit-main' },
        wrap,
        // Botões das mesas: sempre presentes para teclado/leitor de tela (visíveis só se o desenho não carregar).
        h(
          'nav',
          { class: hub.unavailable ? 'table-buttons' : 'sr-only', 'aria-label': 'Mesas do salão' },
          ...[1, 2, 3, 4, 5].map((id) => h('button', { type: 'button', class: 'secondary', onClick: pick(id) }, `Mesa ${id}`)),
        ),
      ),
      h(
        'div',
        { class: 'fit-side' },
        emotePanelFor(hall.members.map((m) => m.id), meId ?? '', (id) => hall.members.find((m) => m.id === id)?.nickname ?? '?', hallEmoteCtx()),
        state.room && tablePanel(hall, state.room),
        h(
          'div',
          { class: 'hall-actions' },
          h('button', { type: 'button', class: 'secondary', onClick: () => { state.showLook = true; render(); } }, '🧑 Meu personagem'),
          h('button', { type: 'button', class: 'secondary', title: 'Trocar o visual do bar (clássico, neon, cabaré)', onClick: () => { toggleTheme(); render(); } }, themeLabel()),
        ),
      ),
    ),
    state.pickTable !== null && tableModal(hall, state.pickTable),
    state.showLook && lookModal(),
    state.rModal && reservedModal(),
  );
}

/** Painel de provocações do salão (vale para quem está em pé ou sentado). */
function hallEmoteCtx(): EmoteCtx {
  return {
    target: state.hallEmoteTarget,
    locked: Date.now() < state.hallEmoteLockUntil,
    onTarget: (id) => {
      state.hallEmoteTarget = id;
      render();
    },
    onSend: (emoji) => void sendHallEmote(emoji),
  };
}

async function sendHallEmote(emoji: string): Promise<void> {
  if (Date.now() < state.hallEmoteLockUntil) return;
  state.hallEmoteLockUntil = Date.now() + EMOTE_COOLDOWN_MS;
  setTimeout(render, EMOTE_COOLDOWN_MS + 50);
  render();
  const res = await api.hallEmote(emoji, state.hallEmoteTarget);
  if (!res.ok) {
    state.hallEmoteLockUntil = 0;
    setError(res.message);
    render();
  }
}

function closeModal(): void {
  state.pickTable = null;
  state.showLook = false;
  render();
}

/** Janela de personagem do salão. */
function lookModal(): HTMLElement {
  return h(
    'div',
    { class: 'modal-back', onClick: closeModal },
    h(
      'div',
      { class: 'modal wide', role: 'dialog', 'aria-label': 'Seu personagem', onClick: (e: Event) => e.stopPropagation() },
      h('h3', {}, 'Seu personagem'),
      characterEditor(state.look, changeLook),
      h('button', { type: 'button', class: 'primary wide', onClick: closeModal }, 'Pronto'),
    ),
  );
}

/** O que dá para fazer ao tocar numa mesa: abrir um jogo, sentar numa mesa em espera ou só ver. */
function tableModal(hall: HallView, tableId: number): HTMLElement {
  const info = hall.tables[tableId - 1];
  const me = hall.members.find((m) => m.id === state.hallSession?.memberId);
  const nameOf = (id: string) => hall.members.find((m) => m.id === id)?.nickname ?? '?';
  const body: Array<HTMLElement | false> = [];

  if (me && me.table !== null) {
    body.push(h('p', { class: 'muted' }, me.table === tableId - 1 ? 'Você já está sentado nesta mesa.' : `Você já está sentado na Mesa ${me.table + 1}. Levante antes de trocar de mesa.`));
  } else if (!info || info.status === 'free') {
    body.push(
      h('p', { class: 'muted small' }, 'Qual jogo vai rolar?'),
      h(
        'ul',
        { class: 'game-list' },
        ...GAMES.map((g) =>
          h(
            'li',
            {},
            h(
              'button',
              { type: 'button', class: 'game-option', disabled: state.busy, onClick: () => void sitTable(tableId, g.id) },
              h('span', { class: 'game-icon', 'aria-hidden': 'true' }, g.icon),
              h('span', { class: 'game-text' }, h('strong', {}, g.name), h('small', {}, g.description)),
            ),
          ),
        ),
      ),
    );
  } else if (info.status === 'lobby') {
    const g = info.gameId ? GAMES.find((x) => x.id === info.gameId) : undefined;
    body.push(
      h('p', {}, h('strong', {}, g?.name ?? 'Jogo'), ` — aguardando jogadores (${info.memberIds.length}/${info.maxPlayers})`),
      h('p', { class: 'muted small' }, info.memberIds.map(nameOf).join(', ')),
      h(
        'button',
        { type: 'button', class: 'primary wide', disabled: state.busy || info.memberIds.length >= info.maxPlayers, onClick: () => void sitTable(tableId) },
        info.memberIds.length >= info.maxPlayers ? 'Mesa cheia' : 'Sentar nesta mesa',
      ),
    );
  } else {
    body.push(h('p', { class: 'muted' }, info.status === 'playing' ? 'Esta mesa já está jogando. Dá para entrar quando a partida acabar e a mesa voltar a esperar.' : 'Esta mesa acabou de jogar e ainda não voltou a esperar jogadores.'));
  }

  return h(
    'div',
    { class: 'modal-back', onClick: closeModal },
    h(
      'div',
      { class: 'modal', role: 'dialog', 'aria-label': `Mesa ${tableId}`, onClick: (e: Event) => e.stopPropagation() },
      h('h3', {}, `Mesa ${tableId}`),
      ...body,
      h('button', { type: 'button', class: 'secondary', onClick: closeModal }, 'Voltar ao salão'),
    ),
  );
}

/** Painel de quem está sentado: jogadores da mesa, iniciar a partida e levantar. */
function tablePanel(hall: HallView, room: RoomView): HTMLElement {
  const me = state.session?.playerId;
  const amHost = room.hostId === me;
  const count = room.players.length;
  const mine = hall.members.find((m) => m.id === state.hallSession?.memberId);
  const number = mine && mine.table !== null ? mine.table + 1 : '?';
  const standBtn = h('button', { type: 'button', class: 'link', disabled: state.busy, onClick: () => void leaveRoom() }, 'Levantar da mesa');

  if (room.status !== 'lobby') {
    return h(
      'section',
      { class: 'card table-panel' },
      h('h2', {}, `Mesa ${number} — ${GAME_TITLES[room.gameId].name}`),
      h('p', { class: 'muted' }, room.status === 'playing' ? 'A partida está em andamento.' : 'Partida encerrada.'),
      h('ul', { class: 'players' }, ...room.players.map((p) => playerRow(room, p, p.id === me))),
      room.status === 'playing' && h('button', { type: 'button', class: 'primary wide', onClick: () => { state.tableView = true; render(); } }, 'Voltar à partida'),
      room.status === 'finished' && amHost && h('button', { type: 'button', class: 'primary wide', disabled: state.busy, onClick: () => void backToLobby() }, 'Jogar novamente'),
      room.status === 'finished' && !amHost && h('p', { class: 'muted small center' }, 'Aguardando o anfitrião da mesa chamar outra partida…'),
      standBtn,
    );
  }

  let startHint: string | null = null;
  if (count < room.minPlayers) startHint = `Aguardando mais ${room.minPlayers - count} jogador(es)…`;
  else if (room.players.some((p) => !p.connected)) startHint = 'Há jogadores reconectando…';
  const canStart = amHost && startHint === null && !state.busy;

  return h(
    'section',
    { class: 'card table-panel' },
    h('h2', {}, `Mesa ${number} — ${GAME_TITLES[room.gameId].name}`, room.gameId === 'uno' && room.mode === 'hardcore' && h('span', { class: 'badge hc-badge' }, '🕵️ Hardcore'), room.gameId === 'xadrez' && room.clock === 'classic' && h('span', { class: 'badge hc-badge' }, '⏱️ Relógio')),
    h('p', { class: 'muted small tip' }, 'Quem estiver no salão pode sentar nesta mesa tocando nela.'),
    h('h3', {}, 'Jogadores ', h('span', { class: 'count' }, `${count}/${room.maxPlayers}`)),
    h('ul', { class: 'players' }, ...room.players.map((p) => playerRow(room, p, p.id === me))),
    h(
      'p',
      { class: 'muted small' },
      room.gameId === 'telefone'
        ? 'Cada um começa um álbum com uma frase; os álbuns passam de mão em mão, alternando desenhar e descrever. No fim, os álbuns são revelados.'
        : room.gameId === 'xadrez'
        ? 'Xadrez com as regras oficiais. As cores são sorteadas e trocam a cada nova partida.'
        : room.gameId === 'presidente'
        ? `Esta partida usará ${room.deckCount === 1 ? '1 baralho completo' : '2 baralhos completos'}, com os coringas.`
        : `Esta partida usará ${room.deckCount === 1 ? '1 baralho' : '2 baralhos'}.`,
    ),
    amHost
      ? h(
          'div',
          { class: 'actions' },
          h(
            'div',
            { class: 'row start-row' },
            h('button', { type: 'button', class: 'primary wide', disabled: !canStart, onClick: () => void startGame() }, 'Iniciar partida'),
            room.gameId === 'uno' &&
              h(
                'button',
                {
                  type: 'button',
                  class: `secondary hc-toggle${room.mode === 'hardcore' ? ' on' : ''}`,
                  'aria-pressed': String(room.mode === 'hardcore'),
                  title: 'Modo Hardcore: vale roubar! Use ROUBAR e torça para ninguém denunciar.',
                  disabled: state.busy,
                  onClick: () => void setRoomMode(room.mode === 'hardcore' ? 'standard' : 'hardcore'),
                },
                '🕵️ Hardcore',
              ),
            room.gameId === 'xadrez' &&
              h(
                'button',
                {
                  type: 'button',
                  class: `secondary hc-toggle clock-toggle${room.clock === 'classic' ? ' on' : ''}`,
                  'aria-pressed': String(room.clock === 'classic'),
                  title: 'Relógio de torneio: 90 min + 30 s por lance, mais 30 min no 40º lance.',
                  disabled: state.busy,
                  onClick: () => void setRoomClock(room.clock === 'classic' ? 'none' : 'classic'),
                },
                '⏱️ Relógio',
              ),
          ),
          startHint && h('p', { class: 'muted small center' }, startHint),
        )
      : h('p', { class: 'muted center' }, 'Aguardando o anfitrião da mesa iniciar a partida…'),
    standBtn,
  );
}

function banner(): HTMLElement | null {
  if (state.error) return h('div', { class: 'msg error', role: 'alert' }, state.error);
  if (state.notice) return h('div', { class: 'msg info', role: 'status' }, state.notice);
  return null;
}

/** Entrada: três setores (Você · Salão rápido · Mesas Reservadas); em tela larga ficam lado a lado. */
function entryScreen(): HTMLElement {
  const nick = h('input', {
    id: 'nick',
    type: 'text',
    value: state.nickname,
    maxlength: NICKNAME_MAX_LENGTH * 2,
    placeholder: 'Ex.: Zé da Esquina',
    autocomplete: 'nickname',
    autocapitalize: 'words',
    onInput: (e: Event) => {
      state.nickname = (e.target as HTMLInputElement).value;
      saveNickname(state.nickname);
    },
  });
  const code = h('input', {
    id: 'code',
    type: 'text',
    value: state.code,
    maxlength: 12,
    placeholder: 'ABCDE',
    autocomplete: 'off',
    autocapitalize: 'characters',
    spellcheck: false,
    class: 'code-input',
    onInput: (e: Event) => {
      state.code = (e.target as HTMLInputElement).value;
    },
  });

  const submitJoin = (e: Event) => {
    e.preventDefault();
    void joinHall();
  };

  const hasInvite = Boolean(inviteCode);
  const returning = !hasInvite && state.knownPlayer && state.nickname.trim() !== '';
  const quickCode = !hasInvite && state.lastCode ? state.lastCode : '';
  const noNick = !state.nickname.trim();

  const youCard = h(
    'section',
    { class: 'card sector sector-you', 'aria-label': 'Você' },
    h('h2', {}, '👤 Você'),
    h('label', { for: 'nick' }, 'Seu apelido'),
    nick,
    characterEditor(state.look, changeLook),
    hasSavedProfile() &&
      h(
        'p',
        { class: 'center forget' },
        h(
          'button',
          {
            type: 'button',
            class: `link-btn${state.forgetAsk ? ' danger' : ''}`,
            title: 'Apaga deste aparelho o apelido, o personagem, o visual, o som e o último salão.',
            onClick: () => {
              if (state.forgetAsk) forgetMe();
              else {
                state.forgetAsk = true;
                render();
              }
            },
          },
          state.forgetAsk ? 'Confirmar: esquecer meus dados' : 'Não sou eu / esquecer meus dados neste aparelho',
        ),
      ),
  );

  const quickCard = h(
    'section',
    { class: 'card sector sector-quick', 'aria-label': 'Salão rápido' },
    h('h2', {}, '🍻 Salão rápido'),
    h('p', { class: 'muted small' }, 'Salão de uma noite só: abre, joga e some quando todos saírem.'),
    hasInvite && h('p', { class: 'invite-hint' }, `Você foi convidado para o salão `, h('strong', {}, inviteCode!), '.'),
    quickCode &&
      h(
        'button',
        { type: 'button', class: 'primary wide quick-return', disabled: state.busy || noNick, onClick: () => void joinHall(quickCode) },
        `↩️ Voltar ao salão ${quickCode}`,
      ),
    h(
      'form',
      { class: 'join-form', onSubmit: submitJoin },
      h('label', { for: 'code' }, 'Entrar com código'),
      h('div', { class: 'row' }, code, h('button', { type: 'submit', class: hasInvite ? 'primary' : 'secondary', disabled: state.busy }, 'Entrar')),
    ),
    h('div', { class: 'divider' }, h('span', {}, 'ou')),
    h(
      'button',
      { type: 'button', class: hasInvite ? 'secondary wide' : 'primary wide', disabled: state.busy, onClick: () => void createHall() },
      'Criar salão',
    ),
    h('p', { class: 'muted small center' }, 'Cabem até 12 pessoas. Quem criar manda o link para os amigos.'),
  );

  return h(
    'main',
    { class: 'screen entry-screen' },
    brand(HUB_NAME, hasInvite ? 'Você foi convidado para o salão do bar.' : returning ? `Bem-vindo de volta, ${state.nickname.trim()}!` : 'Monte seu personagem e abra um salão para jogar com os amigos.'),
    banner(),
    h('div', { class: 'entry-grid' }, youCard, quickCard, reservedCard(noNick)),
    state.rModal && reservedModal(),
  );
}

/** Setor "Mesas Reservadas": lista das mesas fixas + botão para reservar a sua. */
function reservedCard(noNick: boolean): HTMLElement {
  const r = state.reserved;
  const shown = filterTables(r.list, r.query);
  const rows = shown.map((t) => {
    const full = isFull(t);
    return h(
      'li',
      { class: `rtable${full ? ' full' : ''}` },
      h(
        'div',
        { class: 'rtable-info' },
        h('strong', { class: 'rtable-name' }, t.locked ? `🔒 ${t.name}` : t.name),
        h('small', { class: 'muted' }, `${seatsLabel(t)} · ${t.code}`),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'secondary rtable-go',
          disabled: state.busy || full || noNick,
          title: noNick ? 'Escreva seu apelido primeiro.' : undefined,
          onClick: () => joinReserved(t),
        },
        full ? 'Lotada' : 'Entrar',
      ),
    );
  });
  return h(
    'section',
    { class: 'card sector sector-reserved', 'aria-label': 'Mesas Reservadas' },
    h(
      'div',
      { class: 'sector-head' },
      h('h2', {}, '🍷 Mesas Reservadas'),
      h('button', { type: 'button', class: 'link-btn', title: 'Atualizar a lista', disabled: r.loading, onClick: () => void loadReserved() }, r.loading ? '…' : '↻ Atualizar'),
    ),
    h('p', { class: 'muted small' }, 'Salões fixos com nome (e senha, se o dono quiser). A mesa continua lá mesmo depois que todos saem.'),
    r.list.length > 5 &&
      h('input', {
        id: 'rsearch',
        type: 'search',
        class: 'rsearch',
        value: r.query,
        placeholder: 'Buscar por nome ou código',
        autocomplete: 'off',
        onInput: (e: Event) => {
          r.query = (e.target as HTMLInputElement).value;
          render();
        },
      }),
    !r.loaded && !r.failed && h('p', { class: 'muted center' }, 'Carregando as mesas…'),
    r.failed && h('p', { class: 'muted center' }, 'Não deu para carregar a lista agora. Toque em ↻ Atualizar.'),
    r.loaded && r.list.length === 0 && h('p', { class: 'muted center rtable-empty' }, 'Ainda não há mesas reservadas. Seja o primeiro!'),
    r.loaded && r.list.length > 0 && shown.length === 0 && h('p', { class: 'muted center' }, 'Nenhuma mesa com esse nome.'),
    rows.length > 0 && h('ul', { class: 'rtable-list' }, ...rows),
    r.loaded && !r.persistent && h('p', { class: 'msg info small' }, 'Atenção: este servidor ainda não guarda as mesas de forma permanente; elas somem se ele reiniciar.'),
    h('button', { type: 'button', class: 'primary wide reserve-btn', disabled: state.busy, onClick: openReserve }, '➕ Reservar uma mesa'),
  );
}

function modalShell(label: string, ...children: Array<HTMLElement | false | null>): HTMLElement {
  return h(
    'div',
    { class: 'modal-back', onClick: closeReservedModal },
    h('div', { class: 'modal', role: 'dialog', 'aria-label': label, onClick: (e: Event) => e.stopPropagation() }, ...children),
  );
}

function formError(): HTMLElement | null {
  return state.rForm.error ? h('div', { class: 'msg error', role: 'alert' }, state.rForm.error) : null;
}

function textField(id: string, label: string, value: string, onInput: (v: string) => void, opts: { type?: string; placeholder?: string; max?: number } = {}): HTMLElement[] {
  return [
    h('label', { for: id }, label),
    h('input', {
      id,
      type: opts.type ?? 'text',
      value,
      maxlength: opts.max,
      placeholder: opts.placeholder,
      autocomplete: 'off',
      spellcheck: false,
      onInput: (e: Event) => onInput((e.target as HTMLInputElement).value),
    }),
  ];
}

/** Janelas das Mesas Reservadas: reservar, senha, chave de dono, gerenciar, "sou o dono". */
function reservedModal(): HTMLElement | null {
  const m = state.rModal;
  if (!m) return null;
  const f = state.rForm;
  const cancel = h('button', { type: 'button', class: 'secondary', onClick: closeReservedModal }, 'Cancelar');

  if (m.kind === 'reserve') {
    return modalShell(
      'Reservar uma mesa',
      h('h3', {}, '🍷 Reservar uma mesa'),
      h('p', { class: 'muted small' }, 'Vira um salão fixo, com um nome e um código que você compartilha. Cabem 12 pessoas por vez.'),
      formError(),
      h(
        'form',
        { class: 'modal-form', onSubmit: (e: Event) => { e.preventDefault(); void reserveTable(); } },
        ...textField('rname', `Nome da mesa (${TABLE_NAME_MIN}–${TABLE_NAME_MAX} letras)`, f.name, (v) => { f.name = v; }, { max: TABLE_NAME_MAX * 2, placeholder: 'Ex.: Turma da sexta' }),
        ...textField('rpass', 'Senha (deixe vazio para mesa pública)', f.pass, (v) => { f.pass = v; }, { type: 'password', max: TABLE_PASSWORD_MAX * 2, placeholder: 'opcional' }),
        !state.reserved.persistent && h('p', { class: 'msg info small' }, 'Este servidor ainda não guarda mesas de forma permanente: ela pode sumir se ele reiniciar.'),
        h('div', { class: 'modal-actions' }, cancel, h('button', { type: 'submit', class: 'primary', disabled: state.busy }, 'Reservar e entrar')),
      ),
    );
  }

  if (m.kind === 'password') {
    return modalShell(
      'Senha da mesa',
      h('h3', {}, `🔒 ${m.name}`),
      h('p', { class: 'muted small' }, 'Esta mesa tem senha. Peça para quem reservou.'),
      formError(),
      h(
        'form',
        { class: 'modal-form', onSubmit: (e: Event) => { e.preventDefault(); if (!f.joinPass) { f.error = 'Digite a senha da mesa.'; render(); return; } void joinHall(m.code, f.joinPass); } },
        ...textField('jpass', 'Senha', f.joinPass, (v) => { f.joinPass = v; }, { type: 'password', max: TABLE_PASSWORD_MAX * 2 }),
        h('div', { class: 'modal-actions' }, cancel, h('button', { type: 'submit', class: 'primary', disabled: state.busy }, 'Entrar')),
      ),
    );
  }

  if (m.kind === 'ownerkey') {
    return modalShell(
      'Mesa reservada',
      h('h3', {}, '✅ Mesa reservada!'),
      h('p', {}, h('strong', {}, m.name), ' · código ', h('strong', {}, m.code)),
      h('p', { class: 'muted small' }, 'Compartilhe o link ou o código com os amigos. Para entrar numa mesa com senha, eles também precisam da senha.'),
      h('p', { class: 'muted small' }, 'Sua chave de dono (para mudar o nome/senha ou cancelar a mesa em outro aparelho). Guarde num lugar seguro: ela não aparece de novo.'),
      h('code', { class: 'owner-key', id: 'ownerkey' }, m.key),
      h(
        'div',
        { class: 'modal-actions wrap' },
        h('button', { type: 'button', class: 'secondary', onClick: () => void copyText(inviteLink(m.code), 'Copie o link da mesa:') }, 'Copiar link'),
        h('button', { type: 'button', class: 'secondary', onClick: () => void copyText(m.key, 'Copie a chave de dono:') }, 'Copiar chave'),
        h('button', { type: 'button', class: 'primary', onClick: closeReservedModal }, 'Entendi'),
      ),
    );
  }

  if (m.kind === 'claim') {
    return modalShell(
      'Sou o dono',
      h('h3', {}, '🔑 Sou o dono desta mesa'),
      h('p', { class: 'muted small' }, 'Cole a chave de dono que apareceu quando a mesa foi reservada.'),
      formError(),
      h(
        'form',
        { class: 'modal-form', onSubmit: (e: Event) => { e.preventDefault(); claimOwner(); } },
        ...textField('claimkey', 'Chave de dono', f.claim, (v) => { f.claim = v; }, { max: 200 }),
        h('div', { class: 'modal-actions' }, cancel, h('button', { type: 'submit', class: 'primary' }, 'Confirmar')),
      ),
    );
  }

  // gerenciar
  const hall = state.hall;
  const info = hall?.reserved;
  if (!hall || !info) return null;
  return modalShell(
    'Gerenciar mesa',
    h('h3', {}, '⚙️ Gerenciar a mesa'),
    h('p', {}, h('strong', {}, info.name), info.locked ? ' · 🔒 com senha' : ' · pública', ' · código ', h('strong', {}, hall.code)),
    formError(),
    h(
      'form',
      { class: 'modal-form', onSubmit: (e: Event) => { e.preventDefault(); void manageSave(); } },
      ...textField('newname', 'Novo nome (vazio = manter)', f.newName, (v) => { f.newName = v; }, { max: TABLE_NAME_MAX * 2 }),
      ...textField('newpass', 'Nova senha (vazio = manter)', f.newPass, (v) => { f.newPass = v; }, { type: 'password', max: TABLE_PASSWORD_MAX * 2 }),
      h('div', { class: 'modal-actions wrap' }, h('button', { type: 'button', class: 'secondary', onClick: closeReservedModal }, 'Fechar'), h('button', { type: 'submit', class: 'primary', disabled: state.busy }, 'Salvar')),
    ),
    info.locked && h('button', { type: 'button', class: 'secondary wide', disabled: state.busy, onClick: () => void manageMakePublic() }, '🔓 Tornar pública (tirar a senha)'),
    h(
      'button',
      { type: 'button', class: `wide ${f.delAsk ? 'danger' : 'secondary'}`, disabled: state.busy, onClick: () => void manageDelete() },
      f.delAsk ? 'Confirmar: cancelar a reserva desta mesa' : '🗑️ Cancelar a reserva (apagar a mesa)',
    ),
  );
}

function playerRow(_room: RoomView, p: RoomView['players'][number], isMe: boolean): HTMLElement {
  return h(
    'li',
    { class: `player${p.connected ? '' : ' offline'}` },
    h('span', { class: 'avatar thumb-wrap', 'aria-hidden': 'true' }, characterThumb(isMe ? state.look : p.look)),
    h('span', { class: 'name' }, p.nickname, isMe && h('em', {}, ' (você)')),
    p.isHost && h('span', { class: 'badge host' }, 'Anfitrião'),
    !p.connected && h('span', { class: 'badge off' }, 'Reconectando…'),
  );
}

/** Muda o personagem: guarda no navegador e avisa o salão (e a mesa, se a partida ainda não começou). */
function changeLook(next: Appearance): void {
  state.look = next;
  saveLook(next);
  render();
  if (state.hall) void api.hallLook(next);
}

/** Tela da partida (a mesa de jogo). O lobby da mesa fica no salão. */
function roomScreen(room: RoomView): HTMLElement {
  if (room.gameId === 'telefone' && state.tel) return telGameScreen(room, state.tel);
  if (room.gameId === 'xadrez' && state.chess) return chessGameScreen(room, state.chess);
  if (room.gameId === 'presidente' && state.pres) return presGameScreen(room, state.pres);
  if (room.gameId === 'uno' && state.game) return gameScreen(room, state.game);
  return h(
    'main',
    { class: 'screen' },
    gameBrand(room.gameId),
    h(
      'section',
      { class: 'card' },
      banner(),
      h('h2', {}, room.status === 'playing' ? 'Partida em andamento' : 'Partida encerrada'),
      h('p', { class: 'muted' }, room.status === 'playing' ? 'Carregando a mesa…' : 'Os jogadores continuam na mesa.'),
      h('button', { type: 'button', class: 'secondary wide', onClick: () => { state.tableView = false; render(); } }, 'Voltar ao salão'),
      h('button', { type: 'button', class: 'link', disabled: state.busy, onClick: () => void leaveRoom() }, 'Levantar da mesa'),
    ),
  );
}

// ---------------------------------------------------------------- mesa de teste (provisória)
// Interface funcional só para exercitar as regras entre navegadores. A mesa do boteco
// (Phaser, animações, ambientação) é a Etapa 4.

const KIND_SYMBOL: Record<Card['kind'], string> = {
  number: '',
  skip: '⊘',
  reverse: '⇄',
  draw2: '+2',
  wild: '★',
  wild4: '+4',
};

function cardText(card: Card): string {
  return card.kind === 'number' ? String(card.value) : KIND_SYMBOL[card.kind];
}

function cardDescription(card: Card): string {
  const names: Record<Card['kind'], string> = {
    number: `número ${card.value}`,
    skip: 'bloqueio',
    reverse: 'inversor',
    draw2: '+2',
    wild: 'coringa',
    wild4: 'coringa +4',
  };
  return card.color ? `${names[card.kind]} ${COLOR_LABELS[card.color]}` : names[card.kind];
}

function cardFace(card: Card, extraClass = ''): HTMLElement {
  return h(
    'span',
    {
      class: `card-face c-${card.color ?? 'wild'} ${extraClass}`,
      role: 'img',
      'aria-label': cardDescription(card),
    },
    cardText(card),
  );
}

function sortedHand(hand: Card[]): Card[] {
  const rank = (c: Card) => (c.color ? COLORS.indexOf(c.color) : COLORS.length);
  return [...hand].sort(
    (a, b) => rank(a) - rank(b) || a.kind.localeCompare(b.kind) || (a.value ?? 0) - (b.value ?? 0),
  );
}

function secondsLeft(deadline: number): string {
  return `${(Math.max(0, deadline - Date.now()) / 1000).toFixed(1)}s`;
}

function colorButtons(onPick: (color: Color) => void, chosen?: Color, small = false): HTMLElement {
  return h(
    'div',
    { class: 'color-row' },
    ...COLORS.map((color: Color) =>
      h(
        'button',
        {
          type: 'button',
          class: `color-btn c-${color}${small ? ' small' : ''}${chosen === color ? ' chosen' : ''}`,
          'aria-pressed': String(chosen === color),
          onClick: () => onPick(color),
        },
        COLOR_LABELS[color],
      ),
    ),
  );
}


// ---------------------------------------------------------------- modo Hardcore

const claimOptions: StealKind[] = ['wrong_card', 'hide', 'pass'];

function countdownEl(key: string, fallbackMs: number): HTMLElement {
  const at = state.deadlines[key] ?? Date.now() + fallbackMs;
  return h('span', { class: 'countdown', 'data-deadline': String(at) }, secondsLeft(at));
}

function playerButtons(game: GameView, nameOf: (id: string) => string, picked: string | null, onPick: (id: string) => void): HTMLElement {
  return h(
    'div',
    { class: 'hc-players' },
    ...game.players
      .filter((p) => p.id !== game.you)
      .map((p) =>
        h(
          'button',
          { type: 'button', class: `secondary${picked === p.id ? ' on' : ''}`, 'aria-pressed': String(picked === p.id), onClick: () => onPick(p.id) },
          nameOf(p.id),
        ),
      ),
  );
}

/** Botões do modo Hardcore: ROUBAR (sempre), esconder/passar (com ROUBAR ligado) e Denunciar roubo (sempre). */
function hardcoreControls(game: GameView, nameOf: (id: string) => string): HTMLElement | null {
  const hc = game.hc;
  if (game.mode !== 'hardcore' || !hc) return null;
  const playing = game.phase === 'playing';
  const out = hc.outgoingOffer;
  const hand = game.hand.length;
  return h(
    'div',
    { class: 'hc-box' },
    h(
      'div',
      { class: 'row' },
      playing &&
        h(
          'button',
          {
            type: 'button',
            class: `hc-arm${hc.armed ? ' on' : ''}`,
            'aria-pressed': String(hc.armed),
            onClick: () => void hcAction(() => api.hc({ kind: hc.armed ? 'steal_disarm' : 'steal_arm' })),
          },
          hc.armed ? '🕵️ ROUBAR: ligado' : '🕵️ ROUBAR',
        ),
      h(
        'button',
        {
          type: 'button',
          class: 'hc-accuse',
          onClick: () => {
            state.hcDialog = 'accuse';
            state.accuseTarget = null;
            state.accuseClaim = null;
            render();
          },
        },
        '🚨 Denunciar roubo',
      ),
    ),
    playing &&
      hc.armed &&
      !out &&
      h(
        'div',
        { class: 'row' },
        h(
          'button',
          {
            type: 'button',
            class: 'secondary',
            disabled: state.selection.ids.length === 0,
            onClick: () => void hcAction(() => api.hc({ kind: 'hide', cardIds: state.selection.ids }), true),
          },
          `Esconder${state.selection.ids.length > 0 ? ` (${state.selection.ids.length})` : ''} na bunda`,
        ),
        h(
          'button',
          { type: 'button', class: 'secondary', disabled: hand === 0 || game.players.length < 2, onClick: () => { state.hcDialog = 'pass'; render(); } },
          'Passar carta',
        ),
      ),
    playing && hc.armed && hc.stash.length > 0 && h('p', { class: 'muted small' }, `Escondidas: ${hc.stash.length} carta(s).`),
    out &&
      h(
        'div',
        { class: 'alert pending', role: 'status' },
        ...(out.stage === 'asking'
          ? [`Esperando ${nameOf(out.toId)} aceitar… (`, countdownEl('hc:out', out.msLeft), 's) ']
          : [`Toque numa carta da sua mão para enviar a ${nameOf(out.toId)}. (`, countdownEl('hc:out', out.msLeft), 's) ']),
        h('button', { type: 'button', class: 'mini', onClick: () => void hcAction(() => api.hc({ kind: 'offer_cancel' })) }, 'Cancelar'),
      ),
  );
}

/** Janelas do modo Hardcore: escolher jogador, oferta recebida, devolver carta e denunciar. */
function hardcoreModals(game: GameView, nameOf: (id: string) => string): HTMLElement[] {
  const hc = game.hc;
  if (game.mode !== 'hardcore' || !hc) return [];
  const list: HTMLElement[] = [];
  const close = () => { state.hcDialog = null; render(); };
  const modal = (...kids: Array<HTMLElement | false | string>) =>
    h('div', { class: 'modal-back hc-modal' }, h('div', { class: 'modal', role: 'dialog' }, ...kids));

  if (hc.incomingOffer && game.phase === 'playing') {
    const from = hc.incomingOffer.fromId;
    list.push(
      modal(
        h('h3', {}, '🤫 Psiu…'),
        h('p', {}, `${nameOf(from)} quer te passar uma carta escondido. Você não vê qual é. (`, countdownEl('hc:in', hc.incomingOffer.msLeft), 's)'),
        h(
          'div',
          { class: 'row' },
          h('button', { type: 'button', class: 'primary', onClick: () => void hcAction(() => api.hc({ kind: 'offer_answer', accept: true })) }, 'Aceitar'),
          h('button', { type: 'button', class: 'secondary', onClick: () => void hcAction(() => api.hc({ kind: 'offer_answer', accept: false })) }, '🚨 Denunciar'),
        ),
        h('p', { class: 'muted small' }, 'Denunciar faz quem ofereceu comprar 2 cartas.'),
      ),
    );
  }
  if (hc.giveBack && game.phase === 'playing') {
    list.push(
      modal(
        h('h3', {}, 'Você recebeu uma carta'),
        h('div', { class: 'center' }, cardFace(hc.giveBack.card)),
        h('p', {}, `Veio de ${nameOf(hc.giveBack.fromId)}. Quer devolver? (`, countdownEl('hc:back', hc.giveBack.msLeft), 's)'),
        h('button', { type: 'button', class: 'primary wide', onClick: () => void hcAction(() => api.hc({ kind: 'give_back' })) }, 'Devolver'),
        h('p', { class: 'muted small' }, 'Se ignorar, a carta fica com você.'),
      ),
    );
  }
  if (state.hcDialog === 'pass' && game.phase === 'playing') {
    list.push(
      modal(
        h('h3', {}, 'Passar carta para quem?'),
        playerButtons(game, nameOf, null, (id) => {
          state.hcDialog = null;
          void hcAction(() => api.hc({ kind: 'offer', toId: id }));
        }),
        h('button', { type: 'button', class: 'link', onClick: close }, 'Fechar'),
      ),
    );
  }
  if (state.hcDialog === 'accuse') {
    const ready = state.accuseTarget !== null && state.accuseClaim !== null;
    list.push(
      modal(
        h('h3', {}, '🚨 Denunciar roubo'),
        h('p', { class: 'label' }, 'Quem roubou?'),
        playerButtons(game, nameOf, state.accuseTarget, (id) => { state.accuseTarget = id; render(); }),
        h('p', { class: 'label' }, 'O que foi?'),
        h(
          'div',
          { class: 'hc-players' },
          ...claimOptions.map((c) =>
            h(
              'button',
              { type: 'button', class: `secondary${state.accuseClaim === c ? ' on' : ''}`, 'aria-pressed': String(state.accuseClaim === c), onClick: () => { state.accuseClaim = c; render(); } },
              STEAL_LABELS[c],
            ),
          ),
        ),
        h('p', { class: 'muted small' }, 'Se errar (pessoa, tipo ou nem houve roubo), quem compra 2 cartas é você.'),
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              type: 'button',
              class: 'primary',
              disabled: !ready,
              onClick: () => {
                const target = state.accuseTarget!;
                const claim = state.accuseClaim!;
                state.hcDialog = null;
                void hcAction(() => api.hc({ kind: 'accuse', targetId: target, claim }));
              },
            },
            'Denunciar',
          ),
          h('button', { type: 'button', class: 'secondary', onClick: close }, 'Cancelar'),
        ),
      ),
    );
  }
  return list;
}

function reportLine(item: HardcoreReportItem, nameOf: (id: string) => string): string {
  const n = item.cards.length;
  const faces = item.cards.map(cardText).join(', ');
  if (item.kind === 'hide') return `escondeu ${n} carta${n > 1 ? 's' : ''} na bunda (${faces})`;
  if (item.kind === 'pass') return `passou ${faces} para ${item.partnerId ? nameOf(item.partnerId) : 'alguém'}`;
  return `jogou ${faces}${item.against ? ` sobre ${cardText(item.against)}` : ''} (carta errada)`;
}

function reportPanel(game: GameView, nameOf: (id: string) => string): HTMLElement | null {
  const report = game.hc?.report;
  if (game.mode !== 'hardcore' || !report) return null;
  const by = new Map<string, HardcoreReportItem[]>();
  for (const item of report) by.set(item.thiefId, [...(by.get(item.thiefId) ?? []), item]);
  return h(
    'div',
    { class: 'hc-report' },
    h('h3', {}, '🕵️ Roubos que deram certo'),
    by.size === 0 && h('p', { class: 'muted small' }, 'Ninguém roubou com sucesso. Mesa honesta (ou atenta)!'),
    ...[...by.entries()].map(([thief, items]) =>
      h(
        'div',
        { class: 'hc-thief' },
        h('strong', {}, `${nameOf(thief)} — ${items.length} roubo${items.length > 1 ? 's' : ''}`),
        h('ul', {}, ...items.map((it) => h('li', {}, reportLine(it, nameOf)))),
      ),
    ),
  );
}

function selectionPanel(preview: SelectionPreview): HTMLElement | null {
  if (preview.cards.length === 0) return null;
  const last = preview.cards.length - 1;
  const mini = (label: string, text: string, disabled: boolean, onClick: () => void) =>
    h('button', { type: 'button', class: 'mini', disabled, 'aria-label': label, onClick }, text);

  return h(
    'div',
    { class: 'preview' },
    h('p', { class: 'label' }, `Sua jogada: ${preview.cards.length} carta${preview.cards.length > 1 ? 's' : ''}, nesta ordem`),
    h(
      'div',
      { class: 'preview-cards' },
      ...preview.cards.map((card, i) =>
        h(
          'div',
          { class: 'preview-item' },
          h('span', { class: 'order' }, String(i + 1)),
          cardFace(card),
          h(
            'div',
            { class: 'preview-ctl' },
            mini(`Mover ${cardDescription(card)} para trás`, '◀', i === 0, () => {
              state.selection = moveCard(state.selection, card.id, -1);
              render();
            }),
            mini(`Mover ${cardDescription(card)} para frente`, '▶', i === last, () => {
              state.selection = moveCard(state.selection, card.id, 1);
              render();
            }),
            mini(`Tirar ${cardDescription(card)} da jogada`, '✕', false, () => toggleSelect(card)),
          ),
          isWildKind(card.kind) &&
            colorButtons(
              (color) => {
                state.selection = setCardColor(state.selection, card.id, color);
                render();
              },
              state.selection.colors[card.id],
              true,
            ),
        ),
      ),
    ),
    preview.message && h('p', { class: 'reason', role: 'status' }, preview.message),
    h(
      'div',
      { class: 'row' },
      h(
        'button',
        {
          type: 'button',
          class: 'primary',
          disabled: !preview.canConfirm || state.busy,
          onClick: () => void confirmPlay(),
        },
        'Confirmar jogada',
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'secondary',
          onClick: () => {
            state.selection = emptySelection();
            render();
          },
        },
        'Cancelar',
      ),
    ),
  );
}

function resultsPanel(room: RoomView, game: GameView, nameOf: (id: string) => string): HTMLElement {
  const amHost = room.hostId === game.you;
  const ranking = [...game.players].sort((a, b) =>
    a.id === game.winnerId ? -1 : b.id === game.winnerId ? 1 : a.handCount - b.handCount,
  );
  return h(
    'div',
    { class: 'results' },
    h('h3', {}, game.winnerId ? `🏆 ${game.winnerId === game.you ? 'Você venceu!' : `${nameOf(game.winnerId)} venceu!`}` : 'Partida encerrada'),
    !game.winnerId && h('p', { class: 'muted small' }, 'Não restaram jogadores suficientes para continuar.'),
    h(
      'ol',
      { class: 'ranking' },
      ...ranking.map((p) =>
        h(
          'li',
          { class: p.id === game.winnerId ? 'winner' : '' },
          h('span', { class: 'name' }, nameOf(p.id), p.id === game.you && h('em', {}, ' (você)')),
          h('span', { class: 'badge' }, p.id === game.winnerId ? 'venceu' : `${p.handCount} carta(s)`),
        ),
      ),
    ),
    amHost
      ? h(
          'button',
          { type: 'button', class: 'primary wide', disabled: state.busy, onClick: () => void backToLobby() },
          'Jogar novamente',
        )
      : h('p', { class: 'muted center' }, 'Aguardando o anfitrião chamar outra partida…'),
    h('button', { type: 'button', class: 'secondary wide', onClick: () => { state.tableView = false; render(); } }, 'Voltar ao salão'),
  );
}

/** Botão "Remover" (só o anfitrião vê, só para quem está desconectado). */
function removable(room: RoomView, youId: string, playerId: string): HTMLElement | null {
  const offline = room.players.some((x) => x.id === playerId && !x.connected);
  if (!offline || room.hostId !== youId || playerId === youId) return null;
  const enableAt = (state.offlineSince[playerId] ?? Date.now()) + REMOVE_AFTER_MS;
  const btn = h('button', {
    type: 'button',
    class: 'mini remove',
    'data-enable-at': String(enableAt),
    onClick: () => void removeOffline(playerId),
  });
  syncRemoveButton(btn);
  return btn;
}

function gameScreen(room: RoomView, game: GameView): HTMLElement {
  const nameOf = (id: string) => room.players.find((p) => p.id === id)?.nickname ?? 'Jogador';
  const playing = game.phase === 'playing';
  const myTurn = isMyTurn(game);
  const preview = previewSelection(game, state.selection);
  const armed = playing && game.hc?.armed === true;
  const sending = game.hc?.outgoingOffer?.stage === 'choosing';
  const canSelect = (myTurn && !game.frozen && !state.busy) || (armed && !state.busy) || sending;

  let status: string;
  if (!playing) status = 'Fim de jogo';
  else if (game.frozen) status = 'Aguardando a denúncia de UNO…';
  else status = myTurn ? 'Sua vez!' : `Vez de ${nameOf(game.currentPlayerId)}`;

  let hint: string | null = null;
  if (myTurn && !game.frozen) {
    if (game.pending) {
      hint = 'Responda com uma carta permitida ou compre toda a pilha (e perca a vez).';
    } else if (game.hasDrawn) {
      hint = 'Você já comprou neste turno: jogue (uma ou mais cartas) ou passe a vez.';
    } else if (state.selection.ids.length === 0) {
      hint = 'Jogue ou compre uma carta. Só dá para passar a vez depois de comprar.';
    }
  }

  const seats: TableSeatInfo[] = room.players.map((p) => ({
      id: p.id,
      name: p.nickname,
      avatar: AVATARS[p.avatar % AVATARS.length] ?? '🙂',
      look: p.look,
      connected: p.connected,
    }));
  const tableWrap = h('div', { class: 'table-wrap' });
  table.mount(tableWrap);
  tableWrap.appendChild(rulebookButton('uno'));
  table.update(game, seats);

  // Jogadores desconectados: o anfitrião pode removê-los depois de 60 s.
  const offlineRows = playing
    ? game.players
        .map((p) => ({ id: p.id, btn: removable(room, game.you, p.id) }))
        .filter((r): r is { id: string; btn: HTMLElement } => r.btn !== null)
        .map((r) => h('p', { class: 'offline-row' }, `${nameOf(r.id)} está desconectado. `, r.btn))
    : [];

  const myWindow = game.unoWindows.find((w) => w.playerId === game.you);
  const reportable = playing ? game.unoWindows.filter((w) => w.playerId !== game.you) : [];

  return h(
    'main',
    { class: 'screen fit-screen' },
    brand(),
    h(
      'section',
      { class: 'card fit-card' },
      h(
        'div',
        { class: 'table-bar' },
        h('span', { class: 'badge' }, `Sala ${room.code}`),
        game.mode === 'hardcore' && h('span', { class: 'badge hc-badge' }, '🕵️ Hardcore'),
        h(
          'button',
          {
            type: 'button',
            class: 'mini sound-toggle',
            'aria-pressed': String(table.sound.muted),
            onClick: () => {
              table.sound.setMuted(!table.sound.muted);
              render();
            },
          },
          table.sound.muted ? '🔇 Som desligado' : '🔊 Som ligado',
        ),
      ),
      h(
        'div',
        { class: 'fit-body' },
        h('div', { class: 'fit-main' }, tableWrap, playing && emotePanelFor(game.players.map((p) => p.id), game.you, nameOf, emoteCtx()), ...offlineRows),
        h(
          'div',
          { class: 'fit-side' },
      banner(),
      h('h2', { class: `status${myTurn && !game.frozen ? ' mine' : ''}` }, status),

      playing &&
        game.pending &&
        h(
          'div',
          { class: 'alert pending', role: 'status' },
          `Compra acumulada: ${game.pending.total} cartas. `,
          myTurn
            ? 'Responda com uma carta permitida ou compre tudo.'
            : `Quem está na vez precisa responder ou comprar.`,
        ),
      playing &&
        game.frozen &&
        h(
          'div',
          { class: 'alert frozen', role: 'status' },
          'Jogadas suspensas: alguém ficou sem cartas e pode ser denunciado por falta de UNO.',
        ),
      playing &&
        game.lastPlay &&
        h(
          'p',
          { class: 'last-play', role: 'status' },
          `${game.lastPlay.playerId === game.you ? 'Você' : nameOf(game.lastPlay.playerId)} jogou ${game.lastPlay.count} ${game.lastPlay.count === 1 ? 'carta' : 'cartas'}.`,
        ),

      // O botão UNO (só do dono) e os de denúncia (dos outros) só existem enquanto a janela está aberta.
      playing &&
        myWindow &&
        h(
          'button',
          { type: 'button', class: 'uno-btn', onClick: () => void fastAction(() => api.uno()) },
          'UNO! (',
          h('span', { class: 'countdown', 'data-deadline': String(state.deadlines[game.you] ?? 0) }, secondsLeft(state.deadlines[game.you] ?? 0)),
          ')',
        ),
      ...reportable.map((w) =>
        h(
          'button',
          {
            type: 'button',
            class: 'report-btn',
            onClick: () => void fastAction(() => api.report(w.playerId)),
          },
          `🚨 Denunciar ${nameOf(w.playerId)}: sem UNO! (`,
          h('span', { class: 'countdown', 'data-deadline': String(state.deadlines[w.playerId] ?? 0) }, secondsLeft(state.deadlines[w.playerId] ?? 0)),
          ')',
        ),
      ),

      !playing && resultsPanel(room, game, nameOf),
      !playing && reportPanel(game, nameOf),

      (playing || game.hand.length > 0) && h('p', { class: 'label' }, `Sua mão (${game.hand.length})`),
      h(
        'div',
        { class: `hand${game.hand.length > 12 ? ' many' : ''}` },
        ...sortedHand(game.hand).map((card) => {
          const index = state.selection.ids.indexOf(card.id);
          const selected = index >= 0;
          const playable = canSelect && !sending && (armed || game.playableCardIds.includes(card.id));
          return h(
            'button',
            {
              type: 'button',
              class: `card-btn${playable ? ' playable' : ''}${selected ? ' selected' : ''}`,
              disabled: !canSelect,
              'aria-pressed': String(selected),
              'aria-label': `${cardDescription(card)}${selected ? `, selecionada, posição ${index + 1}` : ''}`,
              onClick: () =>
                sending ? void hcAction(() => api.hc({ kind: 'offer_send', cardId: card.id })) : toggleSelect(card),
            },
            cardFace(card),
            selected && h('span', { class: 'sel-order' }, String(index + 1)),
          );
        }),
      ),

      hardcoreControls(game, nameOf),
      selectionPanel(preview),
      hint && h('p', { class: 'muted small center' }, hint),

      playing &&
        h(
          'div',
          { class: 'row actions-row' },
          h(
            'button',
            {
              type: 'button',
              class: 'secondary',
              disabled: !game.canDraw || state.busy,
              onClick: () => void gameAction(() => api.draw(), false),
            },
            game.pending && game.canDraw ? `Comprar ${game.pending.total} cartas` : 'Comprar carta',
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'secondary',
              disabled: !game.canPass || state.busy,
              onClick: () => void gameAction(() => api.pass(), false),
            },
            'Passar a vez',
          ),
        ),
      state.showHistory && historyModal(game),
      ...hardcoreModals(game, nameOf),
      h(
        'button',
        { type: 'button', class: 'link', disabled: state.busy, onClick: () => void leaveRoom() },
        'Levantar da mesa',
      ),
        ),
      ),
    ),
  );
}

function resetTel(): void {
  state.tel = null;
  state.telAt = 0;
  state.telText = '';
  state.telAlbum = 0;
  state.telAutoKey = '';
  padReset();
}

function resetChess(): void {
  state.chess = null;
  state.chessSel = null;
  state.chessPromo = null;
  state.chessResign = false;
  state.chessClockAt = 0;
}

/** Clique numa casa: seleciona uma peça sua, move para um destino legal (abrindo a promoção se preciso) ou desmarca. */
function chessSquare(square: number): void {
  const view = state.chess;
  if (!view || view.phase !== 'playing' || view.turn !== view.yourColor || state.busy) return;
  const targets = state.chessSel !== null ? (view.legal[state.chessSel] ?? []) : [];
  if (state.chessSel !== null && targets.includes(square)) {
    chessTryMove(state.chessSel, square);
    return;
  }
  state.chessSel = view.legal[square] && state.chessSel !== square ? square : null;
  render();
}

/** Executa um lance já validado como legal pelo destino: abre a promoção ou envia ao servidor. */
function chessTryMove(from: number, to: number): void {
  const view = state.chess;
  if (!view || view.phase !== 'playing' || view.turn !== view.yourColor || state.busy) return;
  const piece = view.board[from];
  const lastRank = view.yourColor === 'w' ? 7 : 0;
  if (piece && piece.toLowerCase() === 'p' && to >> 3 === lastRank) {
    state.chessSel = from;
    state.chessPromo = { from, to };
    render();
    return;
  }
  state.chessSel = null;
  void chessAct({ type: 'move', from, to });
}

async function chessAct(action: ChessInput): Promise<void> {
  if (state.busy) return;
  state.busy = true;
  setError(null);
  render();
  const res = await api.chess(action);
  state.busy = false;
  if (!res.ok && res.code !== 'DUPLICATE_ACTION') setError(res.message);
  render();
}

/** Tela do xadrez: tabuleiro em HTML/SVG (clássico ou neon, conforme o visual escolhido). */
function chessGameScreen(room: RoomView, view: ChessView): HTMLElement {
  return chessScreen({
    room,
    view,
    brand: gameBrand('xadrez'),
    banner: banner(),
    selected: state.chessSel,
    promo: state.chessPromo,
    confirmResign: state.chessResign,
    busy: state.busy,
    extra: [rulebookButton('xadrez')],
    clockAt: state.chessClockAt,
    onRps: (choice) => void chessAct({ type: 'rps_pick', choice }),
    onChooseColor: (color) => void chessAct({ type: 'choose_color', color }),
    onDragStart: (from) => {
      state.chessSel = from;
      render();
    },
    onDrop: (from, to) => chessTryMove(from, to),
    onDragCancel: () => render(),
    onSquare: chessSquare,
    onPromote: (piece) => {
      const p = state.chessPromo;
      state.chessPromo = null;
      state.chessSel = null;
      if (p) void chessAct({ type: 'move', from: p.from, to: p.to, promotion: piece });
    },
    onCancelPromo: () => {
      state.chessPromo = null;
      render();
    },
    onResignAsk: () => {
      state.chessResign = true;
      render();
    },
    onResignConfirm: () => {
      state.chessResign = false;
      void chessAct({ type: 'resign' });
    },
    onResignCancel: () => {
      state.chessResign = false;
      render();
    },
    onOffer: () => void chessAct({ type: 'offer_draw' }),
    onAnswer: (accept) => void chessAct({ type: 'answer_draw', accept }),
    onClaim: () => void chessAct({ type: 'claim_draw' }),
    onLobby: () => void backToLobby(),
    onLeave: () => void leaveRoom(),
    onHall: () => {
      state.tableView = false;
      render();
    },
  });
}

// ---------------------------------------------------------------- Telefone Sem Fio

const telTotalMs = (kind: TelView['kind']): number => (kind === 'draw' ? TEL_DRAW_MS : kind === 'prompt' ? TEL_PROMPT_MS : TEL_WRITE_MS);

async function telAct(action: Parameters<typeof api.tel>[0]): Promise<boolean> {
  if (state.busy) return false;
  state.busy = true;
  const res = await api.tel(action);
  state.busy = false;
  if (!res.ok) setError(res.message);
  else setError(null);
  render();
  return res.ok;
}

/** Envia a sua parte da etapa (botão "Pronto" ou envio automático quando o tempo acaba). */
function telSubmit(auto: boolean): void {
  const v = state.tel;
  if (!v || v.phase !== 'play' || v.submitted) return;
  if (v.kind === 'draw') {
    void telAct({ type: 'submit_draw', strokes: padStrokes() });
  } else {
    if (!auto && !state.telText.trim()) {
      setError(v.kind === 'prompt' ? 'Escolha uma sugestão ou escreva uma frase.' : 'Escreva uma descrição.');
      render();
      return;
    }
    void telAct({ type: 'submit_text', text: state.telText });
  }
}

function telGameScreen(room: RoomView, view: TelView): HTMLElement {
  const nameOf = (id: string): string => room.players.find((p) => p.id === id)?.nickname ?? 'Alguém';
  return telScreen(
    {
      room,
      view,
      brand: gameBrand('telefone'),
      banner: banner(),
      busy: state.busy,
      extra: [rulebookButton('telefone')],
      text: state.telText,
      album: state.telAlbum,
      viewAt: state.telAt,
      name: nameOf,
      onText: (v) => { state.telText = v; },
      onPick: (o) => { state.telText = o; render(); },
      onReroll: () => { state.telText = ''; void telAct({ type: 'reroll' }); },
      onSubmitText: () => telSubmit(false),
      onSubmitDraw: () => telSubmit(false),
      onColor: (c) => { padSetColor(c); render(); },
      onWidth: (w) => { padSetWidth(w); if (w >= 0) render(); },
      onTool: (t) => { padSetTool(t); render(); },
      onFill: () => { padSetFill(!padTool().fill); render(); },
      onApply: () => { padCommit(); render(); },
      onUndo: () => { padUndo(); render(); },
      onClear: () => { padClear(); render(); },
      onNext: () => void telAct({ type: 'reveal_next' }),
      onAlbum: (i) => { state.telAlbum = i; render(); },
      onLobby: () => void backToLobby(),
      onLeave: () => void leaveRoom(),
      onHall: () => { state.tableView = false; render(); },
    },
    state.session?.playerId ?? '',
  );
}

/** Cronômetro da etapa e envio automático quando o tempo acaba (o servidor espera 6 s por ele). */
setInterval(() => {
  const v = state.tel;
  if (!v || v.phase !== 'play') return;
  updateTelTimer(v, state.telAt, telTotalMs(v.kind));
  if (v.submitted) return;
  const left = telMsLeft(v, state.telAt);
  const key = `${v.step}`;
  if (left === 0 && state.telAutoKey !== key && !padIsStroking()) {
    state.telAutoKey = key;
    telSubmit(true);
  }
}, 250);

/** Tela do Presidente: monta a mesa gráfica e entrega o resto para presidente/screen.ts. */
function presGameScreen(room: RoomView, view: PresView): HTMLElement {
  const seats: TableSeatInfo[] = room.players.map((p) => ({
    id: p.id,
    name: p.nickname,
    avatar: AVATARS[p.avatar % AVATARS.length] ?? '🙂',
    look: p.look,
    connected: p.connected,
  }));
  const tableWrap = h('div', { class: 'table-wrap' });
  presTable.mount(tableWrap);
  tableWrap.appendChild(rulebookButton('presidente'));
  presTable.update(view, seats);

  return presScreen({
    room,
    view,
    avatars: AVATARS,
    selection: state.presSelection,
    busy: state.busy,
    brand: gameBrand('presidente'),
    banner: banner(),
    tableWrap,
    tableUnavailable: presTable.unavailable,
    soundMuted: presTable.sound.muted,
    removable: (id) => removable(room, view.you, id),
    onToggleSound: () => {
      presTable.sound.setMuted(!presTable.sound.muted);
      render();
    },
    onToggleCard: togglePresCard,
    onClear: () => {
      state.presSelection = [];
      render();
    },
    onPlay: () => void presAction(() => api.presPlay(state.presSelection)),
    onPass: () => void presAction(() => api.presPass()),
    onGive: () => void presAction(() => api.presGive(state.presSelection)),
    onNext: () => void presAction(() => api.presNext(), false),
    onLobby: () => void backToLobby(),
    onLeave: () => void leaveRoom(),
    onHall: () => {
      state.tableView = false;
      render();
    },
    emote: emoteCtx(),
  });
}

/** Estado e ações do painel de provocações (UNO e Presidente). */
function emoteCtx(): EmoteCtx {
  return {
    target: state.emoteTarget,
    locked: Date.now() < state.emoteLockUntil,
    onTarget: (id) => {
      state.emoteTarget = id;
      render();
    },
    onSend: (emoji) => void sendEmote(emoji),
  };
}

/** Provocação em emoji: o servidor repassa à sala; aqui só travamos o botão por um instante. */
async function sendEmote(emoji: string): Promise<void> {
  if (Date.now() < state.emoteLockUntil) return;
  state.emoteLockUntil = Date.now() + EMOTE_COOLDOWN_MS;
  setTimeout(render, EMOTE_COOLDOWN_MS + 50);
  render();
  const res = await api.emote(emoji, state.emoteTarget);
  if (!res.ok) {
    state.emoteLockUntil = 0;
    setError(res.message);
    render();
  }
}

function historyModal(game: GameView): HTMLElement {
  const close = () => {
    state.showHistory = false;
    render();
  };
  return h(
    'div',
    { class: 'modal-back', onClick: close },
    h(
      'div',
      { class: 'modal', role: 'dialog', 'aria-label': 'Cartas jogadas', onClick: (e: Event) => e.stopPropagation() },
      h('h3', {}, `Cartas jogadas (${game.discardHistory.length})`),
      h('p', { class: 'muted small' }, 'Da mais antiga para a mais recente. Se o monte acabar, o descarte é reembaralhado e a lista recomeça.'),
      h(
        'ol',
        { class: 'history' },
        ...game.discardHistory.map((c) => h('li', {}, cardFace(c))),
      ),
      h('button', { type: 'button', onClick: close }, 'Fechar'),
    ),
  );
}

function loadingScreen(): HTMLElement {
  return h('main', { class: 'screen' }, brand(HUB_NAME, 'Abrindo as portas…'), h('p', { class: 'center muted' }, 'Conectando ao bar…'));
}

/**
 * Redesenhar a tela no meio de um clique derrubava o clique (o botão apertado some antes de soltar).
 * Enquanto o dedo/mouse está apertado, o redesenho espera a soltura.
 */
let pressedAt = 0;
let renderPending = false;
const PRESS_MAX_MS = 1500; // se a soltura se perder (soltou fora da janela), não trava a tela
// O tabuleiro de xadrez cuida do próprio clique/arrasto (ponteiro na janela), então não adia redesenhos.
document.addEventListener('pointerdown', (e) => { if ((e.target as HTMLElement | null)?.closest?.('.chess-board, .tel-pad')) return; pressedAt = Date.now(); }, true);
const released = (): void => {
  pressedAt = 0;
  if (renderPending) setTimeout(() => { if (renderPending && pressedAt === 0) render(); }, 0); // depois do "click"
};
padOnStrokeEnd(() => render()); // também atualiza Desfazer/Limpar
document.addEventListener('pointerup', released, true);
document.addEventListener('pointercancel', released, true);

function render(): void {
  if (padIsStroking()) {
    renderPending = true; // não troca a tela no meio de um traço; refaz quando o traço terminar
    return;
  }
  if (pressedAt !== 0 && Date.now() - pressedAt < PRESS_MAX_MS) {
    renderPending = true;
    setTimeout(() => { if (renderPending) render(); }, PRESS_MAX_MS - (Date.now() - pressedAt) + 20);
    return;
  }
  renderPending = false;
  const active = document.activeElement as HTMLElement | null;
  const focusId = active?.id ?? null;
  const selStart = (active as HTMLInputElement | null)?.selectionStart ?? null;

  const connBanner =
    state.ready && !state.connected
      ? h('div', { class: 'conn-banner', role: 'status' }, 'Sem conexão. Tentando reconectar…')
      : null;

  const onTable = state.room !== null && state.room.status !== 'lobby' && state.tableView;
  const inHall = state.ready && state.hall !== null && !onTable;
  if (!inHall) hub.stop();

  const screen = !state.ready
    ? loadingScreen()
    : !state.hall
      ? entryScreen()
      : onTable && state.room
        ? roomScreen(state.room)
        : hallScreen(state.hall);

  root.replaceChildren(...[connBanner, screen].filter((n): n is HTMLElement => n !== null));

  if (focusId) {
    const again = document.getElementById(focusId) as HTMLInputElement | null;
    if (again) {
      again.focus();
      if (selStart !== null && again.setSelectionRange) {
        try {
          again.setSelectionRange(selStart, selStart);
        } catch {
          /* tipos sem seleção */
        }
      }
    }
  }
}

// ---------------------------------------------------------------- conexão

async function tryResume(): Promise<void> {
  const saved = loadSession();
  if (!saved) return;
  // Se o link de convite é de OUTRO salão, não retomamos o antigo automaticamente.
  if (inviteCode && inviteCode !== saved.code) return;

  const res = await api.hallResume(saved.token);
  if (res.ok) {
    enterHall(res);
  } else if (res.code === 'SESSION_INVALID' || res.code === 'HALL_NOT_FOUND') {
    if (res.code === 'HALL_NOT_FOUND') {
      state.lastCode = '';
      saveLastCode('');
    }
    leaveToHome('Sua sessão anterior expirou. Entre em um salão novamente.');
    if (inviteCode) {
      state.code = inviteCode;
      setUrlForRoom(inviteCode);
    }
  }
  // Erros transitórios (timeout, limite): mantemos a sessão salva para a próxima tentativa.
}

socket.on('connect', () => {
  state.connected = true;
  void (async () => {
    // Em toda (re)conexão, reapresenta o token para retomar mão e posição.
    if (state.hallSession || !state.ready) await tryResume();
    state.ready = true;
    render();
    if (!state.hall) void loadReserved();
  })();
});

// Lista de Mesas Reservadas: atualiza sozinha enquanto a entrada está aberta.
setInterval(() => {
  if (state.ready && state.connected && !state.hall && !document.hidden && !state.rModal && !state.reserved.loading) void loadReserved();
}, 10_000);

socket.on('disconnect', (reason) => {
  state.connected = false;
  // "io server disconnect" = o servidor nos derrubou (ex.: sessão assumida em outra aba).
  if (reason === 'io server disconnect') return;
  render();
});

socket.on('room:update', (room) => {
  if (state.session && room.code === state.session.roomCode) {
    state.room = room;
    syncOffline(room);
    if (room.status === 'playing') state.tableView = true;
    if (room.status === 'lobby') {
      // Voltou ao lobby (jogar novamente): descarta a mesa da partida anterior.
      state.game = null;
      state.pres = null;
      state.presSelection = [];
      resetChess();
      resetTel();
      table.reset();
      presTable.reset();
      state.selection = emptySelection();
      state.deadlines = {};
    }
    render();
  }
});

socket.on('game:state', (view) => {
  if (!state.session) return;
  state.game = view;
  state.selection = pruneSelection(state.selection, view);
  const now = Date.now();
  state.deadlines = {};
  for (const w of view.unoWindows) state.deadlines[w.playerId] = now + w.msLeft;
  if (view.hc?.incomingOffer) state.deadlines['hc:in'] = now + view.hc.incomingOffer.msLeft;
  if (view.hc?.giveBack) state.deadlines['hc:back'] = now + view.hc.giveBack.msLeft;
  if (view.hc?.outgoingOffer) state.deadlines['hc:out'] = now + view.hc.outgoingOffer.msLeft;
  if (view.phase === 'finished' && state.hcDialog === 'pass') state.hcDialog = null;
  render();
});

socket.on('chess:state', (view) => {
  if (!state.session) return;
  const prev = state.chess;
  if (prev && view.ply > prev.ply) {
    if (view.phase === 'finished' && prev.phase !== 'finished') playSfx('chessEnd');
    else if (view.inCheck) playSfx('chessCheck');
    else playSfx(view.lastMoveKind === 'capture' || view.lastMoveKind === 'promotion' ? 'chessCapture' : 'chessMove');
  } else if (prev && prev.phase !== 'finished' && view.phase === 'finished') playSfx('chessEnd');
  state.chess = view;
  state.chessClockAt = Date.now();
  // Seleção só vale na sua vez e se a peça ainda pode mexer.
  if (state.chessSel !== null && !view.legal[state.chessSel]) state.chessSel = null;
  if (view.phase !== 'playing' || view.turn !== view.yourColor) state.chessPromo = null;
  if (view.phase !== 'playing') state.chessResign = false;
  render();
});

socket.on('tel:state', (view) => {
  if (!state.session) return;
  const prev = state.tel;
  // Etapa nova (ou partida nova): começa com o quadro e o texto limpos.
  if (!prev || prev.step !== view.step || prev.phase !== view.phase) {
    state.telText = '';
    state.telAutoKey = '';
    if (!prev || prev.step !== view.step || view.phase !== 'play') padReset();
    if (view.phase === 'finished') state.telAlbum = 0;
  }
  if (view.phase === 'reveal' || view.phase === 'finished') state.telAutoKey = '';
  state.tel = view;
  state.telAt = Date.now();
  render();
});

socket.on('pres:state', (view) => {
  if (!state.session) return;
  state.pres = view;
  state.presSelection = pruneIds(state.presSelection, view.hand);
  // Uma troca ou rodada nova começa do zero: sem cartas escolhidas sobrando.
  if (view.phase !== 'playing' && view.phase !== 'exchange') state.presSelection = [];
  render();
});

socket.on('hall:update', (view) => {
  if (!state.hallSession || view.code !== state.hallSession.code) return;
  if (!view.members.some((m) => m.id === state.hallSession?.memberId)) {
    leaveToHome('Você não está mais no salão.');
    render();
    return;
  }
  state.hall = view;
  voice.refresh();
  render();
});

socket.on('hall:moves', (list) => hub.setPositions(list));
socket.on('hall:correct', (pos) => hub.correctMe(pos.x, pos.y));

socket.on('hall:emote', (e) => hub.emote(e));

socket.on('media:state', (s) => bartube.onState(s));

socket.on('voice:state', (ids) => voice.onState(ids));

socket.on('voice:signal', (m) => void voice.onSignal(m.from, m.data));

socket.on('table:emote', (e) => {
  if (!state.session) return;
  if (state.room?.gameId === 'presidente') presTable.emote(e);
  else table.emote(e);
});

socket.on('session:replaced', () => {
  // Não apagamos o token salvo: ele agora pertence à outra aba.
  bartube.detach();
  voice.detach();
  resetTable();
  state.hallSession = null;
  state.hall = null;
  state.notice = 'Esta sessão foi aberta em outra aba ou dispositivo.';
  state.ready = true;
  render();
});

socket.on('connect_error', () => {
  state.connected = false;
  state.ready = true;
  render();
});

// Contagem regressiva das janelas de UNO: atualiza só o texto, sem redesenhar (não perde cliques).
setInterval(() => {
  for (const el of document.querySelectorAll<HTMLElement>('.countdown')) {
    el.textContent = secondsLeft(Number(el.dataset.deadline));
  }
  for (const el of document.querySelectorAll<HTMLElement>('.chess-clock[data-run="1"]')) {
    const left = Number(el.dataset.ms) - (Date.now() - Number(el.dataset.at));
    el.textContent = formatClock(left);
    el.classList.toggle('low', left < 60_000);
  }
  for (const el of document.querySelectorAll<HTMLButtonElement>('button[data-enable-at]')) syncRemoveButton(el);
}, 200);

render();
socket.connect();
