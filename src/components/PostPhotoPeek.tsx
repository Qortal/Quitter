import { useMemo } from 'react';
import { useSetAtom } from 'jotai';
import { showError, showSuccess } from 'qapp-core';
import AddPhotoAlternateOutlinedIcon from '@mui/icons-material/AddPhotoAlternateOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import ShareOutlinedIcon from '@mui/icons-material/ShareOutlined';
import { composeSeedAtom } from '../state/global/composeSeed';
import {
  filenameForImageDataUrl,
  imageFileFrom,
  saveImageFromDataUrl,
} from '../utils/saveImage';
import {
  PhotoPeek,
  type PhotoPeekAction,
  type PhotoPeekOrigin,
} from './PhotoPeek';

export interface PostPhotoPeekState {
  open: boolean;
  index: number;
  origin: PhotoPeekOrigin;
}

/** Share the picture itself where the device can; false when it cannot. */
async function sharePicture(file: File): Promise<boolean> {
  const nav = navigator as Navigator & {
    canShare?: (data: { files: File[] }) => boolean;
  };
  if (typeof nav.share !== 'function' || !nav.canShare?.({ files: [file] })) {
    return false;
  }
  try {
    await nav.share({ files: [file] });
  } catch (error) {
    // Closing the share sheet is a choice, not a failure.
    if ((error as { name?: string })?.name !== 'AbortError') throw error;
  }
  return true;
}

/**
 * What a long-pressed photo on a post can do: start a new post with it,
 * save it, or share it.
 */
export function PostPhotoPeek({
  peek,
  photos,
  authorName,
  allowPosting,
  onClose,
  onOpenFull,
  onShareLink,
}: {
  peek: PostPhotoPeekState | null;
  photos: string[];
  authorName?: string;
  /** Off for group posts, so a private photo is not reposted in public. */
  allowPosting: boolean;
  onClose: () => void;
  onOpenFull: (index: number) => void;
  /** Share the post's link when the photo itself cannot be shared. */
  onShareLink: () => void;
}) {
  const setComposeSeed = useSetAtom(composeSeedAtom);
  const index = peek?.index ?? 0;
  const src = photos[index] || '';

  const actions = useMemo<PhotoPeekAction[]>(() => {
    const filename = filenameForImageDataUrl(src, index, authorName);
    const list: PhotoPeekAction[] = [];
    if (allowPosting) {
      list.push({
        key: 'post',
        label: 'Post photo',
        icon: <AddPhotoAlternateOutlinedIcon />,
        onSelect: async () => {
          try {
            const file = await imageFileFrom(src, filename);
            onClose();
            setComposeSeed({
              media: [
                { type: 'image', file, preview: URL.createObjectURL(file) },
              ],
            });
          } catch (error) {
            console.error('Could not start a post with this photo:', error);
            showError("Couldn't use this photo. Try again.");
          }
        },
      });
    }
    list.push(
      {
        key: 'save',
        label: 'Save photo',
        icon: <FileDownloadOutlinedIcon />,
        onSelect: async () => {
          onClose();
          try {
            const result = await saveImageFromDataUrl(src, filename);
            if (result === 'saved') showSuccess('Image saved');
          } catch (error) {
            console.error('Failed to save image:', error);
            showError("Couldn't save this image. Try again.");
          }
        },
      },
      {
        key: 'share',
        label: 'Share',
        icon: <ShareOutlinedIcon />,
        onSelect: async () => {
          onClose();
          try {
            if (await sharePicture(await imageFileFrom(src, filename))) return;
          } catch (error) {
            console.error('Could not share the photo:', error);
          }
          onShareLink();
        },
      }
    );
    return list;
  }, [
    allowPosting,
    authorName,
    index,
    onClose,
    onShareLink,
    setComposeSeed,
    src,
  ]);

  if (!peek || !src) return null;

  return (
    <PhotoPeek
      open={peek.open}
      src={src}
      alt={`Photo ${index + 1}`}
      origin={peek.origin}
      actions={actions}
      onClose={onClose}
      onOpenFull={() => {
        onClose();
        onOpenFull(index);
      }}
    />
  );
}
