import { useMemo, useState } from 'react';
import { Avatar, Box, Tooltip } from '@mui/material';
import { qortalAvatarViewerSources } from '../utils/mentionSearch';
import {
  rememberLoadedAvatar,
  useAvatarStorePending,
  useLoadedAvatar,
} from '../utils/loadedAvatar';

const SUBWIRE_NAMES = ['Subwire', 'SubWire'];

/** SubWire's brand colour: its cards' edge, and their comment pill. */
export const SUBWIRE_ACCENT = '#7257d9';

export function SubwireAvatar({ size = 24 }: { size?: number }) {
  const sources = useMemo(
    () => SUBWIRE_NAMES.flatMap((name) => qortalAvatarViewerSources(name)),
    []
  );
  const [index, setIndex] = useState(0);
  // The copy kept on this device, or the one another card already loaded.
  const kept = useLoadedAvatar(SUBWIRE_NAMES[0]);
  const waiting = useAvatarStorePending();

  return (
    <Avatar
      alt=""
      aria-hidden
      data-testid="subwire-avatar"
      src={kept ?? (waiting ? undefined : sources[index])}
      variant="rounded"
      imgProps={{
        onLoad: (event) =>
          rememberLoadedAvatar(
            SUBWIRE_NAMES[0],
            event.currentTarget.currentSrc,
            event.currentTarget
          ),
        onError: () => {
          setIndex((current) =>
            current + 1 < sources.length ? current + 1 : current
          );
        },
      }}
      sx={{
        bgcolor: 'rgba(114, 87, 217, 0.16)',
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

/**
 * Sits next to the "SubWire" source label when a link names one of SubWire's
 * test copies, so readers know Open goes to the copy, not the live app.
 */
export function SubwireTestLabel({ app }: { app: string }) {
  return (
    <Tooltip arrow placement="top" title={`Opens SubWire's test copy, ${app}`}>
      <Box
        component="span"
        data-testid="subwire-test-label"
        sx={{
          border: '1px solid',
          borderColor: 'divider',
          borderRadius: '4px',
          color: 'text.secondary',
          fontSize: 10.5,
          fontWeight: 700,
          lineHeight: '16px',
          px: 0.6,
        }}
      >
        test
      </Box>
    </Tooltip>
  );
}

export function OpenInSubwireLabel() {
  return (
    <Box
      component="span"
      sx={{ alignItems: 'center', display: 'inline-flex', gap: 0.5 }}
    >
      Open in
      <SubwireAvatar size={16} />
    </Box>
  );
}
