import { useEffect, useState, type ReactNode } from 'react';
import { Box, Button, Skeleton, Typography } from '@mui/material';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import { showError } from 'qapp-core';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import { openQortalAppOrWebsite } from '../utils/qortalAppMetadata';

/** Pieces every Q-App card shares (QAppRichCards, QShareCollectionCard). */

export function useLoaded<T>(load: () => Promise<T>, key: string) {
  const [state, setState] = useState<{
    key: string;
    value?: T;
    failed?: boolean;
  }>({ key });
  useEffect(() => {
    let cancelled = false;
    load().then(
      (value) => {
        if (!cancelled) setState({ key, value });
      },
      () => {
        if (!cancelled) setState({ key, failed: true });
      }
    );
    return () => {
      cancelled = true;
    };
    // `key` names everything `load` reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const current = state.key === key ? state : { key };
  return {
    loading: !('value' in current) && !current.failed,
    value: current.value,
  };
}

export function formatDate(ms: number): string {
  if (!ms) return '';
  return new Date(ms).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function AppIcon({ name }: { name: string }) {
  return (
    <QortalAvatar
      name={name}
      variant="rounded"
      sx={{ width: 22, height: 22, borderRadius: '6px', fontSize: 11 }}
    />
  );
}

/** Opens a `qortal://` link in a new Hub tab. */
export function openQortalLink(url: string) {
  void openQortalAppOrWebsite(url).catch(() =>
    showError("Couldn't open the app. Try again.")
  );
}

export function OpenButton({ url, label }: { url: string; label: string }) {
  return (
    <Button
      variant="contained"
      endIcon={<OpenInNewRoundedIcon sx={{ fontSize: '16px !important' }} />}
      onClick={(event) => {
        event.stopPropagation();
        openQortalLink(url);
      }}
      sx={{
        borderRadius: '10px',
        flexShrink: 0,
        fontSize: 13,
        fontWeight: 700,
        minHeight: 36,
        ml: 'auto',
        px: 1.75,
        textTransform: 'none',
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </Button>
  );
}

export function Byline({ name, extra }: { name: string; extra?: ReactNode[] }) {
  return (
    <>
      <QortalAvatar name={name} sx={{ width: 18, height: 18, fontSize: 10 }} />
      <Box component="span" sx={{ color: 'text.primary', fontWeight: 600 }}>
        <QortalDisplayName name={name} />
      </Box>
      {(extra || []).filter(Boolean).map((part, index) => (
        <Box
          component="span"
          key={index}
          sx={{ '&::before': { content: '"·"', mr: 0.75 } }}
        >
          {part}
        </Box>
      ))}
    </>
  );
}

export function LoadingBody() {
  return (
    <>
      <Skeleton height={26} width="70%" />
      <Skeleton height={18} width="45%" />
      <Skeleton height={18} width="90%" />
    </>
  );
}

export function Unavailable({ text }: { text: string }) {
  return (
    <Typography sx={{ color: 'text.secondary', fontSize: 13.5 }}>
      {text}
    </Typography>
  );
}
