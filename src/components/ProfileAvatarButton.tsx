import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { styled } from '@mui/system';
import { ImageViewer } from './ImageViewer';
import { qortalAvatarViewerSources } from '../utils/mentionSearch';

const AvatarButton = styled('button')({
  appearance: 'none',
  border: 'none',
  padding: 0,
  margin: 0,
  background: 'transparent',
  cursor: 'pointer',
  borderRadius: '50%',
  flexShrink: 0,
  lineHeight: 0,
});

interface ProfileAvatarButtonProps {
  name: string;
  children: ReactNode;
}

export function ProfileAvatarButton({ name, children }: ProfileAvatarButtonProps) {
  const sources = useMemo(() => qortalAvatarViewerSources(name), [name]);
  const [open, setOpen] = useState(false);
  const [sourceIndex, setSourceIndex] = useState(0);

  useEffect(() => {
    setSourceIndex(0);
  }, [name, open]);

  return (
    <>
      <AvatarButton
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`View ${name} avatar`}
      >
        {children}
      </AvatarButton>
      <ImageViewer
        open={open}
        images={[sources[sourceIndex] || sources[0]]}
        index={0}
        authorName={name}
        onClose={() => setOpen(false)}
        onIndexChange={() => undefined}
        onImageError={() => {
          setSourceIndex((current) =>
            current + 1 < sources.length ? current + 1 : current
          );
        }}
      />
    </>
  );
}
