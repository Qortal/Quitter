// hooks/useMediaInfo.ts
import { useCallback } from 'react';
import type { MediaInfo, ReadChunkFunc } from 'mediainfo.js';

function makeReadChunk(file: File): ReadChunkFunc {
  return async (chunkSize: number, offset: number) =>
    new Uint8Array(await file.slice(offset, offset + chunkSize).arrayBuffer());
}

let mediaInfo: Promise<MediaInfo<'text'>> | null = null;
let analyzing: Promise<unknown> = Promise.resolve();

/**
 * MediaInfo is a 2.4 MB WASM file. It loads the first time a video is
 * attached, not with every composer, and all composers share that instance.
 */
function loadMediaInfo(): Promise<MediaInfo<'text'>> {
  if (!mediaInfo) {
    mediaInfo = import('mediainfo.js')
      .then(({ default: mediaInfoFactory }) =>
        mediaInfoFactory({
          format: 'text',
          locateFile: () => `${import.meta.env.BASE_URL}MediaInfoModule.wasm`,
        })
      )
      .catch((error) => {
        mediaInfo = null;
        throw error;
      });
  }
  return mediaInfo;
}

/** One file at a time: the shared instance cannot read two at once. */
function analyze(file: File): Promise<string> {
  const run = analyzing.then(async () => {
    const info = await loadMediaInfo();
    return info.analyzeData(file.size, makeReadChunk(file));
  });
  analyzing = run.catch(() => undefined);
  return run;
}

export function useMediaInfo() {
  /**
   * Analyzes the file and returns the full MediaInfo text output.
   */
  const getMediaInfo = useCallback(
    async (file: File): Promise<string | null> => {
      try {
        return await analyze(file);
      } catch (err) {
        console.error('Failed to analyze media info:', err);
        return null;
      }
    },
    []
  );

  /**
   * Detects if the file uses HEVC (H.265) codec.
   */
  const isHEVC = useCallback(
    async (file: File): Promise<boolean> => {
      const result = await getMediaInfo(file);
      if (!result) return false;

      // Normalize result and match HEVC in a more robust way
      const normalized = result.toLowerCase();
      return normalized.includes('format') && normalized.includes('hevc');
    },
    [getMediaInfo]
  );

  return {
    getMediaInfo,
    isHEVC,
  };
}
