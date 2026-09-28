import { useState } from 'react';
import {
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
} from '@mui/material';
import DriveFileMoveIcon from '@mui/icons-material/DriveFileMove';
import CheckIcon from '@mui/icons-material/Check';
import { BookmarkFolderMark } from './BookmarkFolderMark';
import {
  UNFILED_FOLDER_ACCENT,
  bookmarkFolderAccent,
  type BookmarkFolder,
} from '../utils/bookmarkHelpers';

interface BookmarkFolderPickerButtonProps {
  folders: BookmarkFolder[];
  currentFolderId: string | null;
  onSelect: (folderId: string | null) => void;
  disabled?: boolean;
}

export function BookmarkFolderPickerButton({
  folders,
  currentFolderId,
  onSelect,
  disabled = false,
}: BookmarkFolderPickerButtonProps) {
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const open = Boolean(anchorEl);

  return (
    <>
      <IconButton
        size="small"
        disabled={disabled}
        aria-label="Move to folder"
        aria-haspopup="true"
        aria-expanded={open ? 'true' : undefined}
        onClick={(event) => {
          event.stopPropagation();
          setAnchorEl(event.currentTarget);
        }}
      >
        <DriveFileMoveIcon fontSize="small" />
      </IconButton>
      <Menu
        anchorEl={anchorEl}
        open={open}
        onClose={(event) => {
          if (event && typeof event === 'object' && 'stopPropagation' in event) {
            (event as { stopPropagation?: () => void }).stopPropagation?.();
          }
          setAnchorEl(null);
        }}
        onClick={(event) => event.stopPropagation()}
        transformOrigin={{ horizontal: 'right', vertical: 'top' }}
        anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
      >
        <MenuItem
          selected={currentFolderId === null}
          onClick={() => {
            onSelect(null);
            setAnchorEl(null);
          }}
        >
          <ListItemIcon>
            {currentFolderId === null ? (
              <CheckIcon fontSize="small" />
            ) : (
              <BookmarkFolderMark
                size={20}
                accent={UNFILED_FOLDER_ACCENT}
                variant="unfiled"
              />
            )}
          </ListItemIcon>
          <ListItemText>Unfiled</ListItemText>
        </MenuItem>
        {folders.map((folder) => (
          <MenuItem
            key={folder.id}
            selected={currentFolderId === folder.id}
            onClick={() => {
              onSelect(folder.id);
              setAnchorEl(null);
            }}
          >
            <ListItemIcon>
              {currentFolderId === folder.id ? (
                <CheckIcon fontSize="small" />
              ) : (
                <BookmarkFolderMark
                  size={20}
                  accent={bookmarkFolderAccent(folder.id)}
                />
              )}
            </ListItemIcon>
            <ListItemText>{folder.name}</ListItemText>
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
