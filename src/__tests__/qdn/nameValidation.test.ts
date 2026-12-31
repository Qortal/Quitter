import { describe, it, expect, vi, beforeEach } from 'vitest';
import { checkNameExists } from '../../utils/nameValidation';

const makeResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

describe('checkNameExists', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns { exists: false } for an empty name without calling fetch', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const result = await checkNameExists('');
    expect(result.exists).toBe(false);
    expect(result.data).toBeNull();
    expect(result.error).toBe('No name provided');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('returns { exists: true, data } when the API confirms the name', async () => {
    const nameData = {
      name: 'alice',
      reducedName: 'alice',
      owner: '0xABC',
      data: '',
      registered: 1700000000,
      isForSale: false,
    };
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      makeResponse(200, nameData)
    );

    const result = await checkNameExists('alice');

    expect(result.exists).toBe(true);
    expect(result.data).toEqual(nameData);
    expect(result.error).toBeUndefined();
  });

  it('returns { exists: false } with an error message on 404', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(makeResponse(404, {}));

    const result = await checkNameExists('nobody');

    expect(result.exists).toBe(false);
    expect(result.data).toBeNull();
    expect(result.error).toMatch(/not registered/i);
  });

  it('returns { exists: false } when the response name does not match', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      makeResponse(200, { name: 'different' })
    );

    const result = await checkNameExists('alice');

    expect(result.exists).toBe(false);
    expect(result.data).toBeNull();
  });

  it('returns { exists: true } (safe default) when fetch throws a network error', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
      new Error('Network error')
    );

    const result = await checkNameExists('alice');

    expect(result.exists).toBe(true); // graceful fallback
    expect(result.data).toBeNull();
    expect(result.error).toMatch(/network error/i);
  });

  it('calls /names/<name> endpoint with the correct URL', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(makeResponse(200, { name: 'bob' }));

    await checkNameExists('bob');

    expect(fetchSpy).toHaveBeenCalledWith('/names/bob');
  });
});
