import {
  attachmentThumbnailUrl,
  dataUrlToImageFile,
  decodeLinkPart,
  guessMimeFromFilename,
  parseQdnResourceLink,
  waitForQdnResource,
  type AttachmentThumbnail,
  type PostAttachment,
} from './qdnAttachments';

declare const qortalRequest: (params: Record<string, unknown>) => Promise<unknown>;

export const QORTAL_WEB_INDEX_SCHEMA = 'qwb-qortal-web-index-v1';
export const QORTAL_WEB_INDEX_DOCUMENT_ID = '.__qwb__/qortal-web-index.json';
export const QWB_SITE_CONFIG_FILE = 'qwb-site-config.json';
export const SHARE_FOLDER_FILE_HASH_PREFIX = 'folder-';
export const SHARE_FOLDER_DIR_HASH_PREFIX = 'folderdir-';

export type WebBuilderFolderLink = {
  name: string;
  fileId?: string;
  folderId?: string;
  url: string;
};

export type WebBuilderFolderFile = {
  id: string;
  title: string;
  filename: string;
  mimeType: string;
  size?: number;
  folderPath: string[];
  publisher: string;
  service: string;
  identifier: string;
  thumbnailHref?: string;
  blockTitle?: string;
  sitePublisher?: string;
};

const FOLDER_RESOURCE_SERVICES = new Set(['FILE', 'AUDIO', 'VIDEO']);

export function matchesFolderFileId(
  file: Pick<WebBuilderFolderFile, 'id'>,
  fileId: string
): boolean {
  const want = String(fileId || '').trim();
  if (!want) return false;
  const id = String(file.id || '').trim();
  if (id === want) return true;
  if (id.endsWith(`:file:${want}`)) return true;
  if (id.endsWith(`:file:${want}:folder-tab`)) return true;
  const content = id.includes(':') ? id.split(':file:').pop() || '' : id;
  return content === want || content.replace(/:folder-tab$/i, '') === want;
}

type QortalWebIndexEntry = {
  id?: string;
  kind?: string;
  title?: string;
  description?: string;
  href?: string;
  publisher?: string;
  blockTitle?: string;
  thumbHref?: string;
  createdAt?: number;
  meta?: Record<string, unknown>;
};

type QortalWebSiteIndex = {
  schema?: string;
  sitePublisher?: string;
  entries?: QortalWebIndexEntry[];
};

type ShareFoldersFileEntry = {
  id?: string;
  title?: string;
  filename?: string;
  mimeType?: string;
  size?: number;
  publisherName?: string;
  fileIdentifier?: string;
  publishedAt?: number;
  thumbnailHref?: string;
  publishedResourceService?: string;
};

type ShareFoldersFolderNode = {
  id?: string;
  title?: string;
  defaultThumbnailHref?: string;
  files?: ShareFoldersFileEntry[];
  children?: ShareFoldersFolderNode[];
};

function stripTrailingPunctuation(value: string): string {
  return value.replace(/[.,;:!?)\]]+$/, '');
}

function decodeHashSeg(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function parseFolderHash(raw: string): { fileId?: string; folderId?: string } | null {
  const hash = String(raw || '')
    .replace(/^#+/, '')
    .trim()
    .split(/[?#]/)[0];
  if (!hash) return null;
  if (hash.startsWith(SHARE_FOLDER_DIR_HASH_PREFIX)) {
    const folderId = decodeHashSeg(hash.slice(SHARE_FOLDER_DIR_HASH_PREFIX.length)).trim();
    return folderId ? { folderId } : null;
  }
  if (hash.startsWith(SHARE_FOLDER_FILE_HASH_PREFIX)) {
    const fileId = decodeHashSeg(hash.slice(SHARE_FOLDER_FILE_HASH_PREFIX.length)).trim();
    return fileId ? { fileId } : null;
  }
  return null;
}

export function parseWebBuilderFolderLink(input: string): WebBuilderFolderLink | null {
  const url = stripTrailingPunctuation(String(input || '').trim());
  if (!url) return null;

  const qortal = url.match(
    /^qortal:\/\/WEBSITE\/([^/\s?#]+)(?:\/([^?#]*))?(?:#([^]*))?$/i
  );
  if (qortal) {
    const parsed = parseFolderHash(qortal[3] || '');
    if (!parsed) return null;
    const name = decodeLinkPart(qortal[1]).trim();
    if (!name) return null;
    return { name, url, ...parsed };
  }

  const render = url.match(
    /\/(?:render\/)?WEBSITE\/([^/\s?#]+)(?:\/[^#]*)?(?:#([^]*))?/i
  );
  if (render) {
    const parsed = parseFolderHash(render[2] || '');
    if (!parsed) return null;
    const name = decodeLinkPart(render[1]).trim();
    if (!name) return null;
    return { name, url, ...parsed };
  }

  const hashOnly = parseFolderHash(url);
  if (hashOnly && (url.startsWith('#') || url.startsWith(SHARE_FOLDER_FILE_HASH_PREFIX) || url.startsWith(SHARE_FOLDER_DIR_HASH_PREFIX))) {
    return null;
  }

  return null;
}

export function isWebBuilderFolderLink(url: string): boolean {
  return parseWebBuilderFolderLink(url) !== null;
}

export function thumbnailFromHref(href?: string): AttachmentThumbnail | undefined {
  const raw = String(href || '').trim();
  if (!raw) return undefined;

  const embed = raw.match(/^qortal:\/\/use-embed\/(IMAGE|THUMBNAIL)\?(.+)$/i);
  if (embed) {
    const params = new URLSearchParams(embed[2]);
    const name = decodeLinkPart(params.get('name') || '').trim();
    const identifier = decodeLinkPart(params.get('identifier') || '').trim();
    if (!name || !identifier) return undefined;
    return {
      name,
      service: embed[1].toUpperCase() === 'THUMBNAIL' ? 'THUMBNAIL' : 'IMAGE',
      identifier,
    };
  }

  const match = raw.match(
    /^qortal:\/\/(IMAGE|THUMBNAIL)\/([^/\s?#]+)(?:\/([^/\s?#]+))?/i
  );
  if (match) {
    const service = match[1].toUpperCase() === 'THUMBNAIL' ? 'THUMBNAIL' : 'IMAGE';
    const name = decodeLinkPart(match[2]).trim();
    const identifier = decodeLinkPart(match[3] || (service === 'THUMBNAIL' ? 'qortal_avatar' : '')).trim();
    if (name && identifier) return { name, service, identifier };
  }

  const arbitrary = raw.match(
    /\/arbitrary\/(IMAGE|THUMBNAIL)\/([^/?#]+)\/([^/?#]+)/i
  );
  if (!arbitrary) return undefined;
  const name = decodeLinkPart(arbitrary[2]).trim();
  const identifier = decodeLinkPart(arbitrary[3]).trim();
  if (!name || !identifier) return undefined;
  return {
    name,
    service: arbitrary[1].toUpperCase() === 'THUMBNAIL' ? 'THUMBNAIL' : 'IMAGE',
    identifier,
  };
}

function websiteAssetUrl(siteName: string, href: string): string | undefined {
  const raw = String(href || '').trim();
  if (!raw || /^(https?:|data:|blob:|qortal:)/i.test(raw)) return undefined;
  const path = raw.replace(/^\.\//, '').replace(/^\/+/, '');
  if (!path) return undefined;
  const name = String(siteName || '').trim();
  if (!name) return undefined;
  return `/arbitrary/WEBSITE/${encodeURIComponent(name)}/default?filepath=${encodeURIComponent(path)}`;
}

function looksLikeImageHref(href: string): boolean {
  const raw = String(href || '').trim();
  if (!raw) return false;
  if (/^data:image\//i.test(raw)) return true;
  if (/\/(?:IMAGE|THUMBNAIL)\//i.test(raw)) return true;
  if (/\.(png|jpe?g|gif|webp|svg|avif|bmp)(\?|#|$)/i.test(raw)) return true;
  return false;
}

export function webBuilderThumbnailPreviewUrl(
  file: Pick<WebBuilderFolderFile, 'thumbnailHref' | 'publisher' | 'sitePublisher'>
): string | undefined {
  const href = String(file.thumbnailHref || '').trim();
  if (!href) return undefined;
  if (/^(https?:|data:|blob:)/i.test(href)) return href;
  const parsed = thumbnailFromHref(href);
  if (parsed) {
    return attachmentThumbnailUrl(parsed, { async: true });
  }
  if (!looksLikeImageHref(href) && !/^[^:]+\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i.test(href)) {
    return undefined;
  }
  return websiteAssetUrl(file.sitePublisher || file.publisher, href);
}

type ImageProbe =
  | { kind: 'file'; file: File }
  | { kind: 'pending' }
  | { kind: 'miss' };

async function probeImageFile(
  url: string,
  timeoutMs: number
): Promise<ImageProbe> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    const response = await fetch(url, { signal: controller.signal });
    window.clearTimeout(timer);
    if (!response.ok) return { kind: 'miss' };
    const blob = await response.blob();
    const type = blob.type || '';
    if (blob.size < 24) return { kind: 'pending' };
    if (type && !type.startsWith('image/') && type !== 'application/octet-stream') {
      return { kind: 'pending' };
    }
    return {
      kind: 'file',
      file: new File([blob], 'thumbnail.jpg', {
        type: type.startsWith('image/') ? type : 'image/jpeg',
      }),
    };
  } catch {
    return { kind: 'miss' };
  }
}

export async function hydrateWebBuilderThumbnail(
  file: Pick<WebBuilderFolderFile, 'thumbnailHref' | 'publisher' | 'sitePublisher'>
): Promise<{
  preview: string;
  thumbnailFile?: File;
  thumbnail?: AttachmentThumbnail;
} | null> {
  const href = String(file.thumbnailHref || '').trim();
  if (!href) return null;

  if (href.startsWith('data:image/')) {
    const thumbnailFile = dataUrlToImageFile(href);
    if (!thumbnailFile) return { preview: href };
    return {
      preview: URL.createObjectURL(thumbnailFile),
      thumbnailFile,
    };
  }

  const parsed = thumbnailFromHref(href);
  const previewHref = webBuilderThumbnailPreviewUrl(file);
  const probe = previewHref ? await probeImageFile(previewHref, 4000) : { kind: 'miss' as const };
  if (probe.kind === 'file') {
    return {
      preview: URL.createObjectURL(probe.file),
      thumbnailFile: probe.file,
      ...(parsed ? { thumbnail: parsed } : {}),
    };
  }

  if (parsed && probe.kind === 'pending') {
    await waitForQdnResource(parsed.name, parsed.service, parsed.identifier, {
      timeoutMs: 20_000,
    });
    const readyUrl = attachmentThumbnailUrl(parsed, { async: false });
    const ready = readyUrl ? await probeImageFile(readyUrl, 8000) : { kind: 'miss' as const };
    if (ready.kind === 'file') {
      return {
        preview: URL.createObjectURL(ready.file),
        thumbnailFile: ready.file,
        thumbnail: parsed,
      };
    }
  }

  if (parsed) {
    return {
      preview: attachmentThumbnailUrl(parsed, { async: true }) || previewHref || '',
      thumbnail: parsed,
    };
  }

  return previewHref ? { preview: previewHref } : null;
}

export function webBuilderFileToAttachment(
  file: WebBuilderFolderFile
): PostAttachment {
  const filename = file.filename || file.identifier || 'file';
  const thumbnail = thumbnailFromHref(file.thumbnailHref);
  return {
    name: file.publisher,
    service: file.service || 'FILE',
    identifier: file.identifier,
    filename,
    mimeType: file.mimeType || guessMimeFromFilename(filename),
    ...(file.size ? { size: file.size } : {}),
    title: file.title || filename,
    source: file.identifier.startsWith('qshare_file_') ? 'qshare' : 'qdn',
    ...(thumbnail ? { thumbnail } : {}),
  };
}

function entryToFolderFile(entry: QortalWebIndexEntry): WebBuilderFolderFile | null {
  const meta = entry.meta || {};
  if (meta.folderTabMirror) return null;
  if (meta.fromShareFolders !== true && entry.kind !== 'folder' && entry.kind !== 'library') {
    return null;
  }
  const href = String(entry.href || '').trim();
  const resource = parseQdnResourceLink(href);
  if (!resource || !resource.identifier) return null;
  if (!FOLDER_RESOURCE_SERVICES.has(resource.service)) return null;
  const filename =
    String(meta.filename || '').trim() ||
    resource.identifier;
  const folderPath = Array.isArray(meta.folderPath)
    ? meta.folderPath.map((part) => String(part || '').trim()).filter(Boolean)
    : [];
  const size = Number(meta.size);
  const contentRef = String(meta.contentRef || '').replace(/^file:/, '').trim();
  const id =
    contentRef ||
    String(entry.id || `${resource.name}:${resource.identifier}`);
  return {
    id,
    title: String(entry.title || filename).trim() || filename,
    filename,
    mimeType:
      String(meta.mimeType || '').trim() || guessMimeFromFilename(filename),
    ...(Number.isFinite(size) && size > 0 ? { size } : {}),
    folderPath,
    publisher: String(entry.publisher || resource.name).trim(),
    service: resource.service || 'FILE',
    identifier: resource.identifier,
    thumbnailHref: String(entry.thumbHref || meta.folderDefaultThumbnailHref || '').trim() || undefined,
    blockTitle: String(entry.blockTitle || '').trim() || undefined,
    sitePublisher:
      String(meta.indexSitePublisher || entry.publisher || resource.name).trim() ||
      undefined,
  };
}

export function folderFilesFromIndex(data: unknown): WebBuilderFolderFile[] {
  if (!data || typeof data !== 'object') return [];
  const index = data as QortalWebSiteIndex;
  const seen = new Set<string>();
  const files: WebBuilderFolderFile[] = [];
  for (const entry of index.entries || []) {
    const file = entryToFolderFile(entry);
    if (!file) continue;
    const key = `${file.publisher}:${file.service}:${file.identifier}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    files.push(file);
  }
  return files;
}

async function fetchJsonResource(
  name: string,
  service: string,
  identifier: string,
  filepath?: string
): Promise<unknown> {
  if (typeof qortalRequest === 'function') {
    try {
      const payload: Record<string, unknown> = {
        action: 'FETCH_QDN_RESOURCE',
        name,
        service,
        identifier,
      };
      if (filepath) payload.filepath = filepath;
      return await qortalRequest(payload);
    } catch {
      /* fall through */
    }
  }

  const path = filepath
    ? `/arbitrary/${encodeURIComponent(service)}/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}?filepath=${encodeURIComponent(filepath)}`
    : `/arbitrary/${encodeURIComponent(service)}/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`;
  const response = await fetch(path);
  if (!response.ok) return null;
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function fetchQortalWebIndex(
  publisher: string
): Promise<QortalWebSiteIndex | null> {
  const name = String(publisher || '').trim();
  if (!name) return null;

  if (typeof qortalRequest === 'function') {
    try {
      const rows = await qortalRequest({
        action: 'SEARCH_QDN_RESOURCES',
        service: 'DOCUMENT',
        name,
        identifier: QORTAL_WEB_INDEX_DOCUMENT_ID,
        exactMatch: true,
        limit: 1,
        reverse: true,
        mode: 'ALL',
      });
      const hit = Array.isArray(rows) ? rows[0] : null;
      const hitName = hit && typeof hit === 'object' ? String((hit as { name?: string }).name || name) : name;
      const data = await fetchJsonResource(
        hitName,
        'DOCUMENT',
        QORTAL_WEB_INDEX_DOCUMENT_ID
      );
      if (data && typeof data === 'object') return data as QortalWebSiteIndex;
    } catch {
      /* fall through */
    }
  }

  const data = await fetchJsonResource(
    name,
    'DOCUMENT',
    QORTAL_WEB_INDEX_DOCUMENT_ID
  );
  return data && typeof data === 'object' ? (data as QortalWebSiteIndex) : null;
}

function walkFolderNodes(
  nodes: ShareFoldersFolderNode[] | undefined,
  folderPath: string[],
  inheritedThumb: string,
  out: WebBuilderFolderFile[],
  onlyFolderId?: string,
  insideTarget = false,
  sitePublisher?: string
): void {
  for (const node of nodes || []) {
    const id = String(node.id || '').trim();
    const title = String(node.title || '').trim();
    const path = [...folderPath, title].filter(Boolean);
    const folderThumb = String(node.defaultThumbnailHref || inheritedThumb || '').trim();
    const nextInside = onlyFolderId ? insideTarget || id === onlyFolderId : true;
    if (nextInside) {
      for (const file of node.files || []) {
        const identifier = String(file.fileIdentifier || '').trim();
        const publisher = String(file.publisherName || '').trim();
        if (!identifier || !publisher || !Number(file.publishedAt)) continue;
        const filename = String(file.filename || identifier).trim();
        const service = String(file.publishedResourceService || 'FILE').toUpperCase();
        out.push({
          id: String(file.id || identifier),
          title: String(file.title || filename).trim() || filename,
          filename,
          mimeType:
            String(file.mimeType || '').trim() || guessMimeFromFilename(filename),
          ...(Number(file.size) > 0 ? { size: Number(file.size) } : {}),
          folderPath: path,
          publisher,
          service: service === 'AUDIO' || service === 'VIDEO' ? service : 'FILE',
          identifier,
          thumbnailHref:
            String(file.thumbnailHref || folderThumb || '').trim() || undefined,
          ...(sitePublisher ? { sitePublisher } : {}),
        });
      }
    }
    if (node.children?.length) {
      walkFolderNodes(
        node.children,
        path,
        folderThumb,
        out,
        onlyFolderId,
        nextInside,
        sitePublisher
      );
    }
  }
}

function collectShareFolderBlocks(config: Record<string, unknown>): ShareFoldersFolderNode[][] {
  const trees: ShareFoldersFolderNode[][] = [];
  const scan = (blocks: unknown) => {
    if (!Array.isArray(blocks)) return;
    for (const block of blocks) {
      if (!block || typeof block !== 'object') continue;
      const row = block as { type?: string; rootFolders?: ShareFoldersFolderNode[] };
      if (row.type === 'shareFolders' && Array.isArray(row.rootFolders)) {
        trees.push(row.rootFolders);
      }
    }
  };
  scan(config.blocks);
  if (Array.isArray(config.pages)) {
    for (const page of config.pages) {
      if (page && typeof page === 'object') {
        scan((page as { blocks?: unknown }).blocks);
      }
    }
  }
  return trees;
}

function extractSnEmbedConfig(html: string): Record<string, unknown> | null {
  const match = String(html || '').match(
    /<script[^>]*\bid\s*=\s*["']sn-embed-config["'][^>]*>([\s\S]*?)<\/script>/i
  );
  const raw = match?.[1]?.trim();
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

function configHasShareFolders(config: Record<string, unknown> | null): boolean {
  return Boolean(config && collectShareFolderBlocks(config).length);
}

async function fetchWebsiteJson(path: string): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetch(path);
    if (!response.ok) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
      return null;
    }
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const trimmed = text.trim();
    if (trimmed.startsWith('{')) {
      const data = JSON.parse(trimmed) as Record<string, unknown>;
      return data && typeof data === 'object' ? data : null;
    }
    return extractSnEmbedConfig(text);
  } catch {
    return null;
  }
}

async function loadWebBuilderSiteConfig(
  publisher: string
): Promise<Record<string, unknown> | null> {
  const name = String(publisher || '').trim();
  if (!name) return null;

  const paths = [
    `/arbitrary/WEBSITE/${encodeURIComponent(name)}/default?filepath=${encodeURIComponent(QWB_SITE_CONFIG_FILE)}`,
    `/arbitrary/WEBSITE/${encodeURIComponent(name)}/${encodeURIComponent(QWB_SITE_CONFIG_FILE)}`,
    `/arbitrary/WEBSITE/${encodeURIComponent(name)}/default?filepath=index.html`,
  ];
  for (const path of paths) {
    const data = await fetchWebsiteJson(path);
    if (configHasShareFolders(data)) return data;
    const pointer = String(data?.qwbExternalSiteConfig || '').trim();
    if (pointer && pointer !== QWB_SITE_CONFIG_FILE) {
      const follow = await fetchWebsiteJson(
        `/arbitrary/WEBSITE/${encodeURIComponent(name)}/default?filepath=${encodeURIComponent(pointer)}`
      );
      if (configHasShareFolders(follow)) return follow;
    }
  }

  const viaFile = await fetchJsonResource(name, 'WEBSITE', QWB_SITE_CONFIG_FILE);
  if (viaFile && typeof viaFile === 'object' && configHasShareFolders(viaFile as Record<string, unknown>)) {
    return viaFile as Record<string, unknown>;
  }
  const viaDefault = await fetchJsonResource(
    name,
    'WEBSITE',
    'default',
    QWB_SITE_CONFIG_FILE
  );
  if (
    viaDefault &&
    typeof viaDefault === 'object' &&
    configHasShareFolders(viaDefault as Record<string, unknown>)
  ) {
    return viaDefault as Record<string, unknown>;
  }
  return null;
}

function filesFromSiteConfig(
  config: Record<string, unknown>,
  onlyFolderId?: string,
  sitePublisher?: string
): WebBuilderFolderFile[] {
  const files: WebBuilderFolderFile[] = [];
  const seen = new Set<string>();
  for (const tree of collectShareFolderBlocks(config)) {
    walkFolderNodes(tree, [], '', files, onlyFolderId, false, sitePublisher);
  }
  return files.filter((file) => {
    const key = `${file.publisher}:${file.service}:${file.identifier}`.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function fetchWebBuilderSiteFolders(
  publisher: string,
  onlyFolderId?: string
): Promise<WebBuilderFolderFile[]> {
  const config = await loadWebBuilderSiteConfig(publisher);
  if (!config) return [];
  return filesFromSiteConfig(config, onlyFolderId, String(publisher || '').trim());
}

export async function listWebBuilderFolderFiles(
  publisher: string
): Promise<WebBuilderFolderFile[]> {
  const name = String(publisher || '').trim();
  if (!name) return [];
  const index = await fetchQortalWebIndex(name);
  const fromIndex = folderFilesFromIndex(index);
  if (fromIndex.length) return fromIndex;
  return fetchWebBuilderSiteFolders(name);
}

export async function resolveWebBuilderFolderFiles(
  input: string
): Promise<WebBuilderFolderFile[]> {
  const link = parseWebBuilderFolderLink(input);
  if (link) {
    if (link.fileId) {
      const fromIndex = folderFilesFromIndex(
        await fetchQortalWebIndex(link.name)
      );
      const indexMatch = fromIndex.find((file) =>
        matchesFolderFileId(file, link.fileId!)
      );
      if (indexMatch) return [indexMatch];
      const fromSite = await fetchWebBuilderSiteFolders(link.name);
      const siteMatch = fromSite.find((file) =>
        matchesFolderFileId(file, link.fileId!)
      );
      return siteMatch ? [siteMatch] : [];
    }
    if (link.folderId) {
      return fetchWebBuilderSiteFolders(link.name, link.folderId);
    }
  }

  const publisher = String(input || '').trim();
  if (!publisher || publisher.includes('://') || publisher.includes('#')) {
    return [];
  }
  return listWebBuilderFolderFiles(publisher);
}

export async function resolveWebBuilderFolderInput(
  input: string
): Promise<PostAttachment[]> {
  const files = await resolveWebBuilderFolderFiles(input);
  return files.map(webBuilderFileToAttachment);
}
