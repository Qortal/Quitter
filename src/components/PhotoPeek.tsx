import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Box, ButtonBase, Modal, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';

export interface PhotoPeekAction {
  key: string;
  label: string;
  icon: ReactNode;
  onSelect: () => void | Promise<void>;
}

export interface PhotoPeekOrigin {
  /** Where the photo sits on the page, so it can grow out of that spot. */
  rect: { left: number; top: number; width: number; height: number };
  /** The picture's own shape, width over height. */
  aspect: number;
}

const OPEN_MS = 280;
const SIDE_GAP = 16;
const TOP_GAP = 56;
const ACTION_HEIGHT = 56;

type Box4 = { left: number; top: number; width: number; height: number };

/** The full photo, as large as fits above the actions. */
function restingBox(aspect: number, actionCount: number): Box4 {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const sheet = actionCount * ACTION_HEIGHT + 56;
  const roomWidth = Math.max(80, width - SIDE_GAP * 2);
  const roomHeight = Math.max(80, height - sheet - TOP_GAP - 24);
  const ratio = aspect > 0 ? aspect : 1;
  let boxWidth = Math.min(roomWidth, 640);
  let boxHeight = boxWidth / ratio;
  if (boxHeight > roomHeight) {
    boxHeight = roomHeight;
    boxWidth = boxHeight * ratio;
  }
  return {
    left: (width - boxWidth) / 2,
    top: TOP_GAP + (roomHeight - boxHeight) / 2,
    width: boxWidth,
    height: boxHeight,
  };
}

/**
 * A long-pressed photo lifts out of the post over a blurred page, with what
 * can be done with it listed underneath.
 */
export function PhotoPeek({
  open,
  src,
  alt = '',
  origin,
  actions,
  onClose,
  onOpenFull,
}: {
  open: boolean;
  src: string;
  alt?: string;
  origin: PhotoPeekOrigin | null;
  actions: PhotoPeekAction[];
  onClose: () => void;
  /** Tapping the lifted photo opens it full screen. */
  onOpenFull?: () => void;
}) {
  const theme = useTheme();
  const reduceMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const [box, setBox] = useState<Box4 | null>(null);

  // Paint once at the photo's spot, then grow to the middle. The second
  // frame makes sure the starting place was drawn, or nothing animates.
  useLayoutEffect(() => {
    if (!open) return;
    setMounted(true);
    setShown(false);
    setBox(origin?.rect ?? restingBox(origin?.aspect ?? 1, actions.length));
    let second = 0;
    const first = window.requestAnimationFrame(() => {
      second = window.requestAnimationFrame(() => {
        setBox(restingBox(origin?.aspect ?? 1, actions.length));
        setShown(true);
      });
    });
    return () => {
      window.cancelAnimationFrame(first);
      window.cancelAnimationFrame(second);
    };
  }, [actions.length, open, origin]);

  // Closing shrinks the photo back into the post before it goes away.
  useEffect(() => {
    if (open || !mounted) return;
    setShown(false);
    setBox(origin?.rect ?? null);
    const timer = window.setTimeout(
      () => setMounted(false),
      reduceMotion ? 0 : OPEN_MS
    );
    return () => window.clearTimeout(timer);
  }, [mounted, open, origin, reduceMotion]);

  useEffect(() => {
    if (!open) return;
    const onResize = () =>
      setBox(restingBox(origin?.aspect ?? 1, actions.length));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [actions.length, open, origin]);

  if (!mounted) return null;

  const ease = `${reduceMotion ? 0 : OPEN_MS}ms cubic-bezier(0.2, 0.9, 0.3, 1)`;
  const dark = theme.palette.mode === 'dark';

  return (
    <Modal
      open={mounted}
      onClose={onClose}
      hideBackdrop
      disableScrollLock={false}
      sx={{ zIndex: 1500 }}
    >
      <Box
        data-testid="photo-peek"
        role="dialog"
        aria-label="Photo options"
        onClick={onClose}
        sx={{ inset: 0, outline: 'none', position: 'fixed' }}
      >
        <Box
          aria-hidden
          sx={{
            backgroundColor: alpha(
              theme.palette.background.default,
              dark ? 0.55 : 0.45
            ),
            backdropFilter: 'blur(22px) saturate(1.15)',
            WebkitBackdropFilter: 'blur(22px) saturate(1.15)',
            inset: 0,
            opacity: shown ? 1 : 0,
            position: 'absolute',
            transition: `opacity ${ease}`,
          }}
        />
        {box ? (
          <Box
            component="img"
            src={src}
            alt={alt}
            draggable={false}
            data-testid="photo-peek-image"
            onClick={(event) => {
              event.stopPropagation();
              onOpenFull?.();
            }}
            sx={{
              borderRadius: shown ? '18px' : '12px',
              boxShadow: shown
                ? `0 18px 48px ${alpha('#000', dark ? 0.55 : 0.28)}`
                : 'none',
              cursor: onOpenFull ? 'zoom-in' : 'default',
              objectFit: 'cover',
              position: 'absolute',
              transition: `left ${ease}, top ${ease}, width ${ease}, height ${ease}, border-radius ${ease}, box-shadow ${ease}`,
              userSelect: 'none',
              WebkitTouchCallout: 'none',
            }}
            style={{
              height: box.height,
              left: box.left,
              top: box.top,
              width: box.width,
            }}
          />
        ) : null}
        <Box
          role="menu"
          onClick={(event) => event.stopPropagation()}
          sx={{
            backgroundColor: alpha(theme.palette.background.paper, 0.78),
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            border: `1px solid ${alpha(theme.palette.divider, 0.8)}`,
            borderRadius: '22px',
            bottom: `calc(16px + var(--torq-safe-bottom, 0px))`,
            left: '50%',
            maxWidth: 440,
            opacity: shown ? 1 : 0,
            overflow: 'hidden',
            position: 'absolute',
            transform: shown ? 'translate(-50%, 0)' : 'translate(-50%, 24px)',
            transition: `opacity ${ease}, transform ${ease}`,
            width: `calc(100% - ${SIDE_GAP * 2}px)`,
          }}
        >
          {actions.map((action, index) => (
            <ButtonBase
              key={action.key}
              role="menuitem"
              autoFocus={index === 0}
              onClick={() => void action.onSelect()}
              sx={{
                alignItems: 'center',
                borderTop: index === 0 ? 0 : '1px solid',
                borderColor: alpha(theme.palette.divider, 0.6),
                display: 'flex',
                fontFamily: 'inherit',
                gap: 2,
                height: ACTION_HEIGHT,
                justifyContent: 'flex-start',
                px: 2.5,
                width: '100%',
                '&:hover, &.Mui-focusVisible': {
                  backgroundColor: alpha(theme.palette.primary.main, 0.1),
                },
                '& svg': { color: 'primary.main', fontSize: 24 },
              }}
            >
              {action.icon}
              <Typography sx={{ fontSize: 17, fontWeight: 600 }}>
                {action.label}
              </Typography>
            </ButtonBase>
          ))}
        </Box>
      </Box>
    </Modal>
  );
}
