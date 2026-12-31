import { useMemo, useState } from 'react';
import { Avatar, Box } from '@mui/material';
import { qortalAvatarViewerSources } from '../utils/mentionSearch';

export function SubscreenAvatar({ size = 24 }: { size?: number }) {
  const sources = useMemo(() => qortalAvatarViewerSources('Subscreen'), []);
  const [index, setIndex] = useState(0);

  return (
    <Avatar
      alt=""
      aria-hidden
      data-testid="subscreen-avatar"
      src={sources[index]}
      variant="rounded"
      imgProps={{
        onError: () => {
          setIndex((current) =>
            current + 1 < sources.length ? current + 1 : current
          );
        },
      }}
      sx={{
        bgcolor: 'rgba(192, 72, 255, 0.16)',
        borderRadius: size <= 20 ? '4px' : '6px',
        fontSize: size <= 20 ? 10 : 12,
        fontWeight: 800,
        height: size,
        width: size,
      }}
    >
      S
    </Avatar>
  );
}

export function WatchInSubscreenLabel() {
  return (
    <Box
      component="span"
      sx={{ alignItems: 'center', display: 'inline-flex', gap: 0.5 }}
    >
      Watch in
      <SubscreenAvatar size={16} />
    </Box>
  );
}
