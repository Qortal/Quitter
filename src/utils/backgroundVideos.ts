export type BackgroundVideoEncryption = {
  encryptionType: 'streamed-v1';
  iv: string;
  key: string;
  mimeType: string;
};

export type BackgroundVideoRepost = {
  originalPostName: string;
  originalPostIdentifier: string;
  originalPostService: string;
};

/** Snapshot of the post a minimized video came from. */
export type BackgroundVideoPost = {
  text: string;
  created?: number;
  groupId?: number;
  likeIdentifier: string;
  authorName: string;
  replyToIdentifier: string;
  replyToName: string;
  service: string;
  reposterName?: string;
  repostMetadata?: BackgroundVideoRepost;
  images?: unknown;
  videos?: unknown;
};

export type BackgroundVideo = {
  id: string;
  name: string;
  service: string;
  identifier: string;
  title: string;
  poster?: string;
  filename?: string;
  encryption?: BackgroundVideoEncryption;
  post?: BackgroundVideoPost;
  status: string;
  percent: number;
  addedAt: number;
};

export function backgroundVideoId(video: {
  service: string;
  name: string;
  identifier: string;
}): string {
  return `${video.service}:${video.name}:${video.identifier}`;
}

export function parkBackgroundVideo(
  current: BackgroundVideo[],
  video: Omit<BackgroundVideo, 'id' | 'status' | 'percent' | 'addedAt'>
): BackgroundVideo[] {
  const id = backgroundVideoId(video);
  const existing = current.find((entry) => entry.id === id);
  const next: BackgroundVideo = {
    ...video,
    id,
    status: existing?.status || 'SEARCHING',
    percent: existing?.percent || 0,
    addedAt: Date.now(),
    post: video.post ?? existing?.post,
  };
  return [next, ...current.filter((entry) => entry.id !== id)];
}

export function patchBackgroundVideo(
  current: BackgroundVideo[],
  id: string,
  patch: Partial<Pick<BackgroundVideo, 'status' | 'percent'>>
): BackgroundVideo[] {
  return current.map((entry) =>
    entry.id === id ? { ...entry, ...patch } : entry
  );
}

export function backgroundVideoPostContext(
  post: {
    data?: {
      text?: string;
      groupId?: number;
      images?: unknown;
      videos?: unknown;
      repostMetadata?: {
        originalPostName?: string;
        originalPostIdentifier?: string;
        originalPostService?: string;
      } | null;
    } | null;
    qortalMetadata: {
      name: string;
      identifier: string;
      service: string;
      created?: number;
    };
    reposterName?: string;
  },
  text?: string
): BackgroundVideoPost {
  const meta = post.data?.repostMetadata;
  const isRepost = Boolean(meta?.originalPostIdentifier);
  return {
    text: text ?? post.data?.text ?? '',
    created: post.qortalMetadata.created,
    groupId: post.data?.groupId,
    likeIdentifier:
      (isRepost && meta?.originalPostIdentifier) ||
      post.qortalMetadata.identifier,
    authorName:
      (isRepost && meta?.originalPostName) || post.qortalMetadata.name,
    replyToIdentifier: post.qortalMetadata.identifier,
    replyToName: post.qortalMetadata.name,
    service: post.qortalMetadata.service,
    ...(post.reposterName ? { reposterName: post.reposterName } : {}),
    ...(meta?.originalPostIdentifier &&
    meta.originalPostName &&
    meta.originalPostService
      ? {
          repostMetadata: {
            originalPostName: meta.originalPostName,
            originalPostIdentifier: meta.originalPostIdentifier,
            originalPostService: meta.originalPostService,
          },
        }
      : {}),
    ...(post.data?.images ? { images: post.data.images } : {}),
    ...(post.data?.videos ? { videos: post.data.videos } : {}),
  };
}

export function backgroundVideoStatusLabel(
  status: string,
  percent: number
): string {
  if (status === 'READY') return 'Ready to play';
  if (status === 'FAILED_TO_DOWNLOAD') return 'Could not fetch';
  if (status === 'NOT_PUBLISHED') return 'Video was not published';
  if (status === 'DOWNLOADED') return 'Building video…';
  if (status === 'REFETCHING') return 'Reconnecting…';
  const share = Math.max(0, Math.min(100, Math.round(percent)));
  if (status === 'DOWNLOADING' || status === 'MISSING_DATA' || share > 0) {
    return `Fetching ${share}%`;
  }
  return 'Fetching…';
}
