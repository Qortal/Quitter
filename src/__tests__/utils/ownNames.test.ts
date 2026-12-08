import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchOwnNames } from '../../utils/ownNames';

function node(...answers: Array<() => Promise<unknown>>) {
  const fetchMock = vi.fn(() =>
    (answers.length > 1 ? answers.shift()! : answers[0])()
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const names =
  (...list: unknown[]) =>
  async () => ({
    ok: true,
    json: async () => list.map((name) => ({ name })),
  });

describe('fetchOwnNames', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('asks the node once for everyone asking at the same time', async () => {
    const fetchMock = node(names('alice', 'bob'));
    const answers = await Promise.all([
      fetchOwnNames('addr'),
      fetchOwnNames('addr'),
      fetchOwnNames('addr'),
    ]);
    expect(answers).toEqual([
      ['alice', 'bob'],
      ['alice', 'bob'],
      ['alice', 'bob'],
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/names/address/addr');
  });

  it('reuses the answer for half a minute, then asks again', async () => {
    vi.useFakeTimers();
    const fetchMock = node(names('alice'), names('alice', 'newname'));
    expect(await fetchOwnNames('addr')).toEqual(['alice']);
    vi.advanceTimersByTime(29_000);
    expect(await fetchOwnNames('addr')).toEqual(['alice']);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(2_000);
    expect(await fetchOwnNames('addr')).toEqual(['alice', 'newname']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('keeps addresses apart', async () => {
    const fetchMock = node(names('alice'), names('carol'));
    expect(await fetchOwnNames('one')).toEqual(['alice']);
    expect(await fetchOwnNames('two')).toEqual(['carol']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('remembers no failure: the next ask tries again', async () => {
    const fetchMock = node(
      async () => ({ ok: false, json: async () => [] }),
      names('alice')
    );
    await expect(fetchOwnNames('addr')).rejects.toThrow(
      'Failed to fetch names'
    );
    expect(await fetchOwnNames('addr')).toEqual(['alice']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('leaves out rows without a name', async () => {
    node(names('alice', null, 7, ''));
    expect(await fetchOwnNames('addr')).toEqual(['alice']);
  });
});
