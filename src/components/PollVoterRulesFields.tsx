import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import {
  alpha,
  Box,
  Button,
  ButtonBase,
  CircularProgress,
  InputAdornment,
  Menu,
  MenuItem,
  Popover,
  TextField,
  Typography,
  useMediaQuery,
} from '@mui/material';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import MilitaryTechRoundedIcon from '@mui/icons-material/MilitaryTechRounded';
import PublicRoundedIcon from '@mui/icons-material/PublicRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import { useGlobal } from 'qapp-core';
import { POLL_MAX_LEVEL } from '../constants/polls';
import { useGroupOwnerName } from '../hooks/useGroupOwnerName';
import {
  fetchAccountByAddress,
  fetchJoinedGroups,
  type JoinedGroup,
} from '../utils/pollEligibility';
import type { PollVoterRules } from '../utils/polls';
import { GroupAvatarImage } from './GroupAvatar';

/** From this many groups (more than five) the list gets a search field. */
export const POLL_GROUP_SEARCH_FROM = 6;

function membersLabel(count: number) {
  return `${count.toLocaleString()} member${count === 1 ? '' : 's'}`;
}

function groupSubtitle(group: JoinedGroup) {
  const members = membersLabel(group.memberCount);
  return group.isOpen ? members : `Private group · ${members}`;
}

/** A group's avatar, or its first letter until one loads. */
export function PollGroupAvatar({
  groupId,
  groupName,
  ownerName,
  size = 32,
}: {
  groupId: number;
  groupName: string;
  ownerName?: string;
  size?: number;
}) {
  const letter = (
    <Box
      aria-hidden
      sx={(theme) => ({
        alignItems: 'center',
        bgcolor: alpha(theme.palette.primary.main, 0.16),
        borderRadius: '50%',
        color: 'primary.main',
        display: 'flex',
        flexShrink: 0,
        fontSize: Math.round(size * 0.44),
        fontWeight: 750,
        height: size,
        justifyContent: 'center',
        width: size,
      })}
    >
      {groupName.trim()[0]?.toUpperCase() || '#'}
    </Box>
  );
  return (
    <GroupAvatarImage
      ownerName={ownerName}
      groupId={groupId}
      alt=""
      fallback={letter}
      sx={{
        borderRadius: '50%',
        display: 'block',
        flexShrink: 0,
        height: size,
        objectFit: 'cover',
        width: size,
      }}
    />
  );
}

function RoundIcon({
  children,
  size = 32,
}: {
  children: ReactNode;
  size?: number;
}) {
  return (
    <Box
      aria-hidden
      sx={{
        alignItems: 'center',
        bgcolor: 'action.selected',
        borderRadius: '50%',
        color: 'text.secondary',
        display: 'flex',
        flexShrink: 0,
        height: size,
        justifyContent: 'center',
        width: size,
        '& svg': { fontSize: Math.round(size * 0.6) },
      }}
    >
      {children}
    </Box>
  );
}

/** The closed look of both pickers: an icon, a label, and a chevron. */
function PickerButton({
  label,
  caption,
  icon,
  disabled,
  open,
  onClick,
  buttonRef,
  testId,
  ariaLabel,
}: {
  label: string;
  caption: string;
  icon: ReactNode;
  disabled?: boolean;
  open: boolean;
  onClick: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
  testId: string;
  ariaLabel: string;
}) {
  return (
    <ButtonBase
      ref={buttonRef}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-label={ariaLabel}
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
      sx={(theme) => ({
        alignItems: 'center',
        border: '1px solid',
        borderColor: open ? 'primary.main' : 'divider',
        borderRadius: '12px',
        boxShadow: open
          ? `0 0 0 3px ${alpha(theme.palette.primary.main, 0.16)}`
          : 'none',
        display: 'flex',
        gap: 1,
        justifyContent: 'flex-start',
        minHeight: 48,
        minWidth: 0,
        opacity: disabled ? 0.6 : 1,
        px: 1,
        py: 0.75,
        textAlign: 'left',
        transition: 'border-color 160ms ease, box-shadow 160ms ease',
        width: '100%',
        '&:hover': { borderColor: disabled ? 'divider' : 'primary.main' },
      })}
    >
      {icon}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography
          noWrap
          sx={{ color: 'text.secondary', fontSize: 11, lineHeight: 1.3 }}
        >
          {caption}
        </Typography>
        <Typography
          noWrap
          sx={{ fontSize: 14, fontWeight: 650, lineHeight: 1.3 }}
        >
          {label}
        </Typography>
      </Box>
      <ExpandMoreRoundedIcon
        sx={{
          color: 'text.secondary',
          flexShrink: 0,
          transform: open ? 'rotate(180deg)' : 'none',
          transition: 'transform 180ms ease',
        }}
      />
    </ButtonBase>
  );
}

function GroupOption({
  selected,
  avatar,
  title,
  subtitle,
  locked,
  onSelect,
}: {
  selected: boolean;
  avatar: ReactNode;
  title: string;
  subtitle: string;
  /** A private group: a small lock before its subtitle. */
  locked?: boolean;
  onSelect: () => void;
}) {
  return (
    <ButtonBase
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      sx={(theme) => ({
        alignItems: 'center',
        bgcolor: selected
          ? alpha(theme.palette.primary.main, 0.12)
          : 'transparent',
        borderRadius: '10px',
        display: 'flex',
        gap: 1.25,
        justifyContent: 'flex-start',
        minHeight: 52,
        px: 1,
        py: 0.75,
        textAlign: 'left',
        width: '100%',
        '&:hover, &.Mui-focusVisible': {
          bgcolor: selected
            ? alpha(theme.palette.primary.main, 0.18)
            : 'action.hover',
        },
      })}
    >
      {avatar}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography noWrap sx={{ fontSize: 14, fontWeight: 650 }}>
          {title}
        </Typography>
        <Typography
          noWrap
          sx={{
            alignItems: 'center',
            color: 'text.secondary',
            display: 'flex',
            fontSize: 12,
            gap: 0.375,
          }}
        >
          {locked ? (
            <LockRoundedIcon aria-hidden sx={{ flexShrink: 0, fontSize: 12 }} />
          ) : null}
          <Box
            component="span"
            sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            {subtitle}
          </Box>
        </Typography>
      </Box>
      {selected ? (
        <CheckRoundedIcon sx={{ color: 'primary.main', flexShrink: 0 }} />
      ) : null}
    </ButtonBase>
  );
}

type GroupsState =
  | { status: 'idle' | 'loading' }
  | { status: 'ready'; groups: JoinedGroup[] }
  | { status: 'error' };

/**
 * Pick which group's members may vote: a dropdown of the groups the author
 * belongs to, public and private, with their avatars, and a search field for
 * a long list.
 */
function PollGroupPicker({
  groupId,
  groupName,
  disabled,
  onChange,
}: {
  groupId?: number;
  groupName?: string;
  disabled?: boolean;
  onChange: (group: JoinedGroup | null) => void;
}) {
  const { auth } = useGlobal();
  const address = auth?.address || '';
  const canHover = useMediaQuery('(hover: hover) and (pointer: fine)');
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [state, setState] = useState<GroupsState>({ status: 'idle' });
  const [attempt, setAttempt] = useState(0);
  const listed =
    state.status === 'ready'
      ? state.groups.find((group) => group.groupId === groupId)
      : undefined;
  const lookedUpOwner = useGroupOwnerName(listed ? undefined : groupId);
  const ownerName = listed?.ownerName || lookedUpOwner;

  useEffect(() => {
    if (!open || !address) return;
    let cancelled = false;
    setState((current) =>
      current.status === 'ready' ? current : { status: 'loading' }
    );
    fetchJoinedGroups(address)
      .then((groups) => {
        if (!cancelled) setState({ status: 'ready', groups });
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [address, attempt, open]);

  const groups = useMemo(
    () => (state.status === 'ready' ? state.groups : []),
    [state]
  );
  const searchable = groups.length >= POLL_GROUP_SEARCH_FROM;
  const term = searchable ? query.trim().toLowerCase() : '';
  const matches = useMemo(
    () =>
      term
        ? groups.filter((group) => group.groupName.toLowerCase().includes(term))
        : groups,
    [groups, term]
  );

  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const choose = (group: JoinedGroup | null) => {
    onChange(group);
    close();
  };
  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && matches[0]) {
      event.preventDefault();
      choose(matches[0]);
    }
  };

  return (
    <>
      <PickerButton
        buttonRef={anchorRef}
        testId="poll-group-picker"
        ariaLabel={`Group: ${groupId ? groupName || `#${groupId}` : 'Anyone'}`}
        caption="Group"
        label={groupId ? groupName || `Group #${groupId}` : 'Anyone'}
        icon={
          groupId ? (
            <PollGroupAvatar
              groupId={groupId}
              groupName={groupName || ''}
              ownerName={ownerName}
            />
          ) : (
            <RoundIcon>
              <PublicRoundedIcon />
            </RoundIcon>
          )
        }
        disabled={disabled}
        open={open}
        onClick={() => setOpen(true)}
      />
      <Popover
        open={open}
        anchorEl={anchorRef.current}
        onClose={close}
        anchorOrigin={{ horizontal: 'left', vertical: 'bottom' }}
        transformOrigin={{ horizontal: 'left', vertical: 'top' }}
        marginThreshold={12}
        slotProps={{
          paper: {
            sx: {
              borderRadius: '16px',
              display: 'flex',
              flexDirection: 'column',
              maxHeight: 'min(420px, 70vh)',
              mt: 0.75,
              overflow: 'hidden',
              width: `max(${anchorRef.current?.offsetWidth || 0}px, 300px)`,
              maxWidth: 'calc(100vw - 24px)',
            },
          },
        }}
      >
        {searchable ? (
          <Box
            sx={{
              borderBottom: '1px solid',
              borderColor: 'divider',
              p: 1,
            }}
          >
            <TextField
              autoFocus={canHover}
              fullWidth
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onSearchKey}
              placeholder="Search your groups"
              size="small"
              value={query}
              inputProps={{ 'aria-label': 'Search your groups' }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon fontSize="small" />
                  </InputAdornment>
                ),
              }}
              sx={{
                '& .MuiOutlinedInput-root': { borderRadius: '10px' },
                '& .MuiOutlinedInput-input': { fontSize: { xs: 16, sm: 14 } },
              }}
            />
          </Box>
        ) : null}
        <Box
          role="listbox"
          aria-label="Who can vote"
          sx={{ overflowY: 'auto', p: 0.75 }}
        >
          {term ? null : (
            <GroupOption
              selected={!groupId}
              avatar={
                <RoundIcon>
                  <PublicRoundedIcon />
                </RoundIcon>
              }
              title="Anyone"
              subtitle="No group needed to vote"
              onSelect={() => choose(null)}
            />
          )}
          {!address ? (
            <Typography sx={{ color: 'text.secondary', fontSize: 13, p: 1.5 }}>
              Log in to pick one of your groups.
            </Typography>
          ) : state.status === 'idle' || state.status === 'loading' ? (
            <Box
              sx={{
                alignItems: 'center',
                color: 'text.secondary',
                display: 'flex',
                fontSize: 13,
                gap: 1,
                p: 1.5,
              }}
            >
              <CircularProgress size={16} thickness={5} />
              Loading your groups…
            </Box>
          ) : state.status === 'error' ? (
            <Box sx={{ alignItems: 'center', display: 'flex', gap: 1, p: 1 }}>
              <Typography
                sx={{ color: 'text.secondary', flex: 1, fontSize: 13 }}
              >
                Your groups couldn't be loaded.
              </Typography>
              <Button size="small" onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </Button>
            </Box>
          ) : groups.length === 0 ? (
            <Typography sx={{ color: 'text.secondary', fontSize: 13, p: 1.5 }}>
              You're not in any groups yet. Join one to limit a poll to its
              members.
            </Typography>
          ) : matches.length === 0 ? (
            <Typography sx={{ color: 'text.secondary', fontSize: 13, p: 1.5 }}>
              No groups match “{query.trim()}”.
            </Typography>
          ) : (
            <>
              <Typography
                sx={{
                  color: 'text.secondary',
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: 0.4,
                  pb: 0.5,
                  pt: term ? 0.5 : 1,
                  px: 1,
                  textTransform: 'uppercase',
                }}
              >
                Only members of
              </Typography>
              {matches.map((group) => (
                <GroupOption
                  key={group.groupId}
                  selected={group.groupId === groupId}
                  avatar={
                    <PollGroupAvatar
                      groupId={group.groupId}
                      groupName={group.groupName}
                      ownerName={group.ownerName}
                    />
                  }
                  title={group.groupName}
                  subtitle={groupSubtitle(group)}
                  locked={!group.isOpen}
                  onSelect={() => choose(group)}
                />
              ))}
            </>
          )}
        </Box>
      </Popover>
    </>
  );
}

const LEVELS = Array.from({ length: POLL_MAX_LEVEL }, (_, index) => index + 1);

function levelLabel(level: number) {
  return level >= POLL_MAX_LEVEL ? `Level ${level}` : `Level ${level}+`;
}

function PollLevelPicker({
  minLevel,
  disabled,
  onChange,
}: {
  minLevel?: number;
  disabled?: boolean;
  onChange: (minLevel: number | null) => void;
}) {
  const { auth } = useGlobal();
  const address = auth?.address || '';
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [myLevel, setMyLevel] = useState<number | null>(null);

  useEffect(() => {
    if (!open || !address) return;
    let cancelled = false;
    fetchAccountByAddress(address)
      .then((account) => {
        if (!cancelled) setMyLevel(account.level);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [address, open]);

  const choose = (level: number | null) => {
    onChange(level);
    setOpen(false);
  };

  return (
    <>
      <PickerButton
        buttonRef={anchorRef}
        testId="poll-level-picker"
        ariaLabel={`Minting level: ${minLevel ? levelLabel(minLevel) : 'Any level'}`}
        caption="Minting level"
        label={minLevel ? levelLabel(minLevel) : 'Any level'}
        icon={
          <RoundIcon>
            <MilitaryTechRoundedIcon />
          </RoundIcon>
        }
        disabled={disabled}
        open={open}
        onClick={() => setOpen(true)}
      />
      <Menu
        anchorEl={anchorRef.current}
        open={open}
        onClose={() => setOpen(false)}
        MenuListProps={{ 'aria-label': 'Minting level', dense: true }}
        slotProps={{
          paper: {
            sx: {
              borderRadius: '14px',
              maxHeight: 360,
              minWidth: 200,
              mt: 0.75,
            },
          },
        }}
      >
        {myLevel !== null ? (
          <Typography
            sx={{ color: 'text.secondary', fontSize: 12, px: 2, py: 0.75 }}
          >
            You're Level {myLevel}
          </Typography>
        ) : null}
        <MenuItem selected={!minLevel} onClick={() => choose(null)}>
          Any level
        </MenuItem>
        {LEVELS.map((level) => (
          <MenuItem
            key={level}
            selected={minLevel === level}
            onClick={() => choose(level)}
          >
            {levelLabel(level)}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

/**
 * Who may vote on a poll: members of one of the author's groups (public or
 * private), accounts from a minting level up, or both.
 */
export function PollVoterRulesFields({
  rules,
  onChange,
  disabled,
}: {
  rules: PollVoterRules | null;
  onChange: (rules: PollVoterRules | null) => void;
  disabled?: boolean;
}) {
  const update = (next: PollVoterRules) => {
    const kept: PollVoterRules = {};
    if (next.groupId) {
      kept.groupId = next.groupId;
      if (next.groupName) kept.groupName = next.groupName;
    }
    if (next.minLevel) kept.minLevel = next.minLevel;
    onChange(kept.groupId || kept.minLevel ? kept : null);
  };

  return (
    <Box
      sx={{
        display: 'grid',
        gap: 1,
        gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)',
        '@media (max-width: 420px)': {
          gridTemplateColumns: 'minmax(0, 1fr)',
        },
      }}
    >
      <PollGroupPicker
        groupId={rules?.groupId}
        groupName={rules?.groupName}
        disabled={disabled}
        onChange={(group) =>
          update({
            minLevel: rules?.minLevel,
            ...(group
              ? { groupId: group.groupId, groupName: group.groupName }
              : {}),
          })
        }
      />
      <PollLevelPicker
        minLevel={rules?.minLevel}
        disabled={disabled}
        onChange={(minLevel) =>
          update({
            groupId: rules?.groupId,
            groupName: rules?.groupName,
            minLevel: minLevel ?? undefined,
          })
        }
      />
    </Box>
  );
}
