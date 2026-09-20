import { QTUBE_VIDEO_BASE } from '../constants/qdn';

declare const qortalRequest: (params: {
  action: string;
  name: string;
  service: string;
  identifier: string;
}) => Promise<unknown>;

export interface QTubeVideoRef {
  name: string;
  identifier: string;
  service: 'DOCUMENT';
}

const QTUBE_APP_RE =
  /qortal:\/\/APP\/Q-?Tube\/video\/([^/\s?#]+)\/([^/\s?#]+)/i;
const QTUBE_RESOURCE_RE =
  /qortal:\/\/(?:use-embed\/)?(VIDEO|DOCUMENT)\/([^/\s?#]+)\/([^/\s?#]+)/i;
const QTUBE_LINK_RE =
  /qortal:\/\/(?:APP\/Q-?Tube\/video\/[^\s]+|(?:use-embed\/)?(?:VIDEO|DOCUMENT)\/[^\s]+)/gi;
const QTUBE_ID_RE = /^(qtube_vid_|MYTEST3_vid_|MYTEST_vid_)/i;

export function decodeLinkPart(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function isQTubeIdentifier(identifier: string): boolean {
  return QTUBE_ID_RE.test(identifier.replace(/_metadata$/i, ''));
}

export function toMetadataIdentifier(
  identifier: string,
  fromVideoService: boolean
) {
  if (identifier.endsWith('_metadata')) {
    return identifier;
  }
  if (fromVideoService || isQTubeIdentifier(identifier)) {
    return `${identifier}_metadata`;
  }
  return identifier;
}

export function readQdnJson(
  response: unknown
): Record<string, unknown> | null {
  if (!response) {
    return null;
  }
  if (typeof response === 'object') {
    return response as Record<string, unknown>;
  }
  if (typeof response !== 'string') {
    return null;
  }
  try {
    const parsed = JSON.parse(response);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Try base64 next.
  }
  try {
    const parsed = JSON.parse(decodeURIComponent(escape(atob(response))));
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return null;
  }
  return null;
}

export function parseQTubeLink(url: string): QTubeVideoRef | null {
  const trimmed = url.trim().replace(/[.,;:!?)\]]+$/, '');

  const appMatch = trimmed.match(QTUBE_APP_RE);
  if (appMatch) {
    return {
      name: decodeLinkPart(appMatch[1]),
      identifier: toMetadataIdentifier(decodeLinkPart(appMatch[2]), false),
      service: 'DOCUMENT',
    };
  }

  const resourceMatch = trimmed.match(QTUBE_RESOURCE_RE);
  if (!resourceMatch) {
    return null;
  }

  const service = resourceMatch[1].toUpperCase();
  const name = decodeLinkPart(resourceMatch[2]);
  const identifier = decodeLinkPart(resourceMatch[3]);

  if (service === 'DOCUMENT' && !isQTubeIdentifier(identifier)) {
    return null;
  }

  return {
    name,
    identifier: toMetadataIdentifier(identifier, service === 'VIDEO'),
    service: 'DOCUMENT',
  };
}

export function findQTubeLinks(
  text: string
): Array<{ url: string; ref: QTubeVideoRef }> {
  const found: Array<{ url: string; ref: QTubeVideoRef }> = [];
  const matches = text.match(QTUBE_LINK_RE) || [];

  for (const raw of matches) {
    const url = raw.replace(/[.,;:!?)\]]+$/, '');
    const after = text[text.indexOf(url) + url.length];
    if (after && !/\s/.test(after)) {
      continue;
    }
    const ref = parseQTubeLink(url);
    if (ref) {
      found.push({ url, ref });
    }
  }

  return found;
}

export function removeUrlFromText(text: string, url: string): string {
  return text
    .split(url)
    .join('')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function readVideoMetadata(
  response: unknown
): { videoReference?: unknown } | null {
  const parsed = readQdnJson(response);
  if (!parsed?.videoReference) {
    return null;
  }
  return parsed;
}

export async function fetchQTubeMetadata(
  ref: QTubeVideoRef
): Promise<QTubeVideoRef | null> {
  const candidates = [ref.identifier];
  if (!ref.identifier.endsWith('_metadata')) {
    candidates.push(`${ref.identifier}_metadata`);
  } else if (ref.identifier.endsWith('_metadata')) {
    candidates.push(ref.identifier.replace(/_metadata$/, ''));
  }

  for (const identifier of candidates) {
    try {
      const response = await qortalRequest({
        action: 'FETCH_QDN_RESOURCE',
        name: ref.name,
        service: 'DOCUMENT',
        identifier,
      });
      if (readVideoMetadata(response)?.videoReference) {
        return { ...ref, identifier };
      }
    } catch {
      // Try the next identifier shape.
    }
  }

  return null;
}

export function qTubeAttachmentKey(ref: QTubeVideoRef): string {
  return `${ref.name}:${ref.identifier}`;
}

export function isQTubeVideoBase(identifier: string): boolean {
  return identifier.startsWith(QTUBE_VIDEO_BASE) || isQTubeIdentifier(identifier);
}
