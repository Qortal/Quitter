import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { styled } from '@mui/system';
import { pinnedHeaderFill } from '../styles/theme/theme';
import { scrollAwayHeader } from '../styles/scrollAway';
import { alpha } from '@mui/material/styles';
import {
  Typography,
  IconButton,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Menu,
  MenuItem,
  ListItemIcon,
  ListItemText,
  Tooltip,
  useTheme,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import CloudDownloadIcon from '@mui/icons-material/CloudDownload';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import { showError, showSuccess } from 'qapp-core';
import { PostData } from './Post';
import { PostWrapper } from './PostWrapper';
import { LoaderItem } from './LoaderState';
import { ConfirmDialog } from './ConfirmDialog';
import { BookmarkFolderMark } from './BookmarkFolderMark';
import { BookmarkFolderPickerButton } from './BookmarkFolderPicker';
import { ScrollAwayHeader } from './ScrollAwayHeader';
import { useBookmarksList } from '../hooks/useBookmarks';
import { useCachedFetchPublish } from '../hooks/useCachedFetchPublish';
import { rememberAncestryNode } from '../utils/replyAncestry';
import { useTabSwipe } from '../hooks/useTabSwipe';
import { playTabEnter } from '../utils/tabEnter';
import { prefersReducedMotion } from '../utils/revMotion';
import { pageScrollTop, setPageScrollTop } from '../utils/pageScroll';
import {
  UNFILED_FOLDER_ACCENT,
  bookmarkFolderAccent,
  bookmarksInFolder,
  type Bookmark,
  type BookmarkFolder,
} from '../utils/bookmarkHelpers';

const PageContainer = styled('div')(({ theme }) => ({
  width: '100%',
  maxWidth: 'var(--torq-center-max, 650px)',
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
  ...pinnedHeaderFill(theme),
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  borderBottom: `1px solid ${theme.palette.divider}`,
  padding: theme.spacing(2),
  zIndex: 10,
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(1.5),
  ...scrollAwayHeader(),
}));

const HeaderTop = styled('div')({
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 16,
});

const HeaderActions = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'flex-start',
  gap: theme.spacing(1),
  '& .MuiButton-root': {
    borderRadius: 999,
    textTransform: 'none',
    fontWeight: 650,
    paddingInline: theme.spacing(1.5),
  },
  '@media (max-width: 600px)': {
    width: '100%',
    '& .MuiButton-root': {
      minWidth: 0,
      padding: '4px 10px',
      fontSize: 12,
    },
  },
}));

const SaveAction = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  minWidth: 0,
});

/** Folders scroll sideways; a long list never pushes the posts down. */
const FolderGrid = styled('div')(({ theme }) => ({
  display: 'flex',
  gap: theme.spacing(1.25),
  overflowX: 'auto',
  overflowY: 'hidden',
  padding: theme.spacing(0.5, 0.25, 0.75),
  margin: theme.spacing(0, -0.25),
  scrollSnapType: 'x proximity',
  scrollbarWidth: 'none',
  '&::-webkit-scrollbar': { display: 'none' },
}));

const FolderCard = styled('div')({
  position: 'relative',
  flex: '0 0 auto',
  scrollSnapAlign: 'start',
  '& .folder-more': {
    opacity: 0,
    transition: 'opacity 0.15s ease',
  },
  '&:hover .folder-more, &:focus-within .folder-more': {
    opacity: 1,
  },
  '@media (hover: none)': {
    '& .folder-more': { opacity: 1 },
  },
});

const FolderBody = styled('button', {
  shouldForwardProp: (prop) => prop !== '$active' && prop !== '$accent',
})<{ $active?: boolean; $accent: string }>(({ theme, $active, $accent }) => ({
  appearance: 'none',
  font: 'inherit',
  width: 96,
  padding: theme.spacing(1.25, 1, 1),
  cursor: 'pointer',
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: theme.spacing(0.75),
  borderRadius: 16,
  border: `1px solid ${$active ? alpha($accent, 0.55) : theme.palette.divider}`,
  background: $active
    ? alpha($accent, theme.palette.mode === 'dark' ? 0.18 : 0.12)
    : alpha(theme.palette.background.paper, 0.6),
  boxShadow: $active ? `0 0 0 3px ${alpha($accent, 0.16)}` : 'none',
  color: theme.palette.text.primary,
  transition:
    'transform 0.15s ease, background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease',
  '&:hover': {
    transform: 'translateY(-2px)',
    borderColor: alpha($accent, 0.45),
    background: alpha($accent, theme.palette.mode === 'dark' ? 0.14 : 0.08),
  },
  '&:active': { transform: 'translateY(0) scale(0.98)' },
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 2,
  },
}));

const NewFolderTile = styled('button')(({ theme }) => ({
  appearance: 'none',
  font: 'inherit',
  flex: '0 0 auto',
  width: 96,
  minHeight: 104,
  cursor: 'pointer',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: theme.spacing(0.5),
  borderRadius: 16,
  border: `1.5px dashed ${alpha(theme.palette.text.secondary, 0.4)}`,
  background: 'transparent',
  color: theme.palette.text.secondary,
  fontSize: 12.5,
  fontWeight: 700,
  scrollSnapAlign: 'start',
  transition: 'color 0.15s ease, border-color 0.15s ease, background 0.15s',
  '&:hover': {
    color: theme.palette.primary.main,
    borderColor: theme.palette.primary.main,
    background: alpha(theme.palette.primary.main, 0.06),
  },
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 2,
  },
}));

const FolderCopy = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 1,
  width: '100%',
  minWidth: 0,
  pointerEvents: 'none',
  textAlign: 'center',
});

const EmptyGlow = styled('div')<{ $accent: string }>(({ $accent }) => ({
  display: 'grid',
  placeItems: 'center',
  width: 128,
  height: 128,
  borderRadius: '50%',
  background: `radial-gradient(circle, ${alpha($accent, 0.22)} 0%, ${alpha($accent, 0)} 70%)`,
}));

const PostsContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(2),
  padding: theme.spacing(2, 0),
}));

// Sideways swipes move between folders; the page still scrolls up and down.
// A short folder still fills the screen, so it can be swiped.
const FolderPanel = styled('div')({
  touchAction: 'pan-y pinch-zoom',
  '@media (max-width: 1000px)': {
    minHeight: 'calc(var(--torq-page-min-height) - 220px)',
  },
});

const BookmarkRow = styled('div')({
  display: 'flex',
  alignItems: 'stretch',
  minWidth: 0,
});

const EmptyState = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: theme.spacing(1.5),
  padding: theme.spacing(8, 3),
  textAlign: 'center',
  color: theme.palette.text.secondary,
}));

const MissingPost = styled('div')(({ theme }) => ({
  margin: theme.spacing(0, 1.5),
  padding: theme.spacing(2),
  borderRadius: 12,
  border: `1px solid ${theme.palette.divider}`,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: theme.spacing(2),
}));

type FolderFilter = 'all' | 'unfiled' | string;

interface BookmarksPageProps {
  onBack?: () => void;
  onLike?: (postId: string, isLiked: boolean) => void;
  onRetweet?: (postId: string, post: PostData) => void;
  onReply?: (postId: string, postName: string) => void;
  onShare?: (postId: string, postName: string) => void;
  onEdit?: (postId: string, post: PostData) => void;
  onDelete?: (post: PostData) => void;
  onPin?: (postId: string, postName: string) => void;
  onPostClick?: (postId: string, postName: string) => void;
  onUserClick?: (userName: string) => void;
  onHashtagClick?: (hashtag: string) => void;
  onFollow?: (userName: string) => void;
  onUnfollow?: (userName: string) => void;
}

export function BookmarksPage({
  onBack = () => {},
  onLike,
  onRetweet,
  onReply,
  onShare,
  onEdit,
  onDelete,
  onPin,
  onPostClick,
  onUserClick,
  onHashtagClick,
  onFollow,
  onUnfollow,
}: BookmarksPageProps) {
  const theme = useTheme();
  const fetchPublish = useCachedFetchPublish();
  const {
    store,
    isLoading,
    isSavingToQdn,
    isFetchingFromQdn,
    hasUnsaved,
    unsavedLabel,
    addFolder,
    editFolder,
    removeFolder,
    moveToFolder,
    toggleBookmark,
    saveToQdn,
    fetchFromQdn,
  } = useBookmarksList();
  const [folderFilter, setFolderFilter] = useState<FolderFilter>('all');
  const [posts, setPosts] = useState<
    Record<string, PostData | false | undefined>
  >({});
  const [folderDialog, setFolderDialog] = useState<{
    mode: 'create' | 'rename';
    folderId?: string;
    name: string;
  } | null>(null);
  const [folderMenu, setFolderMenu] = useState<{
    anchor: HTMLElement;
    folderId: string;
  } | null>(null);
  const [deleteFolderId, setDeleteFolderId] = useState<string | null>(null);

  const visibleBookmarks = useMemo(() => {
    if (folderFilter === 'all') return store.bookmarks;
    if (folderFilter === 'unfiled') {
      return bookmarksInFolder(store, null);
    }
    return bookmarksInFolder(store, folderFilter);
  }, [folderFilter, store]);

  useEffect(() => {
    if (
      folderFilter !== 'all' &&
      folderFilter !== 'unfiled' &&
      !store.folders.some((folder) => folder.id === folderFilter)
    ) {
      setFolderFilter('all');
    }
  }, [folderFilter, store.folders]);

  // Swipe the bookmarks sideways for the folder beside this one, in the
  // order the folders show.
  const folderTabs = useMemo(
    () => [
      { id: 'all', label: 'All' },
      { id: 'unfiled', label: 'Unfiled' },
      ...store.folders.map((folder) => ({ id: folder.id, label: folder.name })),
    ],
    [store.folders]
  );
  const folderIndex = folderTabs.findIndex((tab) => tab.id === folderFilter);
  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  const { settle } = useTabSwipe(panel, {
    canGo: (direction) => folderTabs[folderIndex + direction] != null,
    onCommit: (direction) => {
      const tab = folderTabs[folderIndex + direction];
      if (tab) setFolderFilter(tab.id);
    },
    label: (direction) => folderTabs[folderIndex + direction]?.label,
  });

  // Another folder starts at its first bookmark and comes in from the side
  // it was swiped or tapped from; its card scrolls into view.
  const gridRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const shownFolderRef = useRef(folderFilter);
  useLayoutEffect(() => {
    settle();
    const from = folderTabs.findIndex(
      (tab) => tab.id === shownFolderRef.current
    );
    if (shownFolderRef.current === folderFilter) return;
    shownFolderRef.current = folderFilter;
    if (pageScrollTop() > 0) setPageScrollTop(0);
    if (from >= 0 && folderIndex >= 0) {
      playTabEnter(listRef.current, folderIndex - from);
    }
    const grid = gridRef.current;
    const card = grid?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!grid || !card || grid.scrollWidth <= grid.clientWidth) return;
    const gridBox = grid.getBoundingClientRect();
    const cardBox = card.getBoundingClientRect();
    if (typeof grid.scrollBy !== 'function') return;
    grid.scrollBy({
      left:
        cardBox.left + cardBox.width / 2 - (gridBox.left + gridBox.width / 2),
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }, [folderFilter, folderIndex, folderTabs, settle]);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      const updates: Record<string, PostData | false> = {};
      await Promise.all(
        visibleBookmarks.map(async (bookmark) => {
          if (posts[bookmark.id] !== undefined) return;
          try {
            const response = await fetchPublish({
              name: bookmark.postName,
              service: 'DOCUMENT',
              identifier: bookmark.postIdentifier,
            });
            if (cancelled) return;
            if (response?.hasResource && response?.resource?.data) {
              const post: PostData = {
                qortalMetadata: {
                  name: bookmark.postName,
                  identifier: bookmark.postIdentifier,
                  service: 'DOCUMENT',
                  created:
                    response.resource.qortalMetadata?.created ||
                    bookmark.createdAt,
                  updated: response.resource.qortalMetadata?.updated,
                } as PostData['qortalMetadata'],
                data: response.resource.data,
              };
              rememberAncestryNode({
                name: bookmark.postName,
                identifier: bookmark.postIdentifier,
                data: response.resource.data,
                resource: response.resource,
              });
              updates[bookmark.id] = post;
            } else {
              updates[bookmark.id] = false;
            }
          } catch {
            if (!cancelled) updates[bookmark.id] = false;
          }
        })
      );
      if (!cancelled && Object.keys(updates).length > 0) {
        setPosts((prev) => ({ ...prev, ...updates }));
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [fetchPublish, posts, visibleBookmarks]);

  const handleCreateFolder = async () => {
    if (!folderDialog) return;
    if (folderDialog.mode === 'create') {
      await addFolder(folderDialog.name);
    } else if (folderDialog.folderId) {
      await editFolder(folderDialog.folderId, folderDialog.name);
    }
    setFolderDialog(null);
  };

  const handleSaveToQdn = async () => {
    try {
      await saveToQdn();
      showSuccess('Bookmarks saved to QDN');
    } catch (error) {
      console.error('Error saving bookmarks to QDN:', error);
      showError('Could not save bookmarks to QDN');
    }
  };

  const handleFetchFromQdn = async () => {
    try {
      const remote = await fetchFromQdn();
      if (!remote) {
        showError('No bookmarks saved on QDN for this account yet');
        return;
      }
      showSuccess('Bookmarks restored from QDN');
    } catch (error) {
      console.error('Error fetching bookmarks from QDN:', error);
      showError('Could not fetch bookmarks from QDN');
    }
  };

  const folderAccent = (id: FolderFilter) =>
    id === 'all'
      ? theme.palette.primary.main
      : id === 'unfiled'
        ? UNFILED_FOLDER_ACCENT
        : bookmarkFolderAccent(id);

  const renderFolderCard = (
    id: FolderFilter,
    label: string,
    count: number,
    canManage = false
  ) => {
    const active = folderFilter === id;
    const accent = folderAccent(id);
    return (
      <FolderCard key={id}>
        <FolderBody
          type="button"
          data-testid={`bookmark-folder-${id}`}
          aria-pressed={active}
          $active={active}
          $accent={accent}
          onClick={() => setFolderFilter(id)}
        >
          <BookmarkFolderMark
            size={52}
            accent={accent}
            variant={
              id === 'all' ? 'all' : id === 'unfiled' ? 'unfiled' : 'folder'
            }
          />
          <FolderCopy>
            <Typography
              sx={{
                width: '100%',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                fontSize: 12.5,
                fontWeight: 750,
                lineHeight: 1.2,
              }}
            >
              {label}
            </Typography>
            <Typography
              sx={{
                color: 'text.secondary',
                fontSize: 11,
                fontWeight: 600,
                lineHeight: 1.2,
              }}
            >
              {count} {count === 1 ? 'post' : 'posts'}
            </Typography>
          </FolderCopy>
        </FolderBody>
        {canManage ? (
          <IconButton
            className="folder-more"
            size="small"
            aria-label={`Folder options for ${label}`}
            onClick={(event) => {
              event.stopPropagation();
              setFolderMenu({
                anchor: event.currentTarget,
                folderId: id,
              });
            }}
            sx={{
              position: 'absolute',
              right: 4,
              top: 4,
              width: 24,
              height: 24,
              bgcolor: 'background.paper',
              boxShadow: 1,
              '&:hover': { bgcolor: 'background.paper' },
            }}
          >
            <MoreHorizIcon sx={{ fontSize: 16 }} />
          </IconButton>
        ) : null}
      </FolderCard>
    );
  };

  const emptyAccent = folderAccent(folderFilter);

  return (
    <PageContainer>
      <ScrollAwayHeader header={PageHeader} data-testid="bookmarks-top-panel">
        <HeaderTop>
          <IconButton onClick={onBack} size="small" aria-label="Back">
            <ArrowBackIcon />
          </IconButton>
          <div style={{ flex: 1 }}>
            <Typography variant="h6" fontWeight={700}>
              Bookmarks
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {store.bookmarks.length} saved
            </Typography>
          </div>
          <HeaderActions>
            <SaveAction>
              <Tooltip title="Publish folders and bookmarks to QDN">
                <span>
                  <Button
                    size="small"
                    variant={hasUnsaved ? 'contained' : 'outlined'}
                    startIcon={<CloudUploadIcon />}
                    onClick={() => void handleSaveToQdn()}
                    disabled={isSavingToQdn || isFetchingFromQdn}
                  >
                    {isSavingToQdn ? 'Saving…' : 'Save to QDN'}
                  </Button>
                </span>
              </Tooltip>
              {hasUnsaved ? (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{
                    mt: 0.25,
                    fontSize: 11,
                    letterSpacing: 0.2,
                    opacity: 0.72,
                    lineHeight: 1.2,
                  }}
                >
                  {unsavedLabel}
                </Typography>
              ) : null}
            </SaveAction>
            <Tooltip title="Load the latest bookmarks saved to QDN for this account">
              <span>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<CloudDownloadIcon />}
                  onClick={() => void handleFetchFromQdn()}
                  disabled={isSavingToQdn || isFetchingFromQdn}
                >
                  {isFetchingFromQdn ? 'Fetching…' : 'Fetch from QDN'}
                </Button>
              </span>
            </Tooltip>
          </HeaderActions>
        </HeaderTop>
        <FolderGrid ref={gridRef}>
          {renderFolderCard('all', 'All', store.bookmarks.length)}
          {renderFolderCard(
            'unfiled',
            'Unfiled',
            bookmarksInFolder(store, null).length
          )}
          {store.folders.map((folder) =>
            renderFolderCard(
              folder.id,
              folder.name,
              bookmarksInFolder(store, folder.id).length,
              true
            )
          )}
          <NewFolderTile
            type="button"
            onClick={() => setFolderDialog({ mode: 'create', name: '' })}
          >
            <AddRoundedIcon sx={{ fontSize: 26 }} />
            New folder
          </NewFolderTile>
        </FolderGrid>
      </ScrollAwayHeader>

      <FolderPanel ref={setPanel} data-testid="bookmarks-folder-panel">
        <PostsContainer ref={listRef}>
          {isLoading ? (
            <LoaderItem />
          ) : visibleBookmarks.length === 0 ? (
            <EmptyState>
              <EmptyGlow $accent={emptyAccent}>
                <BookmarkFolderMark
                  size={84}
                  accent={emptyAccent}
                  variant={
                    folderFilter === 'all'
                      ? 'all'
                      : folderFilter === 'unfiled'
                        ? 'unfiled'
                        : 'folder'
                  }
                />
              </EmptyGlow>
              <Typography variant="h6" fontWeight={750} color="text.primary">
                {folderFilter === 'all'
                  ? 'No bookmarks yet'
                  : 'This folder is empty'}
              </Typography>
              <Typography variant="body2">
                {folderFilter === 'all'
                  ? 'Use the three dots on a post to save it here.'
                  : 'Use the folder icon next to the three dots to file a bookmark here.'}
              </Typography>
            </EmptyState>
          ) : (
            visibleBookmarks.map((bookmark) => (
              <BookmarkCard
                key={bookmark.id}
                bookmark={bookmark}
                post={posts[bookmark.id]}
                folders={store.folders}
                onRemove={() =>
                  toggleBookmark(bookmark.postName, bookmark.postIdentifier)
                }
                onMove={(folderId) => moveToFolder(bookmark.id, folderId)}
                onLike={onLike}
                onRetweet={onRetweet}
                onReply={onReply}
                onShare={onShare}
                onEdit={onEdit}
                onDelete={onDelete}
                onPin={onPin}
                onPostClick={onPostClick}
                onUserClick={onUserClick}
                onHashtagClick={onHashtagClick}
                onFollow={onFollow}
                onUnfollow={onUnfollow}
              />
            ))
          )}
        </PostsContainer>
      </FolderPanel>

      <Dialog
        open={!!folderDialog}
        onClose={() => setFolderDialog(null)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle sx={{ fontWeight: 800 }}>
          {folderDialog?.mode === 'rename'
            ? 'Rename folder'
            : 'Create a folder'}
        </DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label="Folder name"
            value={folderDialog?.name || ''}
            onChange={(event) =>
              setFolderDialog((current) =>
                current ? { ...current, name: event.target.value } : current
              )
            }
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void handleCreateFolder();
              }
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setFolderDialog(null)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={() => void handleCreateFolder()}
            disabled={!folderDialog?.name.trim()}
          >
            {folderDialog?.mode === 'rename' ? 'Save' : 'Create'}
          </Button>
        </DialogActions>
      </Dialog>

      <Menu
        anchorEl={folderMenu?.anchor}
        open={!!folderMenu}
        onClose={() => setFolderMenu(null)}
      >
        <MenuItem
          onClick={() => {
            const folder = store.folders.find(
              (item) => item.id === folderMenu?.folderId
            );
            if (folder) {
              setFolderDialog({
                mode: 'rename',
                folderId: folder.id,
                name: folder.name,
              });
            }
            setFolderMenu(null);
          }}
        >
          <ListItemIcon>
            <EditIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText>Rename</ListItemText>
        </MenuItem>
        <MenuItem
          onClick={() => {
            if (folderMenu) setDeleteFolderId(folderMenu.folderId);
            setFolderMenu(null);
          }}
        >
          <ListItemIcon>
            <DeleteIcon fontSize="small" color="error" />
          </ListItemIcon>
          <ListItemText>Delete folder</ListItemText>
        </MenuItem>
      </Menu>

      <ConfirmDialog
        open={!!deleteFolderId}
        title="Delete this folder?"
        message="Bookmarks in it will move back to Unfiled."
        confirmText="Delete"
        onCancel={() => setDeleteFolderId(null)}
        onConfirm={() => {
          if (deleteFolderId) void removeFolder(deleteFolderId);
          setDeleteFolderId(null);
        }}
      />
    </PageContainer>
  );
}

function BookmarkCard({
  bookmark,
  post,
  folders,
  onRemove,
  onMove,
  onLike,
  onRetweet,
  onReply,
  onShare,
  onEdit,
  onDelete,
  onPin,
  onPostClick,
  onUserClick,
  onHashtagClick,
  onFollow,
  onUnfollow,
}: {
  bookmark: Bookmark;
  post: PostData | false | undefined;
  folders: BookmarkFolder[];
  onRemove: () => void;
  onMove: (folderId: string | null) => void;
} & Omit<BookmarksPageProps, 'onBack'>) {
  return (
    <BookmarkRow>
      <div style={{ flex: 1, minWidth: 0 }}>
        {post === undefined ? (
          <LoaderItem />
        ) : post === false ? (
          <MissingPost>
            <Typography variant="body2" color="text.secondary">
              This saved post is no longer available.
            </Typography>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <BookmarkFolderPickerButton
                folders={folders}
                currentFolderId={bookmark.folderId}
                onSelect={onMove}
              />
              <Button size="small" onClick={onRemove}>
                Remove
              </Button>
            </div>
          </MissingPost>
        ) : (
          <PostWrapper
            post={post}
            onLike={onLike}
            onRetweet={onRetweet}
            onReply={onReply}
            onShare={onShare}
            onEdit={onEdit}
            onDelete={onDelete}
            onPin={onPin}
            onClick={onPostClick}
            onUserClick={onUserClick}
            onHashtagClick={onHashtagClick}
            onFollow={onFollow}
            onUnfollow={onUnfollow}
          />
        )}
      </div>
    </BookmarkRow>
  );
}
