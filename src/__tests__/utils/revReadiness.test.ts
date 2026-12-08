import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../utils/revQdn', () => ({
  fetchRevDocument: vi.fn(),
}));

vi.mock('../../utils/qdnAttachments', () => ({
  waitForQdnResource: vi.fn(),
}));

import { fetchRevDocument } from '../../utils/revQdn';
import { waitForQdnResource } from '../../utils/qdnAttachments';
import {
  REV_FETCH_ATTEMPTS,
  cancelAllRevDownloads,
  forgetRev,
  peekReadyRev,
  prepareRev,
  releaseRev,
  resetRevReadiness,
  revGaveUp,
} from '../../utils/revReadiness';

const row = { name: 'ann', identifier: 'rev-1', created: 1 };
const document = {
  name: 'ann',
  media: { type: 'video', service: 'VIDEO', identifier: 'rev-1_m' },
  poster: { service: 'IMAGE', identifier: 'rev-1_p' },
  layers: [],
};

/** Documents that arrive only when told, by Rev identifier. */
function holdDocuments() {
  const arrivals = new Map<string, () => void>();
  vi.mocked(fetchRevDocument).mockImplementation(
    (_name, identifier) =>
      new Promise((resolve) => {
        arrivals.set(identifier, () => resolve(document as never));
      })
  );
  return {
    /** Its document comes, and what follows from that has run. */
    arrive: async (identifier: string) => {
      arrivals.get(identifier)?.();
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
    /** The Revs whose documents were asked for, in order. */
    started: () =>
      vi
        .mocked(fetchRevDocument)
        .mock.calls.map(([, identifier]) => identifier),
  };
}

/** Waits for files that end only when told, or when called off. */
function holdFiles() {
  const waits: { signal?: AbortSignal; arrive: (ready: boolean) => void }[] =
    [];
  vi.mocked(waitForQdnResource).mockImplementation(
    (_name, _service, _identifier, options) =>
      new Promise<boolean>((resolve) => {
        waits.push({ signal: options?.signal, arrive: resolve });
        options?.signal?.addEventListener('abort', () => resolve(false));
      })
  );
  return waits;
}

describe('revReadiness', () => {
  beforeEach(() => {
    resetRevReadiness();
    vi.mocked(fetchRevDocument).mockReset();
    vi.mocked(waitForQdnResource).mockReset();
  });

  it('counts a Rev ready once its document, poster, and video are in', async () => {
    vi.mocked(fetchRevDocument).mockResolvedValue(document as never);
    vi.mocked(waitForQdnResource).mockResolvedValue(true);

    const ready = await prepareRev(row);

    expect(ready).toEqual({ row, document });
    expect(peekReadyRev('rev-1')).toEqual({ row, document });
    expect(waitForQdnResource).toHaveBeenCalledWith(
      'ann',
      'IMAGE',
      'rev-1_p',
      expect.objectContaining({ giveUpOn: expect.any(Array) })
    );
    expect(waitForQdnResource).toHaveBeenCalledWith(
      'ann',
      'VIDEO',
      'rev-1_m',
      expect.any(Object)
    );
  });

  it('fetches each Rev once, however many times it is asked for', async () => {
    vi.mocked(fetchRevDocument).mockResolvedValue(document as never);
    vi.mocked(waitForQdnResource).mockResolvedValue(true);

    await Promise.all([prepareRev(row), prepareRev(row), prepareRev(row)]);
    await prepareRev(row);

    expect(fetchRevDocument).toHaveBeenCalledTimes(1);
  });

  it('is not ready while the video is still missing', async () => {
    vi.mocked(fetchRevDocument).mockResolvedValue(document as never);
    vi.mocked(waitForQdnResource).mockImplementation(
      async (_name, service) => service !== 'VIDEO'
    );

    await expect(prepareRev(row)).resolves.toBeNull();
    expect(peekReadyRev('rev-1')).toBeNull();
    expect(revGaveUp('rev-1')).toBe(false);
  });

  describe('with photos stuck on it', () => {
    const withPhotos = {
      ...document,
      drawing: { service: 'IMAGE', identifier: 'rev-1_d' },
      layers: [
        { id: 't', type: 'text', text: 'Hi' },
        { id: 'a', type: 'image', identifier: 'rev-1_i0' },
        { id: 'b', type: 'image', identifier: 'rev-1_i1', behind: true },
      ],
    };

    it('waits for every photo too, like the poster', async () => {
      vi.mocked(fetchRevDocument).mockResolvedValue(withPhotos as never);
      vi.mocked(waitForQdnResource).mockResolvedValue(true);

      await expect(prepareRev(row)).resolves.toEqual({
        row,
        document: withPhotos,
      });
      expect(
        vi
          .mocked(waitForQdnResource)
          .mock.calls.map(
            ([, service, identifier]) => `${service} ${identifier}`
          )
      ).toEqual([
        'IMAGE rev-1_p',
        'VIDEO rev-1_m',
        'IMAGE rev-1_d',
        'IMAGE rev-1_i0',
        'IMAGE rev-1_i1',
      ]);
      const posterOptions = vi.mocked(waitForQdnResource).mock.calls[0][3];
      for (const call of vi.mocked(waitForQdnResource).mock.calls.slice(3)) {
        expect(call[3]).toMatchObject({
          timeoutMs: posterOptions?.timeoutMs,
          giveUpOn: posterOptions?.giveUpOn,
          signal: expect.any(AbortSignal),
        });
      }
    });

    it('is not ready while one photo is still missing, and tries again later', async () => {
      vi.mocked(fetchRevDocument).mockResolvedValue(withPhotos as never);
      vi.mocked(waitForQdnResource).mockImplementation(
        async (_name, _service, identifier) => identifier !== 'rev-1_i1'
      );

      await expect(prepareRev(row)).resolves.toBeNull();
      expect(peekReadyRev('rev-1')).toBeNull();
      expect(revGaveUp('rev-1')).toBe(false);
    });

    it('stops waiting for photos when the background is called off', async () => {
      vi.mocked(fetchRevDocument).mockResolvedValue(withPhotos as never);
      const files = holdFiles();
      const passed = prepareRev(row);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(files).toHaveLength(5);

      cancelAllRevDownloads();
      expect(files.every((wait) => wait.signal?.aborted)).toBe(true);
      await expect(passed).resolves.toBeNull();
    });
  });

  it('waits a while before trying a failed Rev again, and gives up after a few tries', async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(fetchRevDocument).mockResolvedValue(null);

      await prepareRev(row);
      // Too soon: no second try yet.
      await prepareRev(row);
      expect(fetchRevDocument).toHaveBeenCalledTimes(1);

      for (let attempt = 1; attempt < REV_FETCH_ATTEMPTS; attempt++) {
        vi.advanceTimersByTime(3 * 60_000);
        await prepareRev(row);
      }
      expect(fetchRevDocument).toHaveBeenCalledTimes(REV_FETCH_ATTEMPTS);
      expect(revGaveUp('rev-1')).toBe(true);

      vi.advanceTimersByTime(3 * 60_000);
      await prepareRev(row);
      expect(fetchRevDocument).toHaveBeenCalledTimes(REV_FETCH_ATTEMPTS);
    } finally {
      vi.useRealTimers();
    }
  });

  it('gives someone waiting to watch a fresh try after a failed one', async () => {
    vi.mocked(fetchRevDocument).mockResolvedValueOnce(null);
    vi.mocked(fetchRevDocument).mockResolvedValue(document as never);
    vi.mocked(waitForQdnResource).mockResolvedValue(true);

    await expect(prepareRev(row)).resolves.toBeNull();
    // The background waits its turn to try again; a tap doesn't.
    await expect(prepareRev(row)).resolves.toBeNull();
    await expect(prepareRev(row, { urgent: true })).resolves.toEqual({
      row,
      document,
    });
    expect(fetchRevDocument).toHaveBeenCalledTimes(2);
  });

  it('uses a document the caller has, rather than fetching it again', async () => {
    vi.mocked(waitForQdnResource).mockResolvedValue(true);

    await expect(
      prepareRev(row, { document: document as never })
    ).resolves.toEqual({
      row,
      document,
    });
    expect(fetchRevDocument).not.toHaveBeenCalled();
  });

  it('starts over after a Rev is forgotten', async () => {
    vi.mocked(fetchRevDocument).mockResolvedValue(document as never);
    vi.mocked(waitForQdnResource).mockResolvedValue(true);
    await prepareRev(row);
    forgetRev('rev-1');
    expect(peekReadyRev('rev-1')).toBeNull();
    await prepareRev(row);
    expect(fetchRevDocument).toHaveBeenCalledTimes(2);
  });

  it('downloads only a few Revs at once', async () => {
    let running = 0;
    let most = 0;
    vi.mocked(fetchRevDocument).mockImplementation(async () => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      return document as never;
    });
    vi.mocked(waitForQdnResource).mockResolvedValue(true);

    await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        prepareRev({ ...row, identifier: `rev-${index}` })
      )
    );

    expect(most).toBeLessThanOrEqual(4);
    expect(most).toBeGreaterThan(1);
  });

  it('starts a Rev someone is waiting to watch ahead of the background', async () => {
    // Every background place is taken by downloads that don't finish.
    vi.mocked(fetchRevDocument).mockImplementation(() => new Promise(() => {}));
    for (let index = 0; index < 6; index++) {
      void prepareRev({ ...row, identifier: `bg-${index}` });
    }
    expect(fetchRevDocument).toHaveBeenCalledTimes(4);

    void prepareRev({ ...row, identifier: 'watching' }, { urgent: true });
    expect(fetchRevDocument).toHaveBeenLastCalledWith('ann', 'watching');

    // One already waiting in line starts as soon as someone asks for it.
    vi.mocked(fetchRevDocument).mockClear();
    void prepareRev({ ...row, identifier: 'bg-5' }, { urgent: true });
    await vi.waitFor(() =>
      expect(fetchRevDocument).toHaveBeenCalledWith('ann', 'bg-5')
    );
    // The one before it in line still waits for a place.
    expect(fetchRevDocument).toHaveBeenCalledTimes(1);
  });

  it('tells how far the photo or video has come, to whoever asks', async () => {
    vi.mocked(fetchRevDocument).mockResolvedValue(document as never);
    let report: (percent: number) => void = () => undefined;
    let arrive: (ready: boolean) => void = () => undefined;
    vi.mocked(waitForQdnResource).mockImplementation(
      async (_name, service, _identifier, options) => {
        if (service !== 'VIDEO') return true;
        report = (percent) =>
          options?.onProgress?.({ ready: false, percent, status: '' });
        return new Promise<boolean>((resolve) => (arrive = resolve));
      }
    );
    const first = vi.fn();
    const later = vi.fn();
    const done = prepareRev(row, { onProgress: first });
    await vi.waitFor(() => expect(waitForQdnResource).toHaveBeenCalledTimes(2));
    report(40);
    expect(first).toHaveBeenLastCalledWith(40);

    // Asking again while it comes hears where it is, then what follows.
    void prepareRev(row, { onProgress: later });
    expect(later).toHaveBeenLastCalledWith(40);
    report(75);
    expect(first).toHaveBeenLastCalledWith(75);
    expect(later).toHaveBeenLastCalledWith(75);

    arrive(true);
    await expect(done).resolves.toEqual({ row, document });
  });

  it('fetches the next Revs to watch ahead of the background, in turn', async () => {
    const documents = holdDocuments();
    vi.mocked(waitForQdnResource).mockResolvedValue(true);
    for (let index = 0; index < 5; index++) {
      void prepareRev({ ...row, identifier: `bg-${index}` });
    }
    void prepareRev({ ...row, identifier: 'next-1' }, { soon: true });
    void prepareRev({ ...row, identifier: 'next-2' }, { soon: true });
    // Asked for again as one to watch soon, one in line moves up too.
    void prepareRev({ ...row, identifier: 'bg-4' }, { soon: true });
    // They wait for a place like the others.
    expect(documents.started()).toEqual(['bg-0', 'bg-1', 'bg-2', 'bg-3']);

    for (const done of ['bg-0', 'bg-1', 'bg-2', 'bg-3']) {
      await documents.arrive(done);
    }
    await vi.waitFor(() => expect(documents.started()).toHaveLength(7));
    expect(documents.started().slice(4)).toEqual(['next-1', 'next-2', 'bg-4']);
  });

  it('lets go of a Rev nobody waits to watch before fetching its files', async () => {
    const documents = holdDocuments();
    vi.mocked(waitForQdnResource).mockResolvedValue(true);
    for (let index = 0; index < 4; index++) {
      void prepareRev({ ...row, identifier: `bg-${index}` });
    }
    const passed = prepareRev(
      { ...row, identifier: 'passed' },
      { urgent: true }
    );
    expect(documents.started()).toContain('passed');

    // Moved past before its document came: its photo or video isn't waited
    // for, it doesn't count as a failed try, and it can be fetched again.
    releaseRev('passed');
    await documents.arrive('passed');
    await expect(passed).resolves.toBeNull();
    expect(waitForQdnResource).not.toHaveBeenCalled();
    expect(revGaveUp('passed')).toBe(false);
    void prepareRev({ ...row, identifier: 'passed' }, { urgent: true });
    expect(documents.started().filter((id) => id === 'passed')).toHaveLength(2);
  });

  it('keeps fetching a Rev let go of once its files are on their way', async () => {
    const documents = holdDocuments();
    const files: ((ready: boolean) => void)[] = [];
    vi.mocked(waitForQdnResource).mockImplementation(
      () => new Promise<boolean>((resolve) => files.push(resolve))
    );
    for (let index = 0; index < 4; index++) {
      void prepareRev({ ...row, identifier: `bg-${index}` });
    }
    const watched = prepareRev(row, { urgent: true });
    await documents.arrive('rev-1');
    await vi.waitFor(() => expect(waitForQdnResource).toHaveBeenCalled());
    releaseRev('rev-1');
    files.forEach((arrive) => arrive(true));
    await expect(watched).resolves.toEqual({ row, document });
    expect(peekReadyRev('rev-1')).toEqual({ row, document });
  });

  it('lets a Rev fetched in its own turn carry on when let go of', async () => {
    const documents = holdDocuments();
    vi.mocked(waitForQdnResource).mockResolvedValue(true);
    const watched = prepareRev(row, { urgent: true });
    releaseRev('rev-1');
    await documents.arrive('rev-1');
    await expect(watched).resolves.toEqual({ row, document });
  });

  describe('calling off the background', () => {
    it('stops every download, without counting any as a failed try', async () => {
      const documents = holdDocuments();
      const files = holdFiles();
      const background = Array.from({ length: 6 }, (_, index) =>
        prepareRev({ ...row, identifier: `bg-${index}` })
      );
      // Four take the places: two wait for files, two for their documents.
      // The last two wait in line.
      await documents.arrive('bg-0');
      await documents.arrive('bg-1');
      expect(files).toHaveLength(4);

      cancelAllRevDownloads();
      expect(files.every((wait) => wait.signal?.aborted)).toBe(true);
      // Documents that come after it was called off fetch no files.
      await documents.arrive('bg-2');
      await documents.arrive('bg-3');

      await expect(Promise.all(background)).resolves.toEqual(
        Array(6).fill(null)
      );
      expect(files).toHaveLength(4);
      // Those in line never started.
      expect(documents.started()).toEqual(['bg-0', 'bg-1', 'bg-2', 'bg-3']);
      expect(revGaveUp('bg-0')).toBe(false);

      // Every place is free again, and a Rev called off starts afresh.
      for (let index = 0; index < 5; index++) {
        void prepareRev({ ...row, identifier: `bg-${index}` });
      }
      expect(documents.started().slice(4)).toEqual([
        'bg-0',
        'bg-1',
        'bg-2',
        'bg-3',
      ]);
    });

    it('lets a Rev someone is watching carry on', async () => {
      const documents = holdDocuments();
      const files = holdFiles();
      const watched = prepareRev(row, { urgent: true });
      // Started in the background, then opened: it is watched now too.
      const opened = prepareRev({ ...row, identifier: 'opened' });
      void prepareRev({ ...row, identifier: 'opened' }, { urgent: true });
      await documents.arrive('rev-1');
      await documents.arrive('opened');

      cancelAllRevDownloads();
      expect(files.some((wait) => wait.signal?.aborted)).toBe(false);

      files.forEach((wait) => wait.arrive(true));
      await expect(watched).resolves.toEqual({ row, document });
      await expect(opened).resolves.toMatchObject({
        row: { identifier: 'opened' },
      });
    });

    it('stops a Rev nobody watches any more', async () => {
      const documents = holdDocuments();
      const files = holdFiles();
      const passed = prepareRev(row, { urgent: true });
      await documents.arrive('rev-1');
      // Its files are on their way, so letting go alone doesn't stop it.
      releaseRev('rev-1');

      cancelAllRevDownloads();
      expect(files.every((wait) => wait.signal?.aborted)).toBe(true);
      await expect(passed).resolves.toBeNull();
      expect(revGaveUp('rev-1')).toBe(false);
    });
  });
});
