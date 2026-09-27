/**
 * Dates and wording Torq can show for an edited post.
 * Qortal keeps the latest file. Older copies are only present when the
 * transaction itself still holds the text.
 */

const VERSION_GAP_MS = 1_500;
const SAME_MOMENT_MS = 120_000;
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export interface HistoryEntry {
  at: number;
  title: 'Published' | 'Edited';
  text: string;
  missing: boolean;
  pictures: string[];
  files: string[];
}

export interface ChainPoint {
  at: number;
  text?: string | null;
  pictures?: string[];
  files?: string[];
}

export function buildEditView(input: {
  created?: number;
  updated?: number;
  text?: string;
  pictures?: string[];
  files?: string[];
  chain?: ChainPoint[];
}): HistoryEntry[] {
  const created = Number(input.created) || 0;
  const updated = Number(input.updated) || 0;
  const latestAt = updated > created ? updated : created || updated;
  const older: HistoryEntry[] = [];

  for (const point of input.chain || []) {
    if (!point.at || point.at >= latestAt - VERSION_GAP_MS) continue;
    if (older.some((item) => Math.abs(item.at - point.at) < SAME_MOMENT_MS)) {
      continue;
    }
    older.push(point.text
      ? {
          at: point.at,
          title: 'Published',
          text: point.text,
          missing: false,
          pictures: point.pictures || [],
          files: point.files || [],
        }
      : {
          at: point.at,
          title: 'Published',
          text: '',
          missing: true,
          pictures: [],
          files: [],
        });
  }

  older.sort((a, b) => a.at - b.at);
  if (
    created &&
    latestAt - created > VERSION_GAP_MS &&
    !older.some((item) => Math.abs(item.at - created) < SAME_MOMENT_MS)
  ) {
    older.unshift({
      at: created,
      title: 'Published',
      text: '',
      missing: true,
      pictures: [],
      files: [],
    });
  }

  const versions: HistoryEntry[] = [
    ...older,
    {
      at: latestAt,
      title: 'Edited',
      text: input.text || '',
      missing: false,
      pictures: input.pictures || [],
      files: input.files || [],
    },
  ];

  return versions.map((entry, index) => ({
    ...entry,
    title: index === 0 ? 'Published' : 'Edited',
  }));
}

export function formatRevisionDate(at: number): string {
  if (!at) return '';
  try {
    return new Date(at).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export async function loadChainRevisions(
  name: string,
  identifier: string,
  created: number
): Promise<ChainPoint[]> {
  if (!name.trim() || !identifier.trim() || typeof fetch !== 'function') {
    return [];
  }
  const found: Array<Record<string, unknown>> = [];
  let offset = 0;
  for (let page = 0; page < 6; page += 1) {
    const params = new URLSearchParams({
      service: 'DOCUMENT',
      name,
      confirmationStatus: 'BOTH',
      limit: '50',
      offset: String(offset),
      reverse: 'true',
    });
    let rows: unknown;
    try {
      const response = await fetch(`/arbitrary/search?${params.toString()}`);
      if (!response.ok) break;
      rows = await response.json();
    } catch {
      break;
    }
    if (!Array.isArray(rows) || rows.length === 0) break;
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const item = row as Record<string, unknown>;
      if (item.identifier === identifier && item.method !== 'DELETE') {
        found.push(item);
      }
    }
    const oldest = Number(
      (rows[rows.length - 1] as { timestamp?: number })?.timestamp || 0
    );
    offset += rows.length;
    if (rows.length < 50) break;
    if (created && oldest && oldest <= created) break;
  }

  found.sort((a, b) => Number(a.timestamp || 0) - Number(b.timestamp || 0));
  const points: ChainPoint[] = [];
  const seen = new Set<string>();
  for (const item of found) {
    const key = String(item.signature || item.timestamp || points.length);
    if (seen.has(key)) continue;
    seen.add(key);
    const at = Number(item.timestamp || 0);
    points.push({ at, ...(await textFromTransaction(item)) });
  }
  return points;
}

async function textFromTransaction(
  tx: Record<string, unknown>
): Promise<Pick<ChainPoint, 'text' | 'pictures' | 'files'>> {
  const dataType = String(tx.dataType || '').toUpperCase();
  if (dataType === 'DATA_HASH') return { text: null };
  const compression = String(tx.compression || 'NONE').toUpperCase();
  if (compression !== 'NONE') return { text: null };
  const size = Number(tx.size || 0);
  if (size > 1_500_000) return { text: null };
  const data = typeof tx.data === 'string' ? tx.data.trim() : '';
  if (!data || data.length > 2_000_000) return { text: null };
  try {
    const parsed = data.startsWith('{')
      ? parseJson(data)
      : parseJson(new TextDecoder().decode(decodeBase58(data)));
    if (!parsed || typeof parsed !== 'object') return { text: null };
    const record = parsed as Record<string, unknown>;
    if (typeof record.text !== 'string') return { text: null };
    return { text: record.text };
  } catch {
    return { text: null };
  }
}

function parseJson(value: string): unknown {
  const start = value.indexOf('{');
  if (start < 0) return null;
  try {
    return JSON.parse(value.slice(start));
  } catch {
    return null;
  }
}

function decodeBase58(value: string): Uint8Array {
  if (!value) return new Uint8Array();
  const bytes = [0];
  for (const char of value) {
    const code = BASE58.indexOf(char);
    if (code < 0) throw new Error('Invalid base58');
    let carry = code;
    for (let i = 0; i < bytes.length; i += 1) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  let leading = 0;
  for (const char of value) {
    if (char !== '1') break;
    leading += 1;
  }
  const out = new Uint8Array(leading + bytes.length);
  for (let i = 0; i < bytes.length; i += 1) {
    out[out.length - 1 - i] = bytes[i];
  }
  return out;
}
