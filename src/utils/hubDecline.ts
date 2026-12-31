/**
 * Hub's "user declined request", in each language Hub speaks. Hub rejects a
 * declined qortalRequest with this text in the reader's language.
 */
const DECLINED_REQUEST = [
  'user declined request',
  'benutzer hat die anfrage abgelehnt',
  'el usuario rechazó la solicitud',
  'kasutaja keeldus taotlusest',
  'käyttäjä kieltäytyi pyynnöstä',
  "l'utilisateur a refusé la requête",
  "l'utente ha rifiutato la richiesta",
  'o usuário recusou a solicitação',
  'пользователь отклонил запрос',
  'المستخدم رفض الطلب',
  'ユーザーがリクエストを拒否しました',
  '用户拒绝请求',
];

/** The message in a qortalRequest rejection: an Error, a string or `{ error }`. */
export function hubErrorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    const { error: inner, message } = error as {
      error?: unknown;
      message?: unknown;
    };
    if (inner) return hubErrorText(inner);
    if (typeof message === 'string') return message;
  }
  return '';
}

/** The reader closed or declined Hub's window: nothing went wrong. */
export function isHubDecline(error: unknown): boolean {
  const text = hubErrorText(error).trim().toLowerCase();
  if (!text) return false;
  return (
    text.includes('declin') ||
    DECLINED_REQUEST.some((declined) => text.includes(declined))
  );
}
