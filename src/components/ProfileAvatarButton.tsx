import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { styled } from '@mui/system';
import { ImageViewer } from './ImageViewer';
import { qortalAvatarViewerSources } from '../utils/mentionSearch';
import { useRevRing } from '../hooks/useRevRing';
import { revOriginOf } from '../state/global/revs';
import { revRingRules } from '../styles/revRing';

const AvatarButton = styled('button')({
  position: 'relative',
  appearance: 'none',
  border: 'none',
  padding: 0,
  margin: 0,
  background: 'transparent',
  cursor: 'pointer',
  borderRadius: '50%',
  flexShrink: 0,
  lineHeight: 0,
  // With the gold ring on, the avatar's own coloured border would be a
  // second circle inside it.
  '&[data-rev-ring] .MuiAvatar-root': { border: 'none' },
  // The profile's big avatar gets a wider gold ring.
  '--rev-ring-gap': '3px',
  '--rev-ring-width': '2.5px',
  ...revRingRules(),
});

interface ProfileAvatarButtonProps {
  name: string;
  children: ReactNode;
}

export function ProfileAvatarButton({
  name,
  children,
}: ProfileAvatarButtonProps) {
  const sources = useMemo(() => qortalAvatarViewerSources(name), [name]);
  const [open, setOpen] = useState(false);
  const [sourceIndex, setSourceIndex] = useState(0);
  // With Revs ready, the avatar plays them; the viewer's avatar opens this one.
  const revRing = useRevRing(name);

  useEffect(() => {
    setSourceIndex(0);
  }, [name, open]);

  return (
    <>
      <AvatarButton
        type="button"
        onClick={(event) => {
          if (revRing.ring && revRing.open(revOriginOf(event.currentTarget))) {
            return;
          }
          setOpen(true);
        }}
        aria-label={
          revRing.ring ? `Watch ${name}'s Revs` : `View ${name} avatar`
        }
        data-rev-ring={revRing.ring}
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
