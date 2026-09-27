import { useEffect, useMemo, useRef, useState } from 'react';
import { styled } from '@mui/system';
import { headerFill } from '../styles/theme/theme';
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
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import BookmarkBorderIcon from '@mui/icons-material/BookmarkBorder';
import CreateNewFolderIcon from '@mui/icons-material/CreateNewFolder';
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
import { useBookmarksList } from '../hooks/useBookmarks';
import { pageScrollTop, subscribePageScroll } from '../utils/pageScroll';
import { useCachedFetchPublish } from '../hooks/useCachedFetchPublish';
import { rememberAncestryNode } from '../utils/replyAncestry';
import {
  bookmarksInFolder,
  type Bookmark,
  type BookmarkFolder,
} from '../utils/bookmarkHelpers';

const PageContainer = styled('div')(({ theme }) => ({
  width: '100%',
  maxWidth: 'var(--torq-center-max, 650px)',
  margin: '0 auto',
  minHeight: 'var(--torq-app-height)',
  position: 'relative',
  '@media (max-width: 1300px)': {
    maxWidth: '100%',
  },
}));

const PageHeader = styled('div', {
  shouldForwardProp: (prop) => prop !== '$hidden',
})<{ $hidden?: boolean }>(({ theme, $hidden }) => ({
  position: 'sticky',
  top: 0,
  background: headerFill(theme),
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  borderBottom: `1px solid ${theme.palette.divider}`,
  padding: theme.spacing(2),
  zIndex: 10,
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(1.5),
  transform: $hidden ? 'translateY(-110%)' : 'translateY(0)',
  transition: 'transform 0.22s ease',
  pointerEvents: $hidden ? 'none' : 'auto',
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

const FolderGrid = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
  gap: theme.spacing(0.75),
  '@media (max-width: 520px)': {
    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
  },
}));

const FolderCard = styled('div')({
  position: 'relative',
  minWidth: 0,
});

const FolderBody = styled('button', {
  shouldForwardProp: (prop) => prop !== '$active',
})<{ $active?: boolean }>(({ theme, $active }) => ({
  appearance: 'none',
  border: 0,
  background: 'transparent',
  padding: 0,
  width: '100%',
  cursor: 'pointer',
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  color: $active ? theme.palette.primary.main : theme.palette.text.secondary,
  transition: 'transform 0.15s ease, color 0.15s ease',
  '&:hover': {
    transform: 'translateY(-1px)',
    color: theme.palette.primary.main,
  },
}));

const FolderCopy = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 1,
  width: '100%',
  marginTop: 4,
  minWidth: 0,
  pointerEvents: 'none',
  textAlign: 'center',
});

const PostsContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(2),
  padding: theme.spacing(2, 0),
}));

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
  const [headerHidden, setHeaderHidden] = useState(false);
  const lastScrollY = useRef(0);
  const scrollTicking = useRef(false);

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

  useEffect(() => {
    lastScrollY.current = pageScrollTop();

    const updateHeaderVisibility = () => {
      const currentScrollY = pageScrollTop();
      const scrollDiff = currentScrollY - lastScrollY.current;

      if (currentScrollY <= 48) {
        setHeaderHidden(false);
      } else if (Math.abs(scrollDiff) > 6) {
        setHeaderHidden(scrollDiff > 0);
      }

      lastScrollY.current = currentScrollY;
      scrollTicking.current = false;
    };

    const handleScroll = () => {
      if (scrollTicking.current) return;
      scrollTicking.current = true;
      window.requestAnimationFrame(updateHeaderVisibility);
    };

    return subscribePageScroll(handleScroll);
  }, []);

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

  const renderFolderCard = (
    id: FolderFilter,
    label: string,
    count: number,
    canManage = false
  ) => {
    const active = folderFilter === id;
    return (
      <FolderCard key={id}>
        <FolderBody
          type="button"
          data-testid={`bookmark-folder-${id}`}
          $active={active}
          onClick={() => setFolderFilter(id)}
        >
          <BookmarkFolderMark fullWidth />
          <FolderCopy>
            <Typography
              variant="caption"
              fontWeight={800}
              sx={{
                width: '100%',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                fontSize: 10,
                lineHeight: 1.15,
                color: 'inherit',
              }}
            >
              {label}
            </Typography>
            <Typography
              variant="caption"
              sx={{
                fontWeight: 700,
                fontSize: 9,
                lineHeight: 1.1,
                opacity: 0.75,
                color: 'inherit',
              }}
            >
              {count} {count === 1 ? 'post' : 'posts'}
            </Typography>
          </FolderCopy>
        </FolderBody>
        {canManage ? (
          <IconButton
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
              right: -2,
              top: -2,
              color: 'inherit',
              padding: '1px',
            }}
          >
            <MoreHorizIcon sx={{ fontSize: 12 }} />
          </IconButton>
        ) : null}
      </FolderCard>
    );
  };

  return (
    <PageContainer>
      <PageHeader
        data-testid="bookmarks-top-panel"
        data-hidden={headerHidden ? 'true' : 'false'}
        $hidden={headerHidden}
      >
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
                  startIcon={<CloudDownloadIcon />}
                  onClick={() => void handleFetchFromQdn()}
                  disabled={isSavingToQdn || isFetchingFromQdn}
                >
                  {isFetchingFromQdn ? 'Fetching…' : 'Fetch from QDN'}
                </Button>
              </span>
            </Tooltip>
            <Button
              size="small"
              startIcon={<CreateNewFolderIcon />}
              onClick={() => setFolderDialog({ mode: 'create', name: '' })}
            >
              New folder
            </Button>
          </HeaderActions>
        </HeaderTop>
        <FolderGrid>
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
        </FolderGrid>
      </PageHeader>

      <PostsContainer>
        {isLoading ? (
          <LoaderItem />
        ) : visibleBookmarks.length === 0 ? (
          <EmptyState>
            <BookmarkBorderIcon sx={{ fontSize: 48, opacity: 0.4 }} />
            <Typography variant="h6">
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

      <Dialog
        open={!!folderDialog}
        onClose={() => setFolderDialog(null)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>
          {folderDialog?.mode === 'rename' ? 'Rename folder' : 'New folder'}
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
