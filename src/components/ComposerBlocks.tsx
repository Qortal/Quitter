import { useRef, useState, type ReactNode } from 'react';
import { Box, IconButton } from '@mui/material';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';

/** The drag's own type: the text fields and photo tiles take no drop of it. */
export const COMPOSER_BLOCK_DRAG_TYPE = 'application/x-torq-block';

export interface ComposerBlockItem {
  key: string;
  /** What the arrows move, as in "Move photos up". */
  label: string;
  content: ReactNode;
  /**
   * What stays in place under it when blocks move: text between cards. It
   * needs a key of its own, as it is moved, not made again, when they move.
   */
  below?: ReactNode;
  testId?: string;
  handleTestId?: string;
}

/**
 * Everything under a post's text in the composer: link cards, photos, GIFs,
 * the video, audio, files, the poll and a quoted post. With two or more,
 * each has a handle to drag it by on a computer and arrows, the only way to
 * move one on a touch screen.
 */
export function ComposerBlocks({
  blocks,
  leading,
  onMove,
}: {
  blocks: ComposerBlockItem[];
  /** A keyed field to show above every block. */
  leading?: ReactNode;
  onMove: (from: number, to: number) => void;
}) {
  const [dragged, setDragged] = useState<string | null>(null);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const frames = useRef(new Map<string, HTMLElement>());
  const canMove = blocks.length > 1;
  const keys = blocks.map((block) => block.key);

  const endDrag = () => {
    setDragged(null);
    setDropOn(null);
  };

  return (
    <>
      {[
        leading,
        ...blocks.flatMap((block, index) => [
          <Box
            key={block.key}
            data-testid={block.testId || 'composer-block'}
            data-composer-block={block.key}
            ref={(element: HTMLElement | null) => {
              if (element) frames.current.set(block.key, element);
              else frames.current.delete(block.key);
            }}
            // Only while a block is dragged, so a photo's drag isn't taken here.
            onDragOver={(event) => {
              if (!dragged) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              setDropOn(block.key);
            }}
            onDrop={(event) => {
              if (!dragged) return;
              event.preventDefault();
              event.stopPropagation();
              onMove(keys.indexOf(dragged), index);
              endDrag();
            }}
            sx={{
              borderRadius: 2,
              mt: canMove ? 2 : 0,
              '@media (pointer: coarse)': { mt: canMove ? 3 : 0 },
              opacity: dragged === block.key ? 0.5 : 1,
              outline: (theme) =>
                dropOn === block.key && dragged !== block.key
                  ? `2px solid ${theme.palette.primary.main}`
                  : 'none',
              outlineOffset: 2,
              position: 'relative',
            }}
          >
            {canMove ? (
              <Box
                data-composer-block-controls=""
                sx={{
                  alignItems: 'center',
                  bgcolor: 'background.paper',
                  border: 1,
                  borderColor: 'divider',
                  borderRadius: 999,
                  boxShadow: 1,
                  display: 'flex',
                  left: 10,
                  position: 'absolute',
                  // Above the block's top edge, off what the block shows.
                  top: -14,
                  zIndex: 3,
                  '& .MuiIconButton-root': { p: '2px' },
                  // Big enough for a finger, where the arrows are the only way.
                  '@media (pointer: coarse)': {
                    top: -24,
                    '& .MuiIconButton-root': { p: '7px' },
                  },
                }}
              >
                <Box
                  aria-hidden
                  draggable
                  data-testid={block.handleTestId || 'composer-block-handle'}
                  title="Drag to rearrange"
                  onDragStart={(event) => {
                    event.stopPropagation();
                    setDragged(block.key);
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData(
                      COMPOSER_BLOCK_DRAG_TYPE,
                      block.key
                    );
                    const frame = frames.current.get(block.key);
                    if (frame) event.dataTransfer.setDragImage(frame, 24, 12);
                  }}
                  onDragEnd={endDrag}
                  sx={{
                    color: 'text.secondary',
                    cursor: 'grab',
                    display: 'flex',
                    pl: 0.25,
                    '&:active': { cursor: 'grabbing' },
                    // Touch screens don't start this kind of drag.
                    '@media (pointer: coarse)': { display: 'none' },
                  }}
                >
                  <DragIndicatorIcon sx={{ fontSize: 18 }} />
                </Box>
                <IconButton
                  size="small"
                  aria-label={`Move ${block.label} up`}
                  disabled={index === 0}
                  // Keeps the phone keyboard up while blocks are moved.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => onMove(index, index - 1)}
                >
                  <KeyboardArrowUpIcon sx={{ fontSize: 18 }} />
                </IconButton>
                <IconButton
                  size="small"
                  aria-label={`Move ${block.label} down`}
                  disabled={index === blocks.length - 1}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => onMove(index, index + 1)}
                >
                  <KeyboardArrowDownIcon sx={{ fontSize: 18 }} />
                </IconButton>
              </Box>
            ) : null}
            {block.content}
          </Box>,
          block.below,
        ]),
      ]}
    </>
  );
}
