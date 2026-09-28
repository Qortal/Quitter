import type { ReactNode } from 'react';
import { Box, type SxProps, type Theme } from '@mui/material';
import { useGroupAvatarSrc } from '../hooks/useGroupAvatarSrc';

/** A group's avatar as a plain image, or the fallback until one has loaded. */
export function GroupAvatarImage({
  ownerName,
  groupId,
  alt,
  fallback = null,
  sx,
}: {
  ownerName?: string;
  groupId?: number;
  alt: string;
  fallback?: ReactNode;
  sx?: SxProps<Theme>;
}) {
  const src = useGroupAvatarSrc(ownerName, groupId);
  if (!src) return <>{fallback}</>;
  return <Box component="img" alt={alt} src={src} sx={sx} />;
}
