import type { MouseEvent, PointerEvent } from 'react';
import { IconButton, Tooltip } from '@mui/material';
import { styled } from '@mui/system';
import { primarySoft } from '../styles/theme/theme';
import FormatBoldIcon from '@mui/icons-material/FormatBold';
import FormatItalicIcon from '@mui/icons-material/FormatItalic';
import FormatUnderlinedIcon from '@mui/icons-material/FormatUnderlined';
import FormatListBulletedIcon from '@mui/icons-material/FormatListBulleted';
import FormatListNumberedIcon from '@mui/icons-material/FormatListNumbered';

export type FormatCommand = 'bold' | 'italic' | 'underline';
export type ListCommand = 'disc' | 'dash' | 'ol';

type FormatToolbarProps = {
  active: {
    bold: boolean;
    italic: boolean;
    underline: boolean;
    disc: boolean;
    dash: boolean;
    ol: boolean;
  };
  onFormat: (command: FormatCommand) => void;
  onList: (command: ListCommand) => void;
};

const Bar = styled('div')(({ theme }) => ({
  display: 'inline-flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  width: 'fit-content',
  maxWidth: '100%',
  gap: 4,
  marginTop: theme.spacing(0.5),
  padding: theme.spacing(0.5),
  borderRadius: 12,
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.04)'
      : 'rgba(0, 0, 0, 0.03)',
  border: `1px solid ${theme.palette.divider}`,
}));

const FormatButton = styled(IconButton, {
  shouldForwardProp: (prop) => prop !== '$on',
})<{ $on?: boolean }>(({ theme, $on }) => ({
  width: 40,
  height: 40,
  borderRadius: 10,
  color: $on ? theme.palette.primary.main : theme.palette.text.secondary,
  backgroundColor: $on ? primarySoft(theme) : 'transparent',
  '@media (max-width: 1000px)': {
    width: 44,
    height: 44,
  },
}));

const DashMark = styled('span')({
  fontSize: 18,
  fontWeight: 700,
  lineHeight: 1,
  width: 20,
  textAlign: 'center',
});

const shortcutMod =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
    ? '⌘'
    : 'Ctrl+';

export function FormatToolbar({ active, onFormat, onList }: FormatToolbarProps) {
  const keepSelection = (event: MouseEvent | PointerEvent) => {
    event.preventDefault();
  };

  return (
    <Bar role="toolbar" aria-label="Text formatting">
      <Tooltip title={`Bold (${shortcutMod}B)`}>
        <FormatButton
          $on={active.bold}
          aria-label="Bold"
          aria-keyshortcuts="Control+B Meta+B"
          aria-pressed={active.bold}
          onMouseDown={keepSelection}
          onClick={() => onFormat('bold')}
        >
          <FormatBoldIcon />
        </FormatButton>
      </Tooltip>
      <Tooltip title={`Italic (${shortcutMod}I)`}>
        <FormatButton
          $on={active.italic}
          aria-label="Italic"
          aria-keyshortcuts="Control+I Meta+I"
          aria-pressed={active.italic}
          onMouseDown={keepSelection}
          onClick={() => onFormat('italic')}
        >
          <FormatItalicIcon />
        </FormatButton>
      </Tooltip>
      <Tooltip title={`Underline (${shortcutMod}U)`}>
        <FormatButton
          $on={active.underline}
          aria-label="Underline"
          aria-keyshortcuts="Control+U Meta+U"
          aria-pressed={active.underline}
          onMouseDown={keepSelection}
          onClick={() => onFormat('underline')}
        >
          <FormatUnderlinedIcon />
        </FormatButton>
      </Tooltip>
      <Tooltip title={`Bullet list (${shortcutMod}Shift+8)`}>
        <FormatButton
          $on={active.disc}
          aria-label="Bullet list"
          aria-keyshortcuts="Control+Shift+8 Meta+Shift+8"
          aria-pressed={active.disc}
          onMouseDown={keepSelection}
          onClick={() => onList('disc')}
        >
          <FormatListBulletedIcon />
        </FormatButton>
      </Tooltip>
      <Tooltip title={`Dash list (${shortcutMod}Shift+-)`}>
        <FormatButton
          $on={active.dash}
          aria-label="Dash list"
          aria-keyshortcuts="Control+Shift+Minus Meta+Shift+Minus"
          aria-pressed={active.dash}
          onMouseDown={keepSelection}
          onClick={() => onList('dash')}
        >
          <DashMark>–</DashMark>
        </FormatButton>
      </Tooltip>
      <Tooltip title={`Numbered list (${shortcutMod}Shift+7)`}>
        <FormatButton
          $on={active.ol}
          aria-label="Numbered list"
          aria-keyshortcuts="Control+Shift+7 Meta+Shift+7"
          aria-pressed={active.ol}
          onMouseDown={keepSelection}
          onClick={() => onList('ol')}
        >
          <FormatListNumberedIcon />
        </FormatButton>
      </Tooltip>
    </Bar>
  );
}
