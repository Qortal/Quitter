import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, CircularProgress, IconButton, Typography } from '@mui/material';
import AddPhotoAlternateIcon from '@mui/icons-material/AddPhotoAlternate';
import CloseIcon from '@mui/icons-material/Close';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import type { MediaAttachment } from '../utils/postQdn';
import {
  attachmentKind,
  defaultAttachmentTitle,
  formatFileSize,
  guessMimeFromFilename,
  humanizeAttachmentFilename,
  type PostAttachment,
} from '../utils/qdnAttachments';
import {
  isAttachmentThumbnailFile,
  prepareAttachmentThumbnail,
} from '../utils/attachmentThumbnail';
import { AttachmentCover } from './AttachmentCover';
import {
  AttachmentCard,
  AttachmentCoverBox,
  AttachmentFileActions,
  AttachmentFileRow,
  AttachmentKindIcon,
} from './PostAttachments';
import { ThemedAudioPlayer, type AudioTrackPreview } from './ThemedAudioPlayer';

type FileEntry = { item: MediaAttachment; index: number };

function entryFilename(item: MediaAttachment): string {
  return (
    item.attachmentFilename ||
    item.existingAttachment?.filename ||
    item.file.name
  );
}

/** The attachment as the published post will show it. */
function draftAttachment(
  item: MediaAttachment,
  userName: string
): PostAttachment {
  const base = item.existingAttachment;
  const filename = entryFilename(item);
  return {
    name: base?.name || userName,
    service: base?.service || 'FILE',
    identifier: base?.identifier || `draft:${filename}`,
    filename,
    mimeType:
      base?.mimeType || item.file.type || guessMimeFromFilename(filename),
    size: item.file.size || base?.size,
    title: item.attachmentTitle || base?.title,
    // A newly picked cover replaces the published one in the preview.
    thumbnail: item.thumbnailPreview ? undefined : base?.thumbnail,
    key: base?.key,
    iv: base?.iv,
  };
}

/** Whether a file in the composer plays as audio in the post. */
export function isComposerAudioFile(item: MediaAttachment): boolean {
  return (
    item.type === 'file' &&
    attachmentKind(
      draftAttachment(item, item.existingAttachment?.name || '')
    ) === 'audio'
  );
}

/** A cover the composer holds locally (picked, or from Q-Share / Web Builder). */
function localCover(item: MediaAttachment): string | undefined {
  if (item.thumbnailPreview) return item.thumbnailPreview;
  const preview = item.preview || '';
  return preview.startsWith('blob:') || preview.startsWith('data:')
    ? preview
    : undefined;
}

const fileIds = new WeakMap<File, number>();
let nextFileId = 0;
function fileId(file: File): number {
  let id = fileIds.get(file);
  if (id == null) {
    id = ++nextFileId;
    fileIds.set(file, id);
  }
  return id;
}

/** Object URLs for files picked from the device, so audio plays before publish. */
function useLocalFileUrls(files: File[]): Map<File, string> {
  const [urls, setUrls] = useState<Map<File, string>>(() => new Map());
  useEffect(() => {
    const next = new Map<File, string>();
    files.forEach((file) => {
      if (file.size) next.set(file, URL.createObjectURL(file));
    });
    setUrls(next);
    return () => next.forEach((url) => URL.revokeObjectURL(url));
  }, [files]);
  return urls;
}

export function ComposerAttachments({
  media,
  userName,
  onEdit,
  onRemove,
  onMove,
  onThumbnail,
  only,
}: {
  media: MediaAttachment[];
  userName: string;
  onEdit: (index: number) => void;
  onRemove: (index: number) => void;
  onMove: (from: number, to: number) => void;
  onThumbnail: (index: number, file: File, preview: string) => void;
  /** Just the audio player, or just the other files, each placed on its own. */
  only?: 'audio' | 'files';
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pickFor = useRef<number | null>(null);
  const [preparing, setPreparing] = useState<number | null>(null);

  const entries: FileEntry[] = media
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.type === 'file');
  const isAudio = ({ item }: FileEntry) =>
    attachmentKind(draftAttachment(item, userName)) === 'audio';
  const audio = only === 'files' ? [] : entries.filter(isAudio);
  const allOthers = entries.filter((entry) => !isAudio(entry));
  const others = only === 'audio' ? [] : allOthers;
  const audioKey = audio.map(({ item }) => fileId(item.file)).join(',');
  const audioFiles = useMemo(
    () => audio.map(({ item }) => item.file),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [audioKey]
  );
  const localUrls = useLocalFileUrls(audioFiles);

  if (!audio.length && !others.length) return null;

  const pickThumbnail = (index: number) => {
    pickFor.current = index;
    inputRef.current?.click();
  };

  const fileActions = (
    entry: FileEntry,
    position: number,
    group: FileEntry[]
  ) => {
    const filename = entryFilename(entry.item);
    const prev = group[position - 1];
    const next = group[position + 1];
    return (
      <>
        {group.length > 1 ? (
          <>
            <IconButton
              size="small"
              aria-label={`Move ${filename} up`}
              disabled={!prev}
              onClick={() => prev && onMove(entry.index, prev.index)}
            >
              <KeyboardArrowUpIcon fontSize="small" />
            </IconButton>
            <IconButton
              size="small"
              aria-label={`Move ${filename} down`}
              disabled={!next}
              onClick={() => next && onMove(entry.index, next.index)}
            >
              <KeyboardArrowDownIcon fontSize="small" />
            </IconButton>
          </>
        ) : null}
        <IconButton
          size="small"
          aria-label={`Edit attachment ${filename}`}
          onClick={() => onEdit(entry.index)}
        >
          <EditOutlinedIcon fontSize="small" />
        </IconButton>
        <IconButton
          size="small"
          aria-label={`Remove file ${entry.index + 1}`}
          data-close-x="plain"
          onClick={() => onRemove(entry.index)}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      </>
    );
  };

  const audioPreviews: AudioTrackPreview[] = audio.map(({ item }) => ({
    src: localUrls.get(item.file),
    coverUrl: localCover(item),
    local: !item.existingAttachment,
  }));

  return (
    <Box
      data-testid="composer-attachments"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 1,
        width: '100%',
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*,.jpg,.jpeg,.png,.webp,.gif,.bmp,.avif"
        data-testid="composer-attachment-thumb-input"
        style={{ display: 'none' }}
        onChange={(event) => {
          const file = event.target.files?.[0];
          const index = pickFor.current;
          event.target.value = '';
          pickFor.current = null;
          if (index == null || !isAttachmentThumbnailFile(file)) return;
          setPreparing(index);
          void prepareAttachmentThumbnail(file!)
            .then((prepared) => {
              onThumbnail(index, prepared, URL.createObjectURL(prepared));
            })
            .catch(() => {
              /* keep the previous cover if this image cannot be encoded */
            })
            .finally(() => setPreparing(null));
        }}
      />
      {audio.length > 0 ? (
        <AttachmentCard>
          <ThemedAudioPlayer
            tracks={audio.map(({ item }) => draftAttachment(item, userName))}
            previews={audioPreviews}
            parkable={false}
            onCoverClick={(_track, position) => {
              const entry = audio[position];
              if (entry) pickThumbnail(entry.index);
            }}
            renderActions={(_track, position) => {
              const entry = audio[position];
              return entry ? fileActions(entry, position, audio) : null;
            }}
          />
        </AttachmentCard>
      ) : null}
      {others.map((entry, position) => {
        const attachment = draftAttachment(entry.item, userName);
        const kind = attachmentKind(attachment);
        const cover = localCover(entry.item);
        const title = defaultAttachmentTitle(
          attachment.title || attachment.filename
        );
        const hasCover = Boolean(cover || attachment.thumbnail);
        return (
          <AttachmentCard key={`${attachment.identifier}:${entry.index}`}>
            <AttachmentFileRow>
              <AttachmentCoverBox
                role="button"
                tabIndex={0}
                aria-label={hasCover ? 'Change thumbnail' : 'Add thumbnail'}
                onClick={() => pickThumbnail(entry.index)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    pickThumbnail(entry.index);
                  }
                }}
                sx={{ position: 'relative', cursor: 'pointer' }}
              >
                {preparing === entry.index ? (
                  <CircularProgress size={20} />
                ) : cover ? (
                  <img
                    src={cover}
                    alt=""
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                    }}
                  />
                ) : (
                  <AttachmentCover
                    thumbnail={attachment.thumbnail}
                    fallback={<AttachmentKindIcon kind={kind} />}
                  />
                )}
                <Box
                  aria-hidden
                  sx={{
                    position: 'absolute',
                    right: 2,
                    bottom: 2,
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    bgcolor: 'rgba(0, 0, 0, 0.6)',
                    color: '#fff',
                  }}
                >
                  <AddPhotoAlternateIcon sx={{ fontSize: 13 }} />
                </Box>
              </AttachmentCoverBox>
              <Box
                sx={{ minWidth: 0, flex: '1 1 160px', cursor: 'pointer' }}
                onClick={() => onEdit(entry.index)}
              >
                <Typography noWrap fontWeight={700}>
                  {title}
                </Typography>
                <Typography variant="body2" color="text.secondary" noWrap>
                  {humanizeAttachmentFilename(attachment.filename)}
                  {attachment.size
                    ? ` · ${formatFileSize(attachment.size)}`
                    : ''}
                  {` · ${attachment.name}`}
                </Typography>
              </Box>
              <AttachmentFileActions>
                {fileActions(entry, position, others)}
              </AttachmentFileActions>
            </AttachmentFileRow>
          </AttachmentCard>
        );
      })}
      {/* Once, under the files when they are shown on their own. */}
      {only !== 'audio' || !allOthers.length ? (
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ alignSelf: 'flex-start' }}
        >
          Tap a cover to add or change its thumbnail
        </Typography>
      ) : null}
    </Box>
  );
}
