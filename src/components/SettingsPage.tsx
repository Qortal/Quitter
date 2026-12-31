import {
  Suspense,
  lazy,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { usePhoneLayout } from '../hooks/usePhoneLayout';
import { styled, type Theme } from '@mui/system';
import { alpha } from '@mui/material/styles';
import {
  Typography,
  IconButton,
  Switch,
  TextField,
  Button,
  Chip,
  Box,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ArrowForwardIosIcon from '@mui/icons-material/ArrowForwardIos';
import BlockIcon from '@mui/icons-material/Block';
import WhatshotIcon from '@mui/icons-material/Whatshot';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import GroupsIcon from '@mui/icons-material/Groups';
import WebAssetIcon from '@mui/icons-material/WebAsset';
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined';
import AnimationIcon from '@mui/icons-material/Animation';
import FilterAltIcon from '@mui/icons-material/FilterAlt';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import NotificationsIcon from '@mui/icons-material/Notifications';
import PeopleOutlineIcon from '@mui/icons-material/PeopleOutline';
import VolumeUpIcon from '@mui/icons-material/VolumeUp';
import PaletteOutlinedIcon from '@mui/icons-material/PaletteOutlined';
import ContrastOutlinedIcon from '@mui/icons-material/ContrastOutlined';
import ViewSidebarOutlinedIcon from '@mui/icons-material/ViewSidebarOutlined';
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import CloudDownloadIcon from '@mui/icons-material/CloudDownload';
import CloudSyncIcon from '@mui/icons-material/CloudSync';
import DynamicFeedIcon from '@mui/icons-material/DynamicFeed';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import TuneOutlinedIcon from '@mui/icons-material/TuneOutlined';
import IntegrationInstructionsOutlinedIcon from '@mui/icons-material/IntegrationInstructionsOutlined';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { showError, showSuccess, useGlobal } from 'qapp-core';
import { recordError } from '../utils/errorLog';
import { useBackUpNow, useQdnBackup } from '../hooks/useQdnBackup';
import { backupStatusText, formatBackupTime } from '../utils/backupStatusText';
import {
  colorModeAtom,
  hiddenUsersAtom,
  hiddenWordsAtom,
  expandNestedRepliesAtom,
  followedPostNotificationsHiddenAtom,
  normalizeColorMode,
  subscriptionsEnabledAtom,
  editHistoryEnabledAtom,
  revsHiddenAtom,
  revPostOfferAtom,
  revTopBarAtom,
  homeTopBarAtom,
  nameSwitcherOnHomeAtom,
  rightPanelNotificationsEnabledAtom,
  sidePanelsHideOnScrollAtom,
  trendingEnabledAtom,
  uiThemeAtom,
  UI_THEME_HUB,
  UI_THEME_QUITTER,
  UI_THEME_WHITE,
  UI_THEME_X,
  type ColorModeChoice,
  type TorqUiThemeId,
} from '../state/global/settings';
import { HUB_BLUE, pinnedHeaderFill } from '../styles/theme/theme';
import { HOVER_MEDIA, pressOnKey } from '../styles/pressable';
import {
  notificationSnackbarEnabledAtom,
  notificationSoundEnabledAtom,
} from '../state/global/notifications';
import { testNotificationSound } from '../utils/notificationSound';
import { isPublicNodeAtom } from '../state/global/system';
import {
  addHiddenUsers,
  addHiddenWords,
  currentHiddenUserQuery,
  MAX_HIDDEN_USERS,
  MAX_HIDDEN_WORDS,
  normalizeHiddenUser,
  removeHiddenUser,
  removeHiddenWord,
  stripLastHiddenUserToken,
} from '../utils/contentFilters';
import { followedUsersAtom } from '../state/global/follows';
import { torqStandardOpenAtom } from '../state/global/torqStandard';
import { loadTorqStandardDialog } from './torqStandard/loadTorqStandardDialog';
import { useMentionSearch } from '../hooks/useMentionSearch';
import { MentionAutocomplete } from './MentionAutocomplete';
import { NameSwitcher } from './NameSwitcher';
import { ConfirmDialog } from './ConfirmDialog';
import { TORQ_VERSION } from '../constants/version';
import { useOwnsName } from '../hooks/useOwnsName';
import { TORQ_APP_NAME } from '../utils/quitterCompat';

// The changelog (about 40 KB of notes) loads only when it's opened.
const loadChangelogDialog = () => import('./ChangelogDialog');
const ChangelogDialog = lazy(() =>
  loadChangelogDialog().then((module) => ({
    default: module.ChangelogDialog,
  }))
);
// Only the account that owns the Torq name sees it, so only it loads it.
const QSearchSettings = lazy(() => import('./qsearch/QSearchSettings'));

const PageContainer = styled('div')(() => ({
  width: '100%',
  maxWidth: '600px',
  margin: '0 auto',
  minHeight: 'var(--torq-page-min-height)',
  position: 'relative',
  '@media (max-width: 1300px)': {
    maxWidth: '100%',
  },
}));

const PageHeader = styled('div')(({ theme }) => ({
  position: 'sticky',
  top: 0,
  // Blur is off on touch screens, so the pinned bar needs a solid base.
  ...pinnedHeaderFill(theme),
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  borderBottom: `1px solid ${theme.palette.divider}`,
  padding: theme.spacing(2),
  zIndex: 10,
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(2),
  '@media (max-width: 1000px)': {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    height: 'calc(64px + env(safe-area-inset-top, 0px))',
    padding: 'env(safe-area-inset-top, 0px) 12px 0',
    zIndex: 30,
  },
}));

const ThemeGrid = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  gap: theme.spacing(1.25),
  width: '100%',
  marginTop: theme.spacing(1.5),
  '@media (max-width: 420px)': {
    gridTemplateColumns: '1fr',
  },
}));

const ThemeCard = styled('button')<{ $active?: boolean }>(({ theme, $active }) => ({
  appearance: 'none',
  textAlign: 'left',
  cursor: 'pointer',
  borderRadius: 12,
  border: `1px solid ${
    $active ? theme.palette.primary.main : theme.palette.divider
  }`,
  background: theme.palette.background.paper,
  color: 'inherit',
  padding: theme.spacing(1.25),
  display: 'grid',
  gap: theme.spacing(1),
  boxShadow: $active ? `0 0 0 1px ${theme.palette.primary.main}` : 'none',
  transition: 'border-color 160ms ease, box-shadow 160ms ease',
}));

const ThemeSwatches = styled('div')({
  display: 'flex',
  height: 44,
  overflow: 'hidden',
  borderRadius: 8,
});

const ThemeSwatch = styled('span')({
  flex: 1,
});

const ModeBlock = styled('div')(({ theme }) => ({
  marginTop: theme.spacing(2.5),
}));

const ModeChoices = styled('div')(({ theme }) => ({
  display: 'flex',
  gap: 2,
  width: '100%',
  maxWidth: 360,
  marginTop: theme.spacing(1.5),
  padding: 3,
  borderRadius: 12,
  border: `1px solid ${theme.palette.divider}`,
  background: theme.palette.background.paper,
}));

const ModeChoice = styled('label')<{ $active?: boolean; $disabled?: boolean }>(
  ({ theme, $active, $disabled }) => ({
    position: 'relative',
    flex: '1 1 0',
    minWidth: 0,
    minHeight: 34,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.spacing(0.5, 1),
    borderRadius: 9,
    fontSize: 14,
    fontWeight: $active ? 700 : 500,
    whiteSpace: 'nowrap',
    color: $active ? theme.palette.primary.main : theme.palette.text.secondary,
    backgroundColor: $active
      ? alpha(theme.palette.primary.main, 0.14)
      : 'transparent',
    opacity: $disabled ? 0.5 : 1,
    cursor: $disabled ? 'default' : 'pointer',
    transition: 'background-color 160ms ease, color 160ms ease',
    // The radio covers the whole choice, so a tap anywhere on it picks it.
    '& input': {
      position: 'absolute',
      inset: 0,
      width: '100%',
      height: '100%',
      margin: 0,
      opacity: 0,
      cursor: 'inherit',
    },
    '&:has(input:focus-visible)': {
      outline: `2px solid ${theme.palette.primary.main}`,
      outlineOffset: 1,
    },
    ...($active || $disabled
      ? {}
      : {
          [HOVER_MEDIA]: { '&:hover': { color: theme.palette.text.primary } },
        }),
    '@media (pointer: coarse)': {
      minHeight: 40,
    },
  })
);

const COLOR_MODE_CHOICES: Array<{ id: ColorModeChoice; label: string }> = [
  { id: 'hub', label: 'Match Hub' },
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
];

const NameSwitchSection = styled('section')(({ theme }) => ({
  display: 'flex',
  justifyContent: 'center',
  padding: theme.spacing(2.5, 2, 1.5),
  borderBottom: `1px solid ${theme.palette.divider}`,
}));

const Section = styled('section')(({ theme }) => ({
  padding: theme.spacing(2),
  borderBottom: `1px solid ${theme.palette.divider}`,
}));

const SectionTitle = styled(Typography)(({ theme }) => ({
  fontSize: 13,
  fontWeight: 700,
  letterSpacing: 0.4,
  textTransform: 'uppercase',
  color: theme.palette.text.secondary,
  marginBottom: theme.spacing(1.5),
}));

const settingRowStyles = ({ theme }: { theme: Theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.spacing(2),
  padding: theme.spacing(1.25, 0),
});

const SettingRow = styled('div')(settingRowStyles);

/** A row with just a switch: a tap anywhere on it flips the switch. */
const SwitchRow = styled('label')((props) => ({
  ...settingRowStyles(props),
  cursor: 'pointer',
}));

const DesktopOnlyRow = styled(SwitchRow)({
  '@media (max-width: 1000px)': {
    display: 'none',
  },
});

/** A switch row heading a block, with more of the block below it. */
const BlockSwitchRow = styled(SwitchRow)({
  alignSelf: 'stretch',
  padding: 0,
});

const FilterBlock = styled(SettingRow)({
  alignItems: 'flex-start',
  flexDirection: 'column',
});

const SettingCopy = styled('div')({
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
});

const LinkRow = styled('button')(({ theme }) => ({
  appearance: 'none',
  width: '100%',
  border: 0,
  background: 'transparent',
  color: 'inherit',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: theme.spacing(2),
  padding: theme.spacing(1.5, 0),
  cursor: 'pointer',
  textAlign: 'left',
  '&:disabled': {
    opacity: 0.5,
    cursor: 'not-allowed',
  },
}));

const WordRow = styled('div')(({ theme }) => ({
  display: 'flex',
  gap: theme.spacing(1),
  alignItems: 'flex-start',
  marginTop: theme.spacing(1.5),
  minWidth: 0,
  width: '100%',
  '@media (max-width: 600px)': {
    flexDirection: 'column',
    '& > button': {
      alignSelf: 'stretch',
    },
    '& .MuiInputBase-input': {
      fontSize: 16,
    },
  },
}));

const SyncRow = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.spacing(1),
  marginTop: theme.spacing(1.5),
  width: '100%',
  '& > button': {
    flex: '1 1 220px',
  },
}));

const WordList = styled(Box)(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.spacing(1),
  marginTop: theme.spacing(1.5),
}));

/** Choices that only matter while the switch above them is on. */
const SubSettings = styled('div')(({ theme }) => ({
  marginLeft: theme.spacing(1.25),
  paddingLeft: theme.spacing(2),
  borderLeft: `2px solid ${theme.palette.divider}`,
}));

function RowTitle({
  icon,
  children,
}: {
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <Typography
      fontWeight={700}
      sx={{ display: 'flex', alignItems: 'center', gap: 1 }}
    >
      {icon}
      {children}
    </Typography>
  );
}

/** A setting with a switch: a tap anywhere on the row flips it. */
function ToggleRow({
  icon,
  title,
  description,
  checked,
  onChange,
  desktopOnly = false,
}: {
  icon: ReactNode;
  title: string;
  description: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  desktopOnly?: boolean;
}) {
  const Row = desktopOnly ? DesktopOnlyRow : SwitchRow;
  return (
    <Row data-desktop-only={desktopOnly ? 'true' : undefined}>
      <SettingCopy>
        <RowTitle icon={icon}>{title}</RowTitle>
        <Typography variant="body2" color="text.secondary">
          {description}
        </Typography>
      </SettingCopy>
      <Switch
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        inputProps={{ 'aria-label': title }}
        color="primary"
      />
    </Row>
  );
}

interface SettingsPageProps {
  onBack?: () => void;
  onBlockedUsers?: () => void;
}

export function SettingsPage({
  onBack = () => {},
  onBlockedUsers = () => {},
}: SettingsPageProps) {
  const phone = usePhoneLayout();
  const { auth } = useGlobal();
  const isPublicNode = useAtomValue(isPublicNodeAtom);
  const ownsTorqName = useOwnsName(auth?.address, TORQ_APP_NAME);
  const [uiTheme, setUiTheme] = useAtom(uiThemeAtom);
  const [storedColorMode, setColorMode] = useAtom(colorModeAtom);
  const colorMode = normalizeColorMode(storedColorMode);
  // White has no dark version.
  const colorModeLocked = uiTheme === UI_THEME_WHITE;
  const [trendingEnabled, setTrendingEnabled] = useAtom(trendingEnabledAtom);
  const [expandNestedReplies, setExpandNestedReplies] = useAtom(
    expandNestedRepliesAtom
  );
  const [subscriptionsEnabled, setSubscriptionsEnabled] = useAtom(
    subscriptionsEnabledAtom
  );
  const [editHistoryEnabled, setEditHistoryEnabled] = useAtom(
    editHistoryEnabledAtom
  );
  const [revsHidden, setRevsHidden] = useAtom(revsHiddenAtom);
  const [revPostOffer, setRevPostOffer] = useAtom(revPostOfferAtom);
  const [revTopBar, setRevTopBar] = useAtom(revTopBarAtom);
  const [homeTopBar, setHomeTopBar] = useAtom(homeTopBarAtom);
  const [sidePanelsHideOnScroll, setSidePanelsHideOnScroll] = useAtom(
    sidePanelsHideOnScrollAtom
  );
  const [nameSwitcherOnHome, setNameSwitcherOnHome] = useAtom(
    nameSwitcherOnHomeAtom
  );
  const [rightPanelNotificationsEnabled, setRightPanelNotificationsEnabled] =
    useAtom(rightPanelNotificationsEnabledAtom);
  const [snackbarEnabled, setSnackbarEnabled] = useAtom(
    notificationSnackbarEnabledAtom
  );
  const [soundEnabled, setSoundEnabled] = useAtom(notificationSoundEnabledAtom);
  const [followedPostsHidden, setFollowedPostsHidden] = useAtom(
    followedPostNotificationsHiddenAtom
  );
  const [hiddenWords, setHiddenWords] = useAtom(hiddenWordsAtom);
  const [hiddenUsers, setHiddenUsers] = useAtom(hiddenUsersAtom);
  const followedUsers = useAtomValue(followedUsersAtom);
  const [wordInput, setWordInput] = useState('');
  const [changelogOpen, setChangelogOpen] = useState(false);
  // Built on first open and kept, so closing it still animates.
  const [changelogMounted, setChangelogMounted] = useState(false);
  // TorqStandardHost shows the guide, as it does for its link and cards.
  const openStandard = useSetAtom(torqStandardOpenAtom);
  const [userInput, setUserInput] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const backup = useQdnBackup();
  const backUpNow = useBackUpNow();
  const [restoreAsked, setRestoreAsked] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [nameMenuOpen, setNameMenuOpen] = useState(false);
  const [selectedNameIndex, setSelectedNameIndex] = useState(0);
  const [nameMenuPosition, setNameMenuPosition] = useState({ top: 0, left: 0 });
  const userFieldRef = useRef<HTMLDivElement>(null);
  const followedNames = useMemo(
    () => followedUsers.map((user) => user.userName).filter(Boolean),
    [followedUsers]
  );
  const {
    suggestions,
    isSearching,
    search: searchUsers,
    reset: resetUserSearch,
  } = useMentionSearch(followedNames);
  const nameQuery = currentHiddenUserQuery(userInput);
  const visibleSuggestions = useMemo(() => {
    const hidden = new Set(
      hiddenUsers.map((name) => normalizeHiddenUser(name).toLowerCase())
    );
    return suggestions.filter(
      (name) => !hidden.has(normalizeHiddenUser(name).toLowerCase())
    );
  }, [suggestions, hiddenUsers]);

  const updateNameMenuPosition = () => {
    const field = userFieldRef.current;
    if (!field) return;
    const rect = field.getBoundingClientRect();
    setNameMenuPosition({ top: rect.bottom + 4, left: rect.left });
  };

  const closeNameMenu = () => {
    setNameMenuOpen(false);
    setSelectedNameIndex(0);
    resetUserSearch();
  };

  useEffect(() => {
    setSelectedNameIndex(0);
  }, [visibleSuggestions]);

  useEffect(() => {
    if (!nameMenuOpen) return;
    const update = () => updateNameMenuPosition();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [nameMenuOpen]);

  const handleAddWords = () => {
    const next = addHiddenWords(hiddenWords, wordInput);
    if (next !== hiddenWords) {
      setHiddenWords(next);
    }
    setWordInput('');
  };

  const handleAddUsers = () => {
    const next = addHiddenUsers(hiddenUsers, userInput);
    if (next !== hiddenUsers) {
      setHiddenUsers(next);
    }
    setUserInput('');
    closeNameMenu();
  };

  const handleSelectHiddenUser = (name: string) => {
    if (hiddenUsers.length >= MAX_HIDDEN_USERS) return;
    const leftover = stripLastHiddenUserToken(userInput);
    const next = addHiddenUsers(hiddenUsers, name);
    if (next !== hiddenUsers) {
      setHiddenUsers(next);
    }
    setUserInput(leftover);
    closeNameMenu();
  };

  const backupTime =
    'at' in backup.status && backup.status.at ? backup.status.at : null;
  const backupBusy = backup.status.state === 'saving' || isRestoring;
  const backupText = backupStatusText(backup.status);

  const restoreBackup = async () => {
    if (!backup.canBackUp || backupBusy) return;
    setIsRestoring(true);
    try {
      const restored = await backup.restore();
      if (restored === 'none') {
        showError(`Nothing is backed up to ${auth?.name ?? 'this name'} yet`);
      } else {
        showSuccess('Settings and bookmarks restored');
      }
    } catch (error) {
      recordError(error, 'Restore backup');
      showError("Couldn't restore your backup. Try again.");
    } finally {
      setIsRestoring(false);
    }
  };

  const handleUserInputChange = (value: string) => {
    setUserInput(value);
    const query = currentHiddenUserQuery(value);
    if (!query) {
      closeNameMenu();
      return;
    }
    updateNameMenuPosition();
    setNameMenuOpen(true);
    searchUsers(query);
  };

  return (
    <PageContainer>
      {phone ? (
        <div
          aria-hidden
          style={{ height: 'calc(64px + env(safe-area-inset-top, 0px))' }}
        />
      ) : null}
      {phone ? (
        createPortal(
          <PageHeader data-torq-pinned-header>
            <IconButton onClick={onBack} size="small" aria-label="Back">
              <ArrowBackIcon />
            </IconButton>
            <Typography variant="h6" fontWeight={700}>
              Settings
            </Typography>
          </PageHeader>,
          document.body
        )
      ) : (
        <PageHeader>
          <IconButton onClick={onBack} size="small" aria-label="Back">
            <ArrowBackIcon />
          </IconButton>
          <Typography variant="h6" fontWeight={700}>
            Settings
          </Typography>
        </PageHeader>
      )}

      {/* Phones have no left panel, so they always keep the switcher here. */}
      {phone || !nameSwitcherOnHome ? (
        <NameSwitchSection>
          <NameSwitcher variant="settings" />
        </NameSwitchSection>
      ) : null}

      <Section>
        <SectionTitle>Look</SectionTitle>
        <SettingCopy>
          <RowTitle
            icon={<PaletteOutlinedIcon fontSize="small" color="primary" />}
          >
            Theme
          </RowTitle>
          <Typography variant="body2" color="text.secondary">
            How Torq looks, from the feed to menus and embeds.
          </Typography>
        </SettingCopy>
        <ThemeGrid>
          {(
            [
              {
                id: UI_THEME_HUB,
                name: 'Hub 3.0 theme',
                description: 'Hub chat surfaces and soft blue',
                swatches: ['#0E0F14', '#1D1F27', HUB_BLUE.primary, '#F6F2EA'],
              },
              {
                id: UI_THEME_QUITTER,
                name: 'Quitter theme',
                description: 'Twitter-style blues and charcoal',
                swatches: ['#15202b', '#192734', '#1d9bf0', '#f7f9fc'],
              },
              {
                id: UI_THEME_X,
                name: 'X theme',
                description: 'Lights-out black, X blue, and gray borders',
                swatches: ['#000000', '#16181c', '#2f3336', '#1d9bf0'],
              },
              {
                id: UI_THEME_WHITE,
                name: 'White theme',
                description: 'Clean white surfaces and black text',
                swatches: ['#ffffff', '#f6f6f6', '#111111', '#e6e6e6'],
              },
            ] as Array<{
              id: TorqUiThemeId;
              name: string;
              description: string;
              swatches: string[];
            }>
          ).map((option) => {
            const active = uiTheme === option.id;
            return (
              <ThemeCard
                key={option.id}
                type="button"
                $active={active}
                aria-pressed={active}
                aria-label={option.name}
                onClick={() => setUiTheme(option.id)}
              >
                <ThemeSwatches>
                  {option.swatches.map((color) => (
                    <ThemeSwatch key={color} style={{ backgroundColor: color }} />
                  ))}
                </ThemeSwatches>
                <div>
                  <Typography fontWeight={750} sx={{ fontSize: 14 }}>
                    {option.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {option.description}
                  </Typography>
                </div>
              </ThemeCard>
            );
          })}
        </ThemeGrid>
        <ModeBlock>
          <SettingCopy>
            <RowTitle
              icon={<ContrastOutlinedIcon fontSize="small" color="primary" />}
            >
              Light or dark
            </RowTitle>
            <Typography variant="body2" color="text.secondary">
              Match Hub follows Qortal Hub. Kept on this device only.
            </Typography>
          </SettingCopy>
          <ModeChoices role="radiogroup" aria-label="Light or dark">
            {COLOR_MODE_CHOICES.map((option) => (
              <ModeChoice
                key={option.id}
                $active={colorMode === option.id}
                $disabled={colorModeLocked}
              >
                <input
                  type="radio"
                  name="torq-color-mode"
                  value={option.id}
                  checked={colorMode === option.id}
                  disabled={colorModeLocked}
                  onChange={() => setColorMode(option.id)}
                />
                {option.label}
              </ModeChoice>
            ))}
          </ModeChoices>
          {colorModeLocked ? (
            <Typography
              variant="caption"
              color="text.secondary"
              component="p"
              sx={{ mt: 1 }}
            >
              The White theme is always light.
            </Typography>
          ) : null}
        </ModeBlock>
      </Section>

      <Section>
        <SectionTitle>Home</SectionTitle>
        <ToggleRow
          icon={<AnimationIcon fontSize="small" color="primary" />}
          title="Revs"
          description="Rev heads, rings on avatars and Revs on profiles. Revs shared to the feed always show."
          checked={!revsHidden}
          onChange={(on) => setRevsHidden(!on)}
        />
        {!revsHidden ? (
          <SubSettings>
            <ToggleRow
              icon={<GroupsIcon fontSize="small" color="primary" />}
              title="Rev heads in the top bar"
              description="Off brings back the Torq logo, and + for a new Rev moves to your avatar by the composer."
              checked={revTopBar}
              onChange={setRevTopBar}
            />
            <ToggleRow
              icon={<DynamicFeedIcon fontSize="small" color="primary" />}
              title="Offer to share new Revs"
              description="Once your Revs are posted, offer to share them to the feed."
              checked={revPostOffer}
              onChange={setRevPostOffer}
            />
          </SubSettings>
        ) : null}
        {/* The logo's bar, once there are no Rev heads to fill it. */}
        {revsHidden || !revTopBar ? (
          <ToggleRow
            icon={<WebAssetIcon fontSize="small" color="primary" />}
            title="Top bar on Home"
            description="The bar with the Torq logo. Off, Home starts with the composer; new posts still pop up."
            checked={homeTopBar}
            onChange={setHomeTopBar}
          />
        ) : null}
        <ToggleRow
          icon={<WhatshotIcon fontSize="small" color="primary" />}
          title="Trending"
          description="Trending hashtags on Home and in the right panel."
          checked={trendingEnabled}
          onChange={setTrendingEnabled}
        />
        <ToggleRow
          icon={<AccountTreeIcon fontSize="small" color="primary" />}
          title="Expand reply threads"
          description="Show every reply when you open a post. Off, deeper replies wait for Show replies."
          checked={expandNestedReplies}
          onChange={setExpandNestedReplies}
        />
      </Section>

      <Section>
        <SectionTitle>Notifications</SectionTitle>
        <ToggleRow
          icon={<NotificationsActiveIcon fontSize="small" color="primary" />}
          title="Alerts"
          description="Pop up new notifications while Torq is open."
          checked={snackbarEnabled}
          onChange={setSnackbarEnabled}
        />
        {/* The sound plays with an alert, so it goes with them. */}
        {snackbarEnabled ? (
          <SubSettings>
            <ToggleRow
              icon={<VolumeUpIcon fontSize="small" color="primary" />}
              title="Sound"
              description={
                <>
                  Play a sound with each alert.{' '}
                  <Box
                    component="span"
                    role="button"
                    tabIndex={0}
                    sx={{
                      textDecoration: 'underline',
                      cursor: 'pointer',
                    }}
                    onClick={(event) => {
                      // The row is the switch's label: play it, don't flip it.
                      event.preventDefault();
                      event.stopPropagation();
                      testNotificationSound();
                    }}
                    onKeyDown={pressOnKey(testNotificationSound)}
                  >
                    Test sound
                  </Box>
                </>
              }
              checked={soundEnabled}
              onChange={setSoundEnabled}
            />
          </SubSettings>
        ) : null}
        <ToggleRow
          icon={<PeopleOutlineIcon fontSize="small" color="primary" />}
          title="Posts from people you follow"
          description="Notify you each time someone you follow posts. Replies and mentions always do."
          checked={!followedPostsHidden}
          onChange={(on) => setFollowedPostsHidden(!on)}
        />
        <ToggleRow
          desktopOnly
          icon={<NotificationsIcon fontSize="small" color="primary" />}
          title="Right panel"
          description="Notifications in the right panel. Off, they're under the Profile button; with Trending off too, the panel goes."
          checked={rightPanelNotificationsEnabled}
          onChange={setRightPanelNotificationsEnabled}
        />
      </Section>

      {ownsTorqName ? (
        <Section>
          <SectionTitle>Q-Search</SectionTitle>
          <Suspense fallback={null}>
            <QSearchSettings />
          </Suspense>
        </Section>
      ) : null}

      <Section>
        <SectionTitle>Privacy &amp; safety</SectionTitle>
        <FilterBlock>
          <SettingCopy>
            <RowTitle icon={<FilterAltIcon fontSize="small" color="primary" />}>
              Hidden words
            </RowTitle>
            <Typography variant="body2" color="text.secondary">
              Hide posts with these words or phrases.
            </Typography>
          </SettingCopy>
          <WordRow>
            <TextField
              size="small"
              fullWidth
              label="Add a word or phrase"
              value={wordInput}
              onChange={(event) => setWordInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  handleAddWords();
                }
              }}
              helperText="Separate multiple words with commas"
            />
            <Button
              variant="contained"
              onClick={handleAddWords}
              disabled={!wordInput.trim() || hiddenWords.length >= MAX_HIDDEN_WORDS}
            >
              Add
            </Button>
          </WordRow>
          {hiddenWords.length > 0 ? (
            <WordList>
              {hiddenWords.map((word) => (
                <Chip
                  key={word.toLowerCase()}
                  label={word}
                  onDelete={() =>
                    setHiddenWords(removeHiddenWord(hiddenWords, word))
                  }
                />
              ))}
            </WordList>
          ) : (
            <Typography variant="caption" color="text.secondary" sx={{ mt: 1 }}>
              No hidden words yet
            </Typography>
          )}
        </FilterBlock>

        <FilterBlock>
          <SettingCopy>
            <RowTitle
              icon={<VisibilityOffIcon fontSize="small" color="primary" />}
            >
              Hidden users
            </RowTitle>
            <Typography variant="body2" color="text.secondary">
              Hide their posts in Torq only: you still see their likes and
              replies to you. It doesn&apos;t block them on Qortal.
            </Typography>
          </SettingCopy>
          <WordRow>
            <Box ref={userFieldRef} sx={{ flex: 1, minWidth: 0 }}>
              <TextField
                size="small"
                fullWidth
                label="Add a username"
                value={userInput}
                onChange={(event) => handleUserInputChange(event.target.value)}
                onFocus={() => {
                  if (nameQuery) {
                    updateNameMenuPosition();
                    setNameMenuOpen(true);
                    searchUsers(nameQuery);
                  }
                }}
                onBlur={() => {
                  window.setTimeout(() => setNameMenuOpen(false), 0);
                }}
                onKeyDown={(event) => {
                  if (nameMenuOpen && visibleSuggestions.length > 0) {
                    if (event.key === 'ArrowDown') {
                      event.preventDefault();
                      setSelectedNameIndex((index) =>
                        index < visibleSuggestions.length - 1 ? index + 1 : index
                      );
                      return;
                    }
                    if (event.key === 'ArrowUp') {
                      event.preventDefault();
                      setSelectedNameIndex((index) =>
                        index > 0 ? index - 1 : 0
                      );
                      return;
                    }
                    if (event.key === 'Enter' || event.key === 'Tab') {
                      event.preventDefault();
                      handleSelectHiddenUser(
                        visibleSuggestions[selectedNameIndex]
                      );
                      return;
                    }
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      closeNameMenu();
                      return;
                    }
                  }
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    handleAddUsers();
                  }
                }}
                helperText="Search names as you type, or add several with commas"
                inputProps={{
                  autoComplete: 'off',
                  'aria-autocomplete': 'list',
                  'aria-expanded': nameMenuOpen,
                  'aria-controls': nameMenuOpen
                    ? 'hidden-user-suggestions'
                    : undefined,
                }}
              />
            </Box>
            <Button
              variant="contained"
              onClick={handleAddUsers}
              disabled={!userInput.trim() || hiddenUsers.length >= MAX_HIDDEN_USERS}
            >
              Hide
            </Button>
          </WordRow>
          {nameMenuOpen ? (
            <MentionAutocomplete
              id="hidden-user-suggestions"
              query={nameQuery}
              suggestions={visibleSuggestions}
              followedNames={followedNames}
              selectedIndex={selectedNameIndex}
              isSearching={isSearching}
              top={nameMenuPosition.top}
              left={nameMenuPosition.left}
              title="Hide a user"
              listLabel="Username suggestions"
              onSelect={handleSelectHiddenUser}
              onHoverIndex={setSelectedNameIndex}
            />
          ) : null}
          {hiddenUsers.length > 0 ? (
            <WordList>
              {hiddenUsers.map((name) => (
                <Chip
                  key={name.toLowerCase()}
                  label={name}
                  onDelete={() =>
                    setHiddenUsers(removeHiddenUser(hiddenUsers, name))
                  }
                />
              ))}
            </WordList>
          ) : (
            <Typography variant="caption" color="text.secondary" sx={{ mt: 1 }}>
              No hidden users yet
            </Typography>
          )}
        </FilterBlock>
        {!isPublicNode ? (
          <LinkRow
            type="button"
            onClick={onBlockedUsers}
            disabled={!auth?.name}
            aria-label="Blocked users"
          >
            <SettingCopy>
              <RowTitle icon={<BlockIcon fontSize="small" color="primary" />}>
                Blocked users
              </RowTitle>
              <Typography variant="body2" color="text.secondary">
                Review and unblock the accounts you&apos;ve blocked.
              </Typography>
            </SettingCopy>
            <ArrowForwardIosIcon sx={{ fontSize: 16, opacity: 0.6 }} />
          </LinkRow>
        ) : null}
      </Section>

      <Section>
        <LinkRow
          type="button"
          aria-expanded={moreOpen}
          aria-controls="settings-more"
          onClick={() => setMoreOpen((open) => !open)}
        >
          <SettingCopy>
            <RowTitle
              icon={<TuneOutlinedIcon fontSize="small" color="primary" />}
            >
              More
            </RowTitle>
            <Typography variant="body2" color="text.secondary">
              {phone
                ? 'Edited posts, subscriptions and backup'
                : 'Edited posts, subscriptions, layout and backup'}
            </Typography>
          </SettingCopy>
          <ExpandMoreIcon
            sx={{
              opacity: 0.7,
              transition: 'transform 160ms ease',
              transform: moreOpen ? 'rotate(180deg)' : 'none',
            }}
          />
        </LinkRow>
        {moreOpen ? (
          <div id="settings-more">
            <ToggleRow
              icon={<HistoryOutlinedIcon fontSize="small" color="primary" />}
              title="Edited posts"
              description="A quiet Edited mark by the date of a changed post. Open it to see when it changed."
              checked={editHistoryEnabled}
              onChange={setEditHistoryEnabled}
            />
            <ToggleRow
              icon={<GroupsIcon fontSize="small" color="primary" />}
              title="Subscriptions"
              description="The Subscriptions page. Profiles with a subscription always show Subscribe, and private group posts work either way."
              checked={subscriptionsEnabled}
              onChange={setSubscriptionsEnabled}
            />
            <ToggleRow
              desktopOnly
              icon={
                <ViewSidebarOutlinedIcon fontSize="small" color="primary" />
              }
              title="Hide side panels on scroll"
              description="The side panels slide up with the feed and come back as you scroll up. Off, they stay on screen."
              checked={sidePanelsHideOnScroll}
              onChange={setSidePanelsHideOnScroll}
            />
            <ToggleRow
              desktopOnly
              icon={
                <ManageAccountsOutlinedIcon fontSize="small" color="primary" />
              }
              title="Name switcher on Home"
              description="At the bottom of the left panel. Off, it's at the top of Settings."
              checked={nameSwitcherOnHome}
              onChange={setNameSwitcherOnHome}
            />
            <FilterBlock data-testid="settings-backup">
              <BlockSwitchRow>
                <SettingCopy>
                  <RowTitle
                    icon={<CloudSyncIcon fontSize="small" color="primary" />}
                  >
                    Back up settings and bookmarks
                  </RowTitle>
                  <Typography variant="body2" color="text.secondary">
                    When you change them, Torq offers to save them to your
                    Qortal name, encrypted so only you can read them, and brings
                    them back on your other devices. Follows and blocks are on
                    Qortal already.
                  </Typography>
                </SettingCopy>
                <Switch
                  checked={backup.enabled}
                  onChange={(event) => backup.setEnabled(event.target.checked)}
                  inputProps={{
                    'aria-label': 'Back up settings and bookmarks',
                  }}
                  color="primary"
                />
              </BlockSwitchRow>
              {backup.canBackUp ? (
                <>
                  {backupText ? (
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      data-testid="settings-last-save"
                      sx={{ mt: 0.75 }}
                    >
                      {backupText}
                    </Typography>
                  ) : null}
                  <SyncRow>
                    <Button
                      variant="outlined"
                      startIcon={<CloudUploadIcon />}
                      onClick={() => void backUpNow()}
                      disabled={
                        backupBusy || backup.status.state === 'checking'
                      }
                    >
                      {backup.status.state === 'saving'
                        ? 'Backing up…'
                        : 'Back up now'}
                    </Button>
                    <Button
                      variant="outlined"
                      startIcon={<CloudDownloadIcon />}
                      onClick={() => setRestoreAsked(true)}
                      disabled={backupBusy || backup.status.state === 'none'}
                    >
                      {isRestoring ? 'Restoring…' : 'Restore'}
                    </Button>
                  </SyncRow>
                </>
              ) : (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mt: 1.5 }}
                >
                  Sign in with a Qortal name to back up your settings and
                  bookmarks.
                </Typography>
              )}
            </FilterBlock>
          </div>
        ) : null}
      </Section>

      <Section>
        <LinkRow
          type="button"
          onPointerEnter={() => void loadTorqStandardDialog()}
          onFocus={() => void loadTorqStandardDialog()}
          onClick={() => openStandard(true)}
        >
          <SettingCopy>
            <RowTitle
              icon={
                <IntegrationInstructionsOutlinedIcon
                  fontSize="small"
                  color="primary"
                />
              }
            >
              Torq Standard
            </RowTitle>
            <Typography variant="body2" color="text.secondary">
              For builders: make a Q-App's or website's comments and links work
              with Torq. A guide for coders and agents.
            </Typography>
          </SettingCopy>
          <ArrowForwardIosIcon sx={{ fontSize: 16, opacity: 0.6 }} />
        </LinkRow>
      </Section>

      <Section>
        <LinkRow
          type="button"
          onPointerEnter={() => void loadChangelogDialog()}
          onFocus={() => void loadChangelogDialog()}
          onClick={() => {
            setChangelogMounted(true);
            setChangelogOpen(true);
          }}
          aria-label={`Torq ${TORQ_VERSION}`}
        >
          <SettingCopy>
            <Typography fontWeight={700}>Torq {TORQ_VERSION}</Typography>
            <Typography variant="body2" color="text.secondary">
              Changelog
            </Typography>
          </SettingCopy>
          <ArrowForwardIosIcon sx={{ fontSize: 16, opacity: 0.6 }} />
        </LinkRow>
      </Section>
      {changelogMounted && (
        <Suspense fallback={null}>
          <ChangelogDialog
            open={changelogOpen}
            onClose={() => setChangelogOpen(false)}
          />
        </Suspense>
      )}
      <ConfirmDialog
        open={restoreAsked}
        title="Restore your backup?"
        message={`${
          backupTime
            ? `Your backup from ${formatBackupTime(backupTime)}`
            : 'Your backup'
        } replaces the settings and bookmarks here. Light or dark stays as it is.`}
        confirmText="Restore"
        initialFocus="cancel"
        onConfirm={() => {
          setRestoreAsked(false);
          void restoreBackup();
        }}
        onCancel={() => setRestoreAsked(false)}
      />
    </PageContainer>
  );
}
