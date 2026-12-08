import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Avatar,
  Box,
  Button,
  CircularProgress,
  Skeleton,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import PublicRoundedIcon from '@mui/icons-material/PublicRounded';
import { showSuccess, useGlobal } from 'qapp-core';
import { useAtomValue } from 'jotai';
import { memberGroupsAtom } from '../state/global/profile';
import {
  fetchGroupInfo,
  isGroupMember,
  rememberJoinedGroup,
  type GroupInfo,
} from '../utils/groupMetadata';
import { findGroupJoinLinks } from '../utils/qortalGroupLinks';
import { isPlainQortalLink } from '../utils/plainQortalLinks';
import { EmbedDismissButton } from './EmbedDismissButton';
import { useGroupAvatarSrc } from '../hooks/useGroupAvatarSrc';
import { embedFill } from '../styles/theme/theme';
import { showFailure } from '../utils/showFailure';

declare const qortalRequest: (params: {
  action: string;
  groupId: number;
}) => Promise<unknown>;

const OWNED_BUTTON = {
  background: 'linear-gradient(180deg, #FFCC80 0%, #FFB74D 42%, #FF9800 100%)',
  color: '#3E2200',
  border: '1px solid #F57C00',
  boxShadow:
    'inset 0 1px 0 rgba(255, 243, 224, 0.7), 0 6px 16px rgba(0, 0, 0, 0.28), 0 0 14px rgba(255, 152, 0, 0.32)',
};

const JOINED_BUTTON = {
  background: 'linear-gradient(180deg, #8EE5AE 0%, #34B86A 46%, #1E8A48 100%)',
  color: '#F7FFF9',
  border: '1px solid #146B36',
  boxShadow:
    'inset 0 1px 0 rgba(255, 255, 255, 0.45), 0 6px 16px rgba(0, 0, 0, 0.28), 0 0 14px rgba(46, 174, 98, 0.35)',
};

function viewerOwnsGroup(
  group: GroupInfo,
  auth: { name?: string | null; address?: string | null } | null | undefined
): boolean {
  if (!auth) return false;
  if (auth.address && group.owner && auth.address === group.owner) return true;
  return Boolean(auth.name && group.ownerName && auth.name === group.ownerName);
}

function InvalidInvitePreview() {
  return (
    <Box
      data-post-control=""
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
      sx={{
        alignItems: 'center',
        bgcolor: (theme) => `${theme.palette.error.main}0c`,
        border: '1px solid',
        borderColor: 'error.main',
        borderLeft: '3px solid',
        borderLeftColor: 'error.main',
        borderRadius: '9px',
        display: 'flex',
        gap: 1,
        maxWidth: 'min(420px, 100%)',
        mt: 1,
        p: 1.25,
      }}
    >
      <ErrorOutlineRoundedIcon sx={{ color: 'error.main', fontSize: 20 }} />
      <Box>
        <Typography
          sx={{
            color: 'text.secondary',
            fontSize: 10,
            fontWeight: 800,
            letterSpacing: '0.1em',
          }}
        >
          INVALID GROUP INVITATION
        </Typography>
        <Typography sx={{ fontSize: 13, mt: 0.2 }}>
          This group invitation link is not valid.
        </Typography>
      </Box>
    </Box>
  );
}

/** A group's card with its Join button, as an invitation link shows it. */
export function InviteCard({
  groupId,
  onDismiss,
  label = 'GROUP INVITATION',
}: {
  groupId: number;
  onDismiss?: () => void;
  /** The header, for a card shown inside another one. */
  label?: string;
}) {
  const theme = useTheme();
  const { auth } = useGlobal();
  const memberGroups = useAtomValue(memberGroupsAtom);
  const address = (auth as { address?: string } | null)?.address;
  const [state, setState] = useState<'loading' | 'ready' | 'invalid' | 'error'>(
    'loading'
  );
  const [group, setGroup] = useState<GroupInfo | null>(null);
  const [isJoining, setIsJoining] = useState(false);
  const [actionState, setActionState] = useState<'idle' | 'joined' | 'pending'>(
    'idle'
  );
  const descriptionRef = useRef<HTMLParagraphElement | null>(null);
  const [descriptionOverflowing, setDescriptionOverflowing] = useState(false);

  const load = useCallback(
    async (force = false) => {
      setState('loading');
      const next = await fetchGroupInfo(groupId, force);
      if (!next) {
        setGroup(null);
        setState('invalid');
        return;
      }
      setGroup(next);
      setState('ready');
      const member =
        memberGroups?.has(groupId) || (await isGroupMember(address, groupId));
      if (member) {
        setActionState('joined');
      }
    },
    [address, groupId, memberGroups]
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const element = descriptionRef.current;
    if (!element) return;
    const measure = () => {
      const overflowing = element.scrollHeight > element.clientHeight + 1;
      setDescriptionOverflowing((current) =>
        current === overflowing ? current : overflowing
      );
    };
    measure();
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(element);
    return () => observer?.disconnect();
  }, [group?.description]);

  const avatarUrl = useGroupAvatarSrc(group?.ownerName, groupId);

  const join = useCallback(
    async (event: React.MouseEvent) => {
      event.stopPropagation();
      event.preventDefault();
      if (!group || isJoining || actionState !== 'idle') return;
      try {
        setIsJoining(true);
        await qortalRequest({
          action: 'JOIN_GROUP',
          groupId,
        });
        rememberJoinedGroup(address, groupId);
        setActionState(group.isOpen ? 'joined' : 'pending');
        showSuccess(
          group.isOpen ? `Joined ${group.groupName}` : `Applied to ${group.groupName}`
        );
      } catch (error) {
        showFailure(
          error,
          "Couldn't join that group. Try again.",
          'Join group'
        );
      } finally {
        setIsJoining(false);
      }
    },
    [actionState, address, group, groupId, isJoining]
  );

  if (state === 'invalid') return <InvalidInvitePreview />;
  if (state === 'error') {
    return (
      <Box
        data-post-control=""
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
        sx={{ color: 'text.secondary', fontSize: 12, mt: 1 }}
      >
        Unable to load group invitation.{' '}
        <Button onClick={() => void load(true)} size="small">
          Retry
        </Button>
      </Box>
    );
  }
  if (state === 'loading' || !group) {
    return (
      <Box
        data-post-control=""
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
        sx={{
          border: '1px solid',
          borderColor: 'divider',
          borderLeft: '3px solid',
          borderLeftColor: 'primary.main',
          borderRadius: '8px',
          boxSizing: 'border-box',
          display: 'grid',
          gap: 0.75,
          minHeight: 192,
          mt: 1,
          p: 1.15,
          width: 'min(510px, 100%)',
        }}
      >
        <Skeleton height={10} width="32%" />
        <Box sx={{ display: 'flex', gap: 2.1 }}>
          <Skeleton height={77} variant="rounded" width={77} />
          <Box sx={{ flex: 1 }}>
            <Skeleton height={21} width="52%" />
            <Skeleton height={33} width="86%" />
          </Box>
        </Box>
      </Box>
    );
  }

  const ownsGroup = viewerOwnsGroup(group, auth);
  const actionLabel = ownsGroup
    ? 'You own it'
    : actionState === 'joined'
      ? 'Joined'
      : actionState === 'pending'
        ? 'Pending'
        : group.isOpen
          ? 'Join group'
          : 'Apply';
  const actionDisabled = ownsGroup || actionState !== 'idle' || isJoining;
  const membershipFill = ownsGroup
    ? OWNED_BUTTON
    : actionState === 'joined'
      ? JOINED_BUTTON
      : null;

  return (
    <Box
      data-post-control=""
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
      sx={{
        bgcolor: 'background.paper',
        backgroundImage: embedFill(theme),
        border: '1px solid',
        borderColor: 'divider',
        borderLeft: group.isOpen
          ? '3px solid'
          : `1px solid ${theme.palette.divider}`,
        borderLeftColor: group.isOpen ? 'primary.main' : 'divider',
        borderRadius: '8px',
        boxShadow:
          theme.palette.mode === 'dark'
            ? '0 6px 15px rgba(0,0,0,0.18)'
            : '0 4px 12px rgba(0,0,0,0.08)',
        boxSizing: 'border-box',
        minHeight: { xs: 0, sm: 192 },
        mt: 1,
        overflow: 'hidden',
        position: 'relative',
        width: 'min(510px, 100%)',
      }}
    >
      {onDismiss ? <EmbedDismissButton onDismiss={onDismiss} /> : null}
      <Box
        sx={{
          alignItems: 'center',
          borderBottom: '1px solid',
          borderColor: 'divider',
          color: 'text.secondary',
          display: 'flex',
          fontSize: 12,
          fontWeight: 700,
          height: 45,
          letterSpacing: '0.1em',
          px: { xs: 1.5, sm: 2.25 },
        }}
      >
        {label}
      </Box>
      <Box
        sx={{
          alignItems: 'center',
          boxSizing: 'border-box',
          display: 'flex',
          minHeight: { xs: 0, sm: 147 },
          px: { xs: 1.5, sm: 2.25 },
          py: { xs: 1.25, sm: 1.6 },
        }}
      >
        <Box
          sx={{
            alignItems: { xs: 'stretch', sm: 'flex-start' },
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            gap: { xs: 1.5, sm: 2.1 },
            width: '100%',
          }}
        >
          <Box
            sx={{
              alignItems: 'flex-start',
              display: 'flex',
              gap: { xs: 1.5, sm: 2.1 },
              minWidth: 0,
              width: '100%',
            }}
          >
          <Avatar
            alt={group.groupName}
            src={avatarUrl}
            sx={{
              bgcolor: 'action.hover',
              borderRadius: { xs: '14px', sm: '19px' },
              flexShrink: 0,
              fontSize: { xs: 18, sm: 23 },
              fontWeight: 800,
              height: { xs: 56, sm: 77 },
              width: { xs: 56, sm: 77 },
            }}
          >
            {group.groupName.slice(0, 1).toUpperCase()}
          </Avatar>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Box
              sx={{
                alignItems: 'center',
                display: 'flex',
                gap: 0.65,
                minWidth: 0,
              }}
            >
              <Typography
                noWrap
                sx={{
                  fontSize: 18,
                  fontWeight: 650,
                  lineHeight: 1.2,
                  minWidth: 0,
                }}
              >
                {group.groupName}
              </Typography>
              {group.isOpen ? (
                <PublicRoundedIcon
                  aria-label="Open group"
                  sx={{ color: 'text.secondary', flexShrink: 0, fontSize: 16 }}
                />
              ) : (
                <LockRoundedIcon
                  aria-label="Closed group"
                  sx={{ color: 'text.secondary', flexShrink: 0, fontSize: 16 }}
                />
              )}
            </Box>
            {group.description && (
              <Tooltip
                arrow
                disableHoverListener={!descriptionOverflowing}
                title={
                  <Box
                    sx={{
                      maxHeight: 180,
                      maxWidth: 360,
                      overflow: 'auto',
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {group.description}
                  </Box>
                }
              >
                <Typography
                  ref={descriptionRef}
                  tabIndex={descriptionOverflowing ? 0 : -1}
                  sx={{
                    WebkitBoxOrient: 'vertical',
                    WebkitLineClamp: 2,
                    color: 'text.secondary',
                    display: '-webkit-box',
                    fontSize: 12,
                    letterSpacing: '0.01em',
                    lineHeight: 1.45,
                    mt: 0.45,
                    overflow: 'hidden',
                  }}
                >
                  {group.description}
                </Typography>
              </Tooltip>
            )}
            {group.memberCount > 0 && (
              <Box
                sx={{
                  alignItems: 'center',
                  color: 'text.secondary',
                  display: 'flex',
                  gap: 0.5,
                  mt: 0.85,
                }}
              >
                <GroupsRoundedIcon sx={{ fontSize: 14 }} />
                <Typography sx={{ fontSize: 12.5 }}>
                  {group.memberCount}{' '}
                  {group.memberCount === 1 ? 'member' : 'members'}
                </Typography>
              </Box>
            )}
          </Box>
          </Box>
          <Button
            disabled={actionDisabled}
            onClick={(event) => void join(event)}
            variant="contained"
            sx={{
              alignSelf: { xs: 'stretch', sm: 'flex-start' },
              borderRadius: '6px',
              flexShrink: 0,
              fontSize: 12,
              fontWeight: 600,
              minHeight: 38,
              minWidth: { xs: 0, sm: ownsGroup ? 108 : 88 },
              mt: { xs: 0, sm: 2.65 },
              textTransform: 'none',
              whiteSpace: 'nowrap',
              width: { xs: '100%', sm: 'auto' },
              ...(membershipFill
                ? {
                    '&&.MuiButton-contained, &&.MuiButton-containedPrimary, &&.Mui-disabled':
                      membershipFill,
                  }
                : {}),
            }}
          >
            {isJoining ? (
              <CircularProgress size={17} sx={{ color: 'inherit' }} />
            ) : (
              actionLabel
            )}
          </Button>
        </Box>
      </Box>
    </Box>
  );
}

export function GroupInviteEmbeds({
  source,
  plainLinks,
  onDismiss,
}: {
  source: string;
  plainLinks?: string[];
  onDismiss?: (url: string) => void;
}) {
  const invites = useMemo(
    () =>
      findGroupJoinLinks(source).filter(
        (invite) => !isPlainQortalLink(invite.url, plainLinks)
      ),
    [plainLinks, source]
  );
  if (invites.length === 0) return null;
  return (
    <>
      {invites.map((invite) => (
        <InviteCard
          groupId={invite.groupId}
          key={invite.url}
          onDismiss={onDismiss ? () => onDismiss(invite.url) : undefined}
        />
      ))}
    </>
  );
}
