import { describe, expect, it } from 'vitest';
import { hubErrorText, isHubDecline } from '../../utils/hubDecline';

describe('isHubDecline', () => {
  it('finds a decline however Hub sends it', () => {
    expect(isHubDecline(new Error('User declined request'))).toBe(true);
    expect(isHubDecline('User declined request')).toBe(true);
    expect(isHubDecline({ error: 'User declined request' })).toBe(true);
    expect(isHubDecline({ error: { error: 'user declined request' } })).toBe(
      true
    );
  });

  it("finds a decline in each of Hub's languages", () => {
    for (const text of [
      'Benutzer hat die Anfrage abgelehnt',
      'El usuario rechazó la solicitud',
      'Kasutaja keeldus taotlusest',
      'Käyttäjä kieltäytyi pyynnöstä',
      "L'utilisateur a refusé la requête",
      "L'utente ha rifiutato la richiesta",
      'O usuário recusou a solicitação',
      'Пользователь отклонил запрос',
      'المستخدم رفض الطلب',
      'ユーザーがリクエストを拒否しました',
      '用户拒绝请求',
    ]) {
      expect(isHubDecline({ error: text })).toBe(true);
    }
  });

  it('treats anything else as a real error', () => {
    expect(isHubDecline(new Error('Upload failed'))).toBe(false);
    expect(isHubDecline({ error: 'QAPP_BRIDGE_ERROR' })).toBe(false);
    expect(isHubDecline(undefined)).toBe(false);
  });
});

describe('hubErrorText', () => {
  it('reads a message from an object without an error key', () => {
    expect(hubErrorText({ message: 'Request failed' })).toBe('Request failed');
  });
});
