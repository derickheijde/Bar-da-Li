import { strict as assert } from 'node:assert';
import { beforeEach, describe, it } from 'node:test';
import { forgetProfile, hasSavedProfile, loadLastCode, loadOwnerKey, PROFILE_KEYS, saveLastCode, saveOwnerKey } from './profile.ts';

class FakeStorage {
  private m = new Map<string, string>();
  get length(): number { return this.m.size; }
  key(i: number): string | null { return [...this.m.keys()][i] ?? null; }
  getItem(k: string): string | null { return this.m.get(k) ?? null; }
  setItem(k: string, v: string): void { this.m.set(k, v); }
  removeItem(k: string): void { this.m.delete(k); }
}

describe('lembrar o jogador', () => {
  beforeEach(() => {
    (globalThis as unknown as { localStorage: FakeStorage }).localStorage = new FakeStorage();
  });

  it('guarda e limpa o último salão', () => {
    assert.equal(loadLastCode(), '');
    saveLastCode('ABCDE');
    assert.equal(loadLastCode(), 'ABCDE');
    saveLastCode('');
    assert.equal(loadLastCode(), '');
  });

  it('sabe se há perfil guardado', () => {
    assert.equal(hasSavedProfile(), false);
    localStorage.setItem(PROFILE_KEYS.nickname, 'Zé');
    assert.equal(hasSavedProfile(), true);
  });

  it('esquecer apaga apelido, personagem, salão, visual e som, mas não a sessão', () => {
    localStorage.setItem(PROFILE_KEYS.nickname, 'Zé');
    localStorage.setItem(PROFILE_KEYS.look, '{}');
    saveLastCode('ABCDE');
    localStorage.setItem('boteco:theme', 'neon');
    localStorage.setItem('boteco:muted', '1');
    localStorage.setItem('boteco:hall', '{"token":"t"}');
    forgetProfile();
    assert.equal(hasSavedProfile(), false);
    assert.equal(loadLastCode(), '');
    assert.equal(localStorage.getItem('boteco:theme'), null);
    assert.equal(localStorage.getItem('boteco:muted'), null);
    assert.equal(localStorage.getItem('boteco:hall'), '{"token":"t"}');
  });

  it('guarda a chave de dono por mesa e "esquecer" também apaga', () => {
    saveOwnerKey('ABCDE', 'segredo');
    saveOwnerKey('FGHJK', 'outro');
    assert.equal(loadOwnerKey('ABCDE'), 'segredo');
    assert.equal(loadOwnerKey('ZZZZZ'), '');
    saveOwnerKey('FGHJK', '');
    assert.equal(loadOwnerKey('FGHJK'), '');
    forgetProfile();
    assert.equal(loadOwnerKey('ABCDE'), '');
  });

  it('não quebra sem armazenamento', () => {
    (globalThis as unknown as { localStorage: unknown }).localStorage = undefined;
    assert.equal(loadLastCode(), '');
    assert.equal(hasSavedProfile(), false);
    saveLastCode('X');
    forgetProfile();
  });
});
