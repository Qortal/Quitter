import { styled } from '@mui/system';
import { headerFill } from '../styles/theme/theme';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { createPortal } from 'react-dom';
import { usePhoneLayout } from '../hooks/usePhoneLayout';
import { useScrollChromeHidden } from '../utils/scrollChrome';
import { HOVER_MEDIA } from '../styles/pressable';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { useAtomValue } from 'jotai';
import {
  Box,
  TextField,
  InputAdornment,
  IconButton,
  Typography,
  ToggleButton,
  ToggleButtonGroup,
  Button,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import CloseIcon from '@mui/icons-material/Close';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import TagIcon from '@mui/icons-material/Tag';
import LeaderboardIcon from '@mui/icons-material/Leaderboard';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import { HashtagSearchResults } from './search/HashtagSearchResults';
import { TopCreators } from './search/TopCreators';
import { SuperLikedPosts } from './search/SuperLikedPosts';
import { PrivateGroups } from './search/PrivateGroups';
import { WhatsHappening } from './WhatsHappening';
import { HashtagSuggestions } from './search/HashtagSuggestions';
import { PostData } from './Post';
import { useMentionSearch } from '../hooks/useMentionSearch';
import { useHashtagTrends } from '../hooks/useHashtagTrends';
import { suggestHashtags } from '../utils/hashtagTrends';
import { followedUsersAtom } from '../state/global/follows';
import { useTabSwipe } from '../hooks/useTabSwipe';
import { playTabEnter } from '../utils/tabEnter';

/** About the full phone header, so even the first layout leaves room for it. */
const PHONE_HEADER_PX = 148;

/** The same motion as the Feed header and the floating buttons. */
function headerMotion(properties: string[], showing: boolean) {
  const ease = showing
    ? '260ms cubic-bezier(0.2, 0.9, 0.25, 1)'
    : '200ms cubic-bezier(0.4, 0, 1, 1)';
  return properties.map((property) => `${property} ${ease}`).join(', ');
}

const PageContainer = styled('div')(({ theme }) => ({
  width: '100%',
  minHeight: 'var(--torq-page-min-height)',
  borderLeft: `1px solid ${theme.palette.divider}`,
  borderRight: `1px solid ${theme.palette.divider}`,
  backgroundColor: headerFill(theme, 'chromeMuted'),
  // Mobile adjustments
  [theme.breakpoints.down('lg')]: {
    borderLeft: 'none',
    borderRight: 'none',
  },
}));

const Header = styled('div', {
  shouldForwardProp: (prop) => prop !== '$compact',
})<{ $compact?: boolean }>(({ theme, $compact }) => ({
  position: 'sticky',
  top: 0,
  zIndex: 10,
  backgroundColor: headerFill(theme, 'chromeStrong'),
  backdropFilter: 'blur(12px)',
  borderBottom: `1px solid ${theme.palette.divider}`,
  padding: $compact ? theme.spacing(0.75, 2) : theme.spacing(2),
  display: 'flex',
  flexDirection: 'column',
  gap: $compact ? 0 : theme.spacing(2),
  overflowAnchor: 'none',
  transition: headerMotion(['padding', 'gap'], !$compact),
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
  },
  // Mobile adjustments
  [theme.breakpoints.down('sm')]: {
    padding: $compact ? theme.spacing(0.75, 1.5) : theme.spacing(1.5),
    gap: $compact ? 0 : theme.spacing(1.5),
  },
  '@media (max-width: 1000px)': {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 30,
    paddingTop: $compact
      ? 'calc(env(safe-area-inset-top, 0px) + 6px)'
      : 'calc(env(safe-area-inset-top, 0px) + 12px)',
  },
}));

const HeaderDetails = styled('div', {
  shouldForwardProp: (prop) => prop !== '$open',
})<{ $open: boolean }>(({ theme, $open }) => ({
  display: 'grid',
  gridTemplateRows: $open ? '1fr' : '0fr',
  opacity: $open ? 1 : 0,
  visibility: $open ? 'visible' : 'hidden',
  pointerEvents: $open ? 'auto' : 'none',
  overflowAnchor: 'none',
  transition: headerMotion(
    ['grid-template-rows', 'opacity', 'visibility'],
    $open
  ),
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
  },
  '& > div': {
    overflow: 'hidden',
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(2),
    [theme.breakpoints.down('sm')]: {
      gap: theme.spacing(1.5),
    },
  },
}));

const TopRow = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: '16px',
});

const BackButton = styled(IconButton)(({ theme }) => ({
  color: theme.palette.text.primary,
  [HOVER_MEDIA]: {
    '&:hover': {
      backgroundColor:
        theme.palette.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.1)'
          : 'rgba(0, 0, 0, 0.05)',
    },
  },
}));

const SearchSection = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: '12px',
  flex: 1,
});

const SearchButton = styled(Button)({
  minWidth: '100px',
  height: '40px',
  borderRadius: '20px',
  textTransform: 'none',
  fontWeight: 600,
});

const StyledToggleButtonGroup = styled(ToggleButtonGroup)(({ theme }) => ({
  // Four tabs only just fit a narrow phone; past that the row scrolls.
  [theme.breakpoints.down('sm')]: {
    overflowX: 'auto',
    scrollbarWidth: 'none',
    '&::-webkit-scrollbar': { display: 'none' },
  },
  '& .MuiToggleButton-root': {
    border: `1px solid ${theme.palette.divider}`,
    color: theme.palette.text.secondary,
    padding: theme.spacing(1, 2),
    textTransform: 'none',
    fontWeight: 500,
    gap: theme.spacing(1),
    [theme.breakpoints.down('sm')]: {
      padding: theme.spacing(0.75, 0.75),
      fontSize: 12.5,
      gap: theme.spacing(0.5),
      // fullWidth makes each tab 100% wide, which here put one tab per screen.
      width: 'auto',
      flex: '1 0 auto',
      whiteSpace: 'nowrap',
      '& .MuiSvgIcon-root': { fontSize: 16 },
    },
    '&.Mui-selected': {
      backgroundColor: theme.palette.primary.main,
      color: '#fff',
      // Beats MUI's touch hover reset, which would fade the chosen tab.
      '&:hover': {
        backgroundColor: theme.palette.primary.main,
      },
      [HOVER_MEDIA]: {
        '&:hover': {
          backgroundColor: theme.palette.primary.dark,
        },
      },
    },
    [HOVER_MEDIA]: {
      '&:hover': {
        backgroundColor:
          theme.palette.mode === 'dark'
            ? 'rgba(29, 155, 240, 0.1)'
            : 'rgba(29, 155, 240, 0.08)',
      },
    },
  },
}));

const Content = styled('div')(({ theme }) => ({
  padding: theme.spacing(2),
  // Sideways swipes move between the tabs; the page
  // still scrolls up and down.
  touchAction: 'pan-y pinch-zoom',
  // A short tab still fills the screen, so it can be swiped.
  '@media (max-width: 1000px)': {
    minHeight: 'calc(var(--torq-page-min-height) - 160px)',
  },
}));

/** In the order they appear, which is also the order a swipe moves through. */
const SEARCH_TABS: readonly { type: SearchType; label: string }[] = [
  { type: 'creators', label: 'Creators' },
  { type: 'hashtags', label: 'Hashtags' },
  { type: 'superliked', label: 'SuperLiked' },
  { type: 'groups', label: 'Groups' },
];

interface SearchPageProps {
  onBack?: () => void;
  onUserClick?: (userName: string) => void;
  onPostClick?: (postId: string, postName: string) => void;
  onLike?: (postId: string, isLiked: boolean) => void;
  onRetweet?: (postId: string, post?: PostData) => void;
  onReply?: (postId: string, postName: string) => void;
  onShare?: (postId: string, postName: string) => void;
  onEdit?: (postId: string, post: PostData) => void;
  onDelete?: (post: PostData) => void;
  onPin?: (postId: string, postName: string) => void;
  pinnedPostIds?: Set<string>;
  onFollow?: (userName: string) => void;
  onUnfollow?: (userName: string) => void;
}

type SearchType = 'creators' | 'hashtags' | 'superliked' | 'groups';

/** /search/groups/123 opens that group's page in the Groups tab. */
function openGroupId(pathname: string): number | undefined {
  const match = /^\/search\/groups\/(\d+)\/?$/.exec(pathname);
  const id = match ? Number(match[1]) : NaN;
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

export function SearchPage({
  onBack,
  onUserClick,
  onPostClick,
  onLike,
  onRetweet,
  onReply,
  onShare,
  onEdit,
  onDelete,
  onPin,
  pinnedPostIds = new Set(),
  onFollow,
  onUnfollow,
}: SearchPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  // Users joined Creators: one search finds both.
  const searchType: SearchType = location.pathname.endsWith('/hashtags')
    ? 'hashtags'
    : location.pathname.endsWith('/superliked')
      ? 'superliked'
      : location.pathname.startsWith('/search/groups')
        ? 'groups'
        : 'creators';
  const groupId = openGroupId(location.pathname);
  const oldUsersAddress = location.pathname.endsWith('/search/users');
  useEffect(() => {
    if (oldUsersAddress) {
      navigate(`/search/creators${location.search}`, { replace: true });
    }
  }, [location.search, navigate, oldUsersAddress]);

  // Local input state (not submitted to URL yet)
  const queryFromUrl = searchParams.get('q') || '';
  const [inputValue, setInputValue] = useState(queryFromUrl);
  const [nameMenuOpen, setNameMenuOpen] = useState(false);
  const [selectedNameIndex, setSelectedNameIndex] = useState(0);
  const [nameMenuPosition, setNameMenuPosition] = useState({ top: 0, left: 0 });
  const [nameMenuWidth, setNameMenuWidth] = useState(320);
  const phone = usePhoneLayout();
  const headerHidden = useScrollChromeHidden();
  const activeHashtag = (searchParams.get('q') || '').replace(/^#/, '').trim();
  const wantCompact =
    searchType === 'hashtags' && Boolean(activeHashtag) && headerHidden;
  const [compactHashtag, setCompactHashtag] = useState(false);
  const compactLock = useRef(0);
  const compactShown = useRef(false);
  const compactReady = useRef(false);
  const wantCompactRef = useRef(wantCompact);
  wantCompactRef.current = wantCompact;
  useEffect(() => {
    if (!compactReady.current) {
      compactReady.current = true;
      if (!wantCompact) return;
    }
    let release = 0;
    const apply = (next: boolean) => {
      if (next === compactShown.current) return;
      compactShown.current = next;
      setCompactHashtag(next);
      compactLock.current = Date.now() + 320;
      const html = document.documentElement;
      html.dataset.torqHeaderCollapsing = 'true';
      window.clearTimeout(release);
      release = window.setTimeout(() => {
        delete html.dataset.torqHeaderCollapsing;
      }, 320);
    };
    const wait = Math.max(0, compactLock.current - Date.now());
    const timer = window.setTimeout(() => apply(wantCompactRef.current), wait);
    return () => window.clearTimeout(timer);
  }, [wantCompact]);
  const [headerHeight, setHeaderHeight] = useState(() =>
    phone ? PHONE_HEADER_PX : 0
  );
  const headerRef = useRef<HTMLDivElement>(null);
  // Measured before paint: the results never show under the fixed header.
  useLayoutEffect(() => {
    const node = headerRef.current;
    if (!node) return;
    const measure = () => setHeaderHeight(node.offsetHeight);
    measure();
    const observer =
      typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(node);
    const timer = window.setTimeout(measure, 280);
    return () => {
      observer?.disconnect();
      window.clearTimeout(timer);
    };
  }, [phone, searchType, compactHashtag]);
  const userFieldRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // The query the other names on Creators were searched for.
  const namesForRef = useRef('');
  const followedUsers = useAtomValue(followedUsersAtom);
  const followedNames = useMemo(
    () => followedUsers.map((user) => user.userName).filter(Boolean),
    [followedUsers]
  );
  const {
    suggestions,
    isSearching,
    search: searchNameSuggestions,
    reset: resetNameSuggestions,
  } = useMentionSearch(followedNames);
  const { trends, isLoading: hashtagsLoading } = useHashtagTrends();
  const hashtagSuggestions = useMemo(
    () => (searchType === 'hashtags' ? suggestHashtags(trends, inputValue) : []),
    [inputValue, searchType, trends]
  );

  const updateNameMenuPosition = () => {
    const field = userFieldRef.current;
    if (!field) return;
    // The list is portaled to the page, so it uses the field's place on screen.
    const fieldRect = field.getBoundingClientRect();
    setNameMenuPosition({
      top: fieldRect.bottom + 4,
      left: fieldRect.left,
    });
    setNameMenuWidth(fieldRect.width);
  };

  const closeNameMenu = () => {
    setNameMenuOpen(false);
    setSelectedNameIndex(0);
    namesForRef.current = '';
    resetNameSuggestions();
  };

  // Put the phone keyboard away so the results get the whole screen.
  const dismissKeyboard = () => {
    if (phone) inputRef.current?.blur();
  };

  useEffect(() => {
    setSelectedNameIndex(0);
  }, [suggestions, hashtagSuggestions]);

  useEffect(() => {
    if (compactHashtag) setNameMenuOpen(false);
  }, [compactHashtag]);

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

  useEffect(() => {
    setInputValue(queryFromUrl);
    setNameMenuOpen(false);
  }, [searchType, queryFromUrl]);

  // A creators search that comes back in the address, as Back from a
  // profile does, searches the other names again.
  useEffect(() => {
    const query = queryFromUrl.trim();
    if (searchType !== 'creators' || !query) return;
    if (namesForRef.current === query) return;
    namesForRef.current = query;
    searchNameSuggestions(query);
    // Unmounting calls that search off, so mounting again searches again.
    return () => {
      if (namesForRef.current === query) namesForRef.current = '';
    };
  }, [queryFromUrl, searchNameSuggestions, searchType]);

  const goToType = (newType: SearchType) => {
    // Groups again, from a group's page, goes back to the list.
    if (newType === searchType && !(newType === 'groups' && groupId)) return;
    closeNameMenu();
    setInputValue('');
    // Switching tabs replaces the entry: Back leaves Discover instead of
    // stepping through every tab and search on the way out.
    navigate(`/search/${newType}`, { replace: true });
  };

  const handleSearchTypeChange = (
    _event: React.MouseEvent<HTMLElement>,
    newType: SearchType | null
  ) => {
    // The tab already on is null here, which a group's page also needs.
    goToType(newType ?? searchType);
  };

  // Swipe the results sideways for the tab beside this one.
  const tabIndex = SEARCH_TABS.findIndex((tab) => tab.type === searchType);
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  const { settle } = useTabSwipe(content, {
    canGo: (direction) => SEARCH_TABS[tabIndex + direction] != null,
    onCommit: (direction) => {
      const tab = SEARCH_TABS[tabIndex + direction];
      if (tab) goToType(tab.type);
    },
    label: (direction) => SEARCH_TABS[tabIndex + direction]?.label,
  });
  // The new tab comes in from the side it was swiped or tapped from.
  const tabBodyRef = useRef<HTMLDivElement>(null);
  const shownTypeRef = useRef(searchType);
  useLayoutEffect(() => {
    settle();
    const from = SEARCH_TABS.findIndex(
      (tab) => tab.type === shownTypeRef.current
    );
    if (shownTypeRef.current === searchType) return;
    shownTypeRef.current = searchType;
    if (from >= 0) playTabEnter(tabBodyRef.current, tabIndex - from);
  }, [searchType, settle, tabIndex]);

  const handleSearchChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setInputValue(value);
    const query = value.trim();
    if (searchType === 'creators') {
      // Creators filter as you type; other names come from a search.
      namesForRef.current = query;
      if (query) searchNameSuggestions(query);
      else resetNameSuggestions();
      return;
    }
    if (searchType !== 'hashtags') return;
    if (!query) {
      setNameMenuOpen(false);
      setSelectedNameIndex(0);
      return;
    }
    updateNameMenuPosition();
    setNameMenuOpen(true);
  };

  const openHashtag = (topic: string) => {
    const tag = topic.replace(/^#/, '').trim();
    if (!tag) return;
    closeNameMenu();
    setInputValue(tag);
    setSearchParams({ q: tag }, { replace: true });
    dismissKeyboard();
  };

  const executeSearch = () => {
    if (searchType === 'creators') {
      // The results show as you type: Search keeps them, in the address.
      const query = inputValue.trim();
      if (query !== queryFromUrl) {
        setSearchParams(query ? { q: query } : {}, { replace: true });
      }
      dismissKeyboard();
      return;
    }
    closeNameMenu();
    if (inputValue.trim()) {
      setSearchParams({ q: inputValue.trim() }, { replace: true });
      dismissKeyboard();
    }
  };

  // Keeps the search in the address, so Back from a profile finds it.
  const openCreatorResult = (name: string) => {
    const query = inputValue.trim();
    if (query && query !== queryFromUrl) {
      setSearchParams({ q: query }, { replace: true });
    }
    if (onUserClick) {
      onUserClick(name);
      return;
    }
    navigate(`/user/${encodeURIComponent(name)}`);
  };

  const clearSearch = () => {
    // Focus first: the focus handler reopens suggestions for the old text.
    inputRef.current?.focus();
    setInputValue('');
    closeNameMenu();
    if (queryFromUrl) setSearchParams({}, { replace: true });
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    const hashtagMenu =
      searchType === 'hashtags' && nameMenuOpen && hashtagSuggestions.length > 0;
    const menuLength = hashtagMenu ? hashtagSuggestions.length : 0;
    if (menuLength > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSelectedNameIndex((index) =>
          index < menuLength - 1 ? index + 1 : index
        );
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSelectedNameIndex((index) => (index > 0 ? index - 1 : 0));
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        openHashtag(
          hashtagSuggestions[selectedNameIndex]?.topic ||
            hashtagSuggestions[0].topic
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
      executeSearch();
    }
  };

  const handleBackClick = () => {
    if (onBack) {
      onBack();
    } else {
      navigate('/');
    }
  };

  return (
    <PageContainer>
      {phone ? <div aria-hidden style={{ height: headerHeight }} /> : null}
      {(phone
        ? (node: ReactElement) => createPortal(node, document.body)
        : (node: ReactElement) => node)(
      <Header
        ref={headerRef}
        $compact={compactHashtag}
        data-torq-pinned-header
        data-hashtag-compact={compactHashtag ? 'true' : 'false'}
      >
        <TopRow>
          <BackButton onClick={handleBackClick} aria-label="Back">
            <ArrowBackIcon />
          </BackButton>
          <Typography variant="h6" fontWeight={700} noWrap>
            {compactHashtag ? `#${activeHashtag}` : 'Discover'}
          </Typography>
        </TopRow>

        <HeaderDetails $open={!compactHashtag}>
        <div>
        {searchType === 'creators' || searchType === 'hashtags' ? (
        <SearchSection>
          <Box ref={userFieldRef} sx={{ flex: 1, minWidth: 0 }}>
          <TextField
            fullWidth
            placeholder={
              searchType === 'creators'
                ? 'Search creators...'
                : 'Search hashtags...'
            }
            variant="outlined"
            size="small"
            type="search"
            inputRef={inputRef}
            value={inputValue}
            onChange={handleSearchChange}
            onKeyDown={handleKeyDown}
            onFocus={() => {
              const query = inputValue.trim();
              if (!query) return;
              if (searchType === 'hashtags') {
                updateNameMenuPosition();
                setNameMenuOpen(true);
              }
            }}
            onBlur={() => {
              window.setTimeout(() => setNameMenuOpen(false), 0);
            }}
            inputProps={{
              autoComplete: 'off',
              enterKeyHint: 'search',
              'aria-autocomplete':
                searchType === 'hashtags' ? 'list' : 'none',
              'aria-expanded': searchType === 'hashtags' && nameMenuOpen,
              'aria-controls':
                searchType === 'hashtags' && nameMenuOpen
                  ? 'discover-hashtag-suggestions'
                  : undefined,
            }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon />
                </InputAdornment>
              ),
              endAdornment: inputValue ? (
                <InputAdornment position="end">
                  <IconButton
                    size="small"
                    edge="end"
                    aria-label="Clear search"
                    data-close-x="plain"
                    // Keeps the field focused, so the keyboard stays up.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={clearSearch}
                  >
                    <CloseIcon fontSize="small" />
                  </IconButton>
                </InputAdornment>
              ) : null,
              sx: {
                borderRadius: '24px',
                backgroundColor: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'rgba(255, 255, 255, 0.1)'
                    : 'rgba(0, 0, 0, 0.05)',
                fontSize: { xs: 16, sm: 14 },
                // The clear button above replaces the browser's own.
                '& input::-webkit-search-cancel-button': {
                  WebkitAppearance: 'none',
                  display: 'none',
                },
              },
            }}
          />
          </Box>
          <SearchButton
            variant="contained"
            onClick={executeSearch}
            disabled={!inputValue.trim()}
          >
            Search
          </SearchButton>
        </SearchSection>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {searchType === 'superliked'
              ? 'Posts people sent QORT to, the latest SuperLiked first.'
              : searchType === 'groups'
                ? 'Your private groups. Their posts are encrypted, so only members read them.'
                : 'See who is active across Torq.'}
          </Typography>
        )}

        <StyledToggleButtonGroup
          value={searchType}
          exclusive
          onChange={handleSearchTypeChange}
          fullWidth
          aria-label="Discover"
        >
          <ToggleButton value="creators">
            <LeaderboardIcon fontSize="small" />
            Creators
          </ToggleButton>
          <ToggleButton value="hashtags">
            <TagIcon fontSize="small" />
            Hashtags
          </ToggleButton>
          <ToggleButton value="superliked">
            <AutoAwesomeRoundedIcon fontSize="small" />
            SuperLiked
          </ToggleButton>
          <ToggleButton value="groups">
            <GroupsOutlinedIcon fontSize="small" />
            Groups
          </ToggleButton>
        </StyledToggleButtonGroup>
        </div>
        </HeaderDetails>
        {searchType === 'hashtags' && nameMenuOpen && !compactHashtag ? (
          <HashtagSuggestions
            id="discover-hashtag-suggestions"
            query={inputValue}
            suggestions={hashtagSuggestions}
            selectedIndex={selectedNameIndex}
            isLoading={hashtagsLoading}
            top={nameMenuPosition.top}
            left={nameMenuPosition.left}
            width={nameMenuWidth}
            onSelect={openHashtag}
            onHoverIndex={setSelectedNameIndex}
          />
        ) : null}
      </Header>
      )}

      <Content ref={setContent} data-testid="discover-tab-panel">
        <div ref={tabBodyRef}>
          {searchType === 'creators' ? (
            <TopCreators
              query={inputValue}
              names={suggestions}
              namesLoading={isSearching}
              onUserClick={openCreatorResult}
            />
          ) : searchType === 'groups' ? (
            <PrivateGroups
              groupId={groupId}
              onUserClick={onUserClick}
              onPostClick={onPostClick}
              onLike={onLike}
              onRetweet={onRetweet}
              onReply={onReply}
              onShare={onShare}
              onEdit={onEdit}
              onDelete={onDelete}
              onPin={onPin}
              pinnedPostIds={pinnedPostIds}
              onHashtagClick={(tag) =>
                navigate(
                  `/search/hashtags?q=${encodeURIComponent(tag.replace(/^#/, ''))}`
                )
              }
              onFollow={onFollow}
              onUnfollow={onUnfollow}
            />
          ) : searchType === 'superliked' ? (
            <SuperLikedPosts
              onUserClick={onUserClick}
              onPostClick={onPostClick}
              onLike={onLike}
              onRetweet={onRetweet}
              onReply={onReply}
              onShare={onShare}
              onEdit={onEdit}
              onDelete={onDelete}
              onPin={onPin}
              onHashtagClick={(tag) =>
                navigate(
                  `/search/hashtags?q=${encodeURIComponent(tag.replace(/^#/, ''))}`,
                  { replace: true }
                )
              }
              onFollow={onFollow}
              onUnfollow={onUnfollow}
            />
          ) : !inputValue.trim() ? (
            <WhatsHappening
              heading="Trending"
              layout="page"
              onTrendClick={openHashtag}
            />
          ) : (
            <HashtagSearchResults
              onUserClick={onUserClick}
              onPostClick={onPostClick}
              onLike={onLike}
              onRetweet={onRetweet}
              onReply={onReply}
              onShare={onShare}
              onEdit={onEdit}
              onDelete={onDelete}
              onPin={onPin}
              pinnedPostIds={pinnedPostIds}
              onFollow={onFollow}
              onUnfollow={onUnfollow}
            />
          )}
        </div>
      </Content>
    </PageContainer>
  );
}
