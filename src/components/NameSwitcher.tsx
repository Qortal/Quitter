import { useState, useEffect } from 'react';
import { styled } from '@mui/system';
import {
  Typography,
  Menu,
  MenuItem,
  CircularProgress,
  Box,
  Chip,
  Divider,
  TextField,
} from '@mui/material';
import PersonIcon from '@mui/icons-material/Person';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import CheckIcon from '@mui/icons-material/Check';
import StarIcon from '@mui/icons-material/Star';
import { useGlobal, showError, showSuccess, useAuth } from 'qapp-core';
import { useAtom, useSetAtom, useStore } from 'jotai';
import {
  preferredNamesMapAtom,
  recentNamesByAddressAtom,
} from '../state/global/profile';
import {
  userNamesAtom,
  isLoadingUserNamesAtom,
} from '../state/global/userNames';
import { dropHomeFeedList } from '../utils/homeFeedRefresh';
import { prefetchQortalAvatars } from '../utils/prefetchQortalAvatars';
import { fetchOwnNames } from '../utils/ownNames';
import { HOVER_MEDIA } from '../styles/pressable';
import { QortalAvatar } from './QortalAvatar';
import { orderNamesByRecent, rememberRecentName } from '../utils/recentNames';

const NAME_SEARCH_MIN = 6;
// Avatars fetched ahead of an open: about what the menu shows at first. The
// rest load as they scroll in.
const PREFETCH_ROWS = 12;

type NameSwitcherVariant = 'panel' | 'settings' | 'drawer';

const NameSwitcherContainer = styled('div', {
  shouldForwardProp: (prop) => prop !== '$variant',
})<{ $variant: NameSwitcherVariant }>(({ theme, $variant }) => {
  if ($variant === 'drawer') {
    // The phone side bar's header holds it beside the close button.
    return { flex: 1, minWidth: 0 };
  }
  const settings = $variant === 'settings';
  return {
    padding: settings ? 0 : theme.spacing(2),
    borderTop: settings ? 'none' : `1px solid ${theme.palette.divider}`,
    width: settings ? 'min(520px, 100%)' : 'auto',
    marginLeft: settings ? 'auto' : undefined,
    marginRight: settings ? 'auto' : undefined,
    '@media (min-width: 1001px)': {
      marginTop: settings ? 0 : 'auto',
    },
  };
});

const NameSwitcherButton = styled('button')(({ theme }) => ({
  width: '100%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.spacing(1),
  padding: theme.spacing(1.25, 1.5),
  minWidth: 0,
  borderRadius: '28px',
  border: 'none',
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.08)'
      : 'rgba(0, 0, 0, 0.05)',
  cursor: 'pointer',
  transition:
    'background-color 0.2s ease, transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.3s ease',
  // A mouse only: after a tap, Android would leave it lifted.
  [HOVER_MEDIA]: {
    '&:hover': {
      backgroundColor:
        theme.palette.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.12)'
          : 'rgba(0, 0, 0, 0.08)',
      transform: 'translateY(-2px)',
      boxShadow:
        theme.palette.mode === 'dark'
          ? '0 4px 12px rgba(0, 0, 0, 0.3)'
          : '0 4px 12px rgba(0, 0, 0, 0.1)',
    },
  },
  '&:active': {
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(255, 255, 255, 0.14)'
        : 'rgba(0, 0, 0, 0.1)',
  },
}));

const NameInfo = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: '10px',
  flex: 1,
  minWidth: 0,
});

const NameAvatar = styled('div')(({ theme }) => ({
  width: '40px',
  height: '40px',
  borderRadius: '50%',
  background: 'transparent',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: theme.palette.text.secondary,
  fontSize: '18px',
  fontWeight: 700,
  flexShrink: 0,
  overflow: 'hidden',
}));

const NameDetails = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  minWidth: 0,
  flex: 1,
  overflow: 'hidden',
});

const CurrentName = styled(Typography)(({ theme }) => ({
  fontSize: 15,
  fontWeight: 700,
  lineHeight: 1.25,
  color: theme.palette.text.primary,
  textAlign: 'left',
  maxWidth: '100%',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}));

const ArrowIcon = styled(KeyboardArrowUpIcon)({
  flexShrink: 0,
  transition: 'transform 0.2s ease',
});

const StyledMenuItem = styled(MenuItem)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: theme.spacing(1.25, 2),
  minWidth: '280px',
  '&:hover': {
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(29, 155, 240, 0.15)'
        : 'rgba(29, 155, 240, 0.1)',
  },
}));

const MenuNameAvatar = styled(QortalAvatar, {
  shouldForwardProp: (prop) => prop !== '$solid',
})<{ $solid?: boolean }>(({ theme, $solid }) => ({
  width: 32,
  height: 32,
  flexShrink: 0,
  fontSize: 14,
  fontWeight: 700,
  backgroundColor: $solid ? theme.palette.background.paper : 'transparent',
}));

const PrimaryBadge = styled(Chip)(({ theme }) => ({
  height: '20px',
  fontSize: '11px',
  fontWeight: 600,
  borderRadius: '10px',
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 193, 7, 0.2)'
      : 'rgba(255, 193, 7, 0.15)',
  color: theme.palette.mode === 'dark' ? '#ffc107' : '#f57c00',
  '& .MuiChip-icon': {
    fontSize: '14px',
    marginLeft: '4px',
    color: 'inherit',
  },
}));

export function NameSwitcher({
  variant = 'panel',
  open = true,
}: {
  /** 'drawer' sits in the phone side bar's header, which stays built. */
  variant?: NameSwitcherVariant;
  /** False while the side bar holding it is closed; its menu closes too. */
  open?: boolean;
} = {}) {
  const { auth, lists } = useGlobal();
  const { switchName } = useAuth();
  const [preferredNamesMap, setPreferredNamesMap] = useAtom(
    preferredNamesMapAtom
  );
  const [recentNamesByAddress, setRecentNamesByAddress] = useAtom(
    recentNamesByAddressAtom
  );
  const [names] = useAtom(userNamesAtom);
  const [isLoading] = useAtom(isLoadingUserNamesAtom);
  const setUserNames = useSetAtom(userNamesAtom);
  const setIsLoadingUserNames = useSetAtom(isLoadingUserNamesAtom);
  const store = useStore();
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [isSwitching, setIsSwitching] = useState(false);
  const [nameQuery, setNameQuery] = useState('');
  // The side bar can close under its open menu (Back in GO, a notification
  // tapped), and stays built: the menu would float over the next page.
  if (!open && anchorEl) {
    setAnchorEl(null);
    setNameQuery('');
  }
  const menuOpen = Boolean(anchorEl);
  const settingsLayout = variant === 'settings';
  // See-through avatars suit the glass corner of the desktop panel only.
  const seeThrough = variant === 'panel';
  // The side bar's switcher opens downward from the header, like settings.
  const opensDown = variant !== 'panel';

  // Fetch names when component mounts or address changes
  useEffect(() => {
    const fetchNames = async () => {
      if (!auth?.address) {
        setUserNames([]);
        setIsLoadingUserNames(false);
        return;
      }

      setIsLoadingUserNames(true);
      try {
        // One request for both switchers and the preferred-name check.
        setUserNames(await fetchOwnNames(auth.address));
      } catch (error) {
        console.error('Error fetching names:', error);
        // Names already known stay shown, so only a switcher with none says
        // so. Another switcher (the side bar's is always built) may have
        // loaded them while this request was out, so they are read now. The
        // side bar loads out of sight: no toast for what isn't shown.
        if (store.get(userNamesAtom).length === 0 && variant !== 'drawer') {
          showError("Couldn't load your names. Try again.");
        }
      } finally {
        setIsLoadingUserNames(false);
      }
    };

    fetchNames();
  }, [auth?.address, setUserNames, setIsLoadingUserNames, store, variant]);

  const handleMenuClick = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
    setNameQuery('');
  };

  const handleNameSwitch = async (name: string) => {
    if (!switchName || name === auth?.name) {
      handleMenuClose();
      return;
    }

    setIsSwitching(true);
    try {
      await switchName(name);
      dropHomeFeedList(lists);
      // Save the preferred name for this address, and keep the name it
      // left near the top of the list with the one it chose.
      if (auth?.address) {
        const address = auth.address;
        setPreferredNamesMap({
          ...preferredNamesMap,
          [address]: name,
        });
        setRecentNamesByAddress((saved) => {
          let recent = saved[address];
          if (auth.name) recent = rememberRecentName(recent, auth.name);
          return { ...saved, [address]: rememberRecentName(recent, name) };
        });
      }

      showSuccess(`Switched to ${name}`);
      handleMenuClose();
      // The page stays where it is. A name without a profile still gets
      // CreateProfile from Layout once the profile check runs.
    } catch (error) {
      console.error('Error switching name:', error);
      showError("Couldn't switch names. Try again.");
    } finally {
      setIsSwitching(false);
    }
  };

  const handleAuthenticate = async () => {
    if (!auth) return;

    setIsSwitching(true);
    try {
      await auth.authenticateUser();
      dropHomeFeedList(lists);

      showSuccess('Authentication successful');
    } catch (error) {
      console.error('Authentication failed:', error);
      showError("Couldn't sign in. Try again.");
    } finally {
      setIsSwitching(false);
    }
  };

  // If user is not authenticated, show Authenticate button
  const query = nameQuery.trim().toLowerCase();
  const ordered = orderNamesByRecent(
    names,
    auth?.address ? recentNamesByAddress[auth.address] : undefined,
    auth?.name
  );
  const matches = (name: string) =>
    !query || name.toLowerCase().includes(query);
  const recentNames = ordered.recent.filter(matches);
  const otherNames = ordered.rest.filter(matches);
  const visibleNames = [...recentNames, ...otherNames];
  const showNameSearch = names.length >= NAME_SEARCH_MIN;

  if (!auth?.address) {
    return (
      <NameSwitcherContainer $variant={variant}>
        <NameSwitcherButton
          onClick={handleAuthenticate}
          disabled={isSwitching || auth?.isLoadingUser}
        >
          <NameInfo>
            <NameAvatar>
              <PersonIcon sx={{ fontSize: '20px', color: 'inherit' }} />
            </NameAvatar>
            <NameDetails>
              <Typography
                variant="body1"
                fontWeight={700}
                sx={{
                  fontSize: '15px',
                  color: 'text.primary',
                  textAlign: 'left',
                }}
              >
                Authenticate
              </Typography>
              <Typography
                variant="body2"
                sx={{
                  fontSize: '13px',
                  color: 'text.secondary',
                }}
              >
                {auth?.isLoadingUser ? 'Authenticating...' : 'Required to post'}
              </Typography>
            </NameDetails>
          </NameInfo>
          {isSwitching || auth?.isLoadingUser ? (
            <CircularProgress size={20} />
          ) : null}
        </NameSwitcherButton>
      </NameSwitcherContainer>
    );
  }

  // If user is authenticated but has no name, show message about needing a name
  if (!auth?.name) {
    return (
      <NameSwitcherContainer $variant={variant}>
        <NameSwitcherButton
          onClick={async () => {
            try {
              await qortalRequest({
                action: 'OPEN_NEW_TAB',
                qortalLink: 'qortal://APP/names',
              });
            } catch (error) {
              console.error('Error opening new tab:', error);
            }
          }}
        >
          <NameInfo>
            <NameAvatar
              sx={{
                flexShrink: 0,
              }}
            >
              <PersonIcon sx={{ fontSize: '20px', color: 'inherit' }} />
            </NameAvatar>
            <NameDetails>
              <Typography
                variant="body1"
                fontWeight={700}
                sx={{
                  fontSize: '15px',
                  color: 'text.primary',
                  textAlign: 'left',
                }}
              >
                No Name
              </Typography>
              <Typography
                variant="body2"
                sx={{
                  fontSize: '13px',
                  color: 'text.secondary',
                  textAlign: 'left',
                }}
              >
                Qortal name required to post
              </Typography>
            </NameDetails>
          </NameInfo>
        </NameSwitcherButton>
      </NameSwitcherContainer>
    );
  }

  const currentName = auth.name;
  // Only once the switcher is about to open (hover, focus or press), not on
  // every start: someone with many names paid for every avatar each time.
  // Most of those names have no avatar, so the node is asked which do first.
  const prefetchMenuAvatars = () =>
    prefetchQortalAvatars(visibleNames.slice(0, PREFETCH_ROWS), {
      askFirst: true,
    });

  return (
    <NameSwitcherContainer $variant={variant}>
      <NameSwitcherButton
        onClick={handleMenuClick}
        onPointerEnter={prefetchMenuAvatars}
        onPointerDown={prefetchMenuAvatars}
        onFocus={prefetchMenuAvatars}
        disabled={isSwitching}
      >
        <NameInfo>
          <NameAvatar>
            <QortalAvatar
              name={currentName}
              alt={`${currentName} avatar`}
              transparentBackground={seeThrough}
              sx={{ width: 40, height: 40 }}
            >
              <PersonIcon sx={{ fontSize: '20px' }} />
            </QortalAvatar>
          </NameAvatar>
          <NameDetails>
            <CurrentName title={`@${currentName}`}>@{currentName}</CurrentName>
            <Typography
              variant="body2"
              sx={{
                fontSize: '13px',
                color: 'text.secondary',
              }}
            >
              {isLoading && names.length === 0
                ? 'Loading...'
                : names.length > 1
                  ? `${names.length} names`
                  : 'Switch name'}
            </Typography>
          </NameDetails>
        </NameInfo>
        {isSwitching ? (
          <CircularProgress size={20} />
        ) : (
          <ArrowIcon
            sx={{
              transform: opensDown
                ? menuOpen
                  ? 'rotate(0deg)'
                  : 'rotate(180deg)'
                : menuOpen
                  ? 'rotate(180deg)'
                  : 'rotate(0deg)',
            }}
          />
        )}
      </NameSwitcherButton>

      <Menu
        anchorEl={anchorEl}
        open={menuOpen}
        onClose={handleMenuClose}
        anchorOrigin={{
          vertical: opensDown ? 'bottom' : 'top',
          horizontal: 'center',
        }}
        transformOrigin={{
          vertical: opensDown ? 'top' : 'bottom',
          horizontal: 'center',
        }}
        slotProps={{
          paper: {
            sx: {
              borderRadius: '16px',
              maxHeight: settingsLayout ? 440 : 360,
              width: settingsLayout
                ? 'min(520px, calc(100vw - 32px))'
                : undefined,
              minWidth: settingsLayout ? 320 : undefined,
              overflowY: 'auto',
              boxShadow: (theme) =>
                theme.palette.mode === 'dark'
                  ? '0 8px 24px rgba(0, 0, 0, 0.4)'
                  : '0 8px 24px rgba(0, 0, 0, 0.15)',
              mt: opensDown ? 1 : -1,
            },
          },
        }}
      >
        {showNameSearch ? (
          <Box
            sx={{
              position: 'sticky',
              top: 0,
              zIndex: 1,
              px: 1.5,
              pt: 1.25,
              pb: 1,
              backgroundColor: 'background.paper',
            }}
          >
            <TextField
              autoFocus
              fullWidth
              size="small"
              placeholder="Search names"
              value={nameQuery}
              onChange={(event) => setNameQuery(event.target.value)}
              onKeyDown={(event) => event.stopPropagation()}
              inputProps={{ 'aria-label': 'Search names' }}
            />
          </Box>
        ) : null}
        {isLoading && names.length === 0 ? (
          <StyledMenuItem>
            <CircularProgress size={20} />
          </StyledMenuItem>
        ) : names.length === 0 ? (
          <StyledMenuItem disabled>
            <Typography variant="body2" color="text.secondary">
              No names found
            </Typography>
          </StyledMenuItem>
        ) : visibleNames.length === 0 ? (
          <StyledMenuItem disabled>
            <Typography variant="body2" color="text.secondary">
              No matching names
            </Typography>
          </StyledMenuItem>
        ) : (
          visibleNames.flatMap((name, index) => {
            const isPrimary = name === auth?.primaryName;
            const isCurrent = name === currentName;

            // A line between the names used last and the rest of the list.
            const divider =
              index === recentNames.length &&
              recentNames.length > 0 &&
              otherNames.length > 0 ? (
                <Divider key="recent-divider" sx={{ my: 0.5 }} />
              ) : null;
            const item = (
              <StyledMenuItem
                key={name}
                onClick={() => handleNameSwitch(name)}
                disabled={isSwitching}
              >
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.25,
                    flex: 1,
                    minWidth: 0,
                  }}
                >
                  <MenuNameAvatar
                    name={name}
                    alt={`${name} avatar`}
                    $solid={!seeThrough}
                    transparentBackground={seeThrough}
                    lazy
                  >
                    {name[0]?.toUpperCase() || (
                      <PersonIcon sx={{ fontSize: 18 }} />
                    )}
                  </MenuNameAvatar>
                  <Typography
                    variant="body1"
                    fontWeight={isCurrent ? 700 : 400}
                    title={`@${name}`}
                    sx={{
                      fontSize: '15px',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      minWidth: 0,
                    }}
                  >
                    @{name}
                  </Typography>
                  {isPrimary && (
                    <PrimaryBadge
                      icon={<StarIcon />}
                      label="Primary"
                      size="small"
                    />
                  )}
                </Box>
                {isCurrent && (
                  <CheckIcon sx={{ fontSize: '20px', color: 'primary.main' }} />
                )}
              </StyledMenuItem>
            );
            return divider ? [divider, item] : [item];
          })
        )}
      </Menu>
    </NameSwitcherContainer>
  );
}
