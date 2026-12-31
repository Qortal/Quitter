import {
  forwardRef,
  useEffect,
  useState,
  type ReactElement,
  type Ref,
} from 'react';
import {
  Button,
  Dialog,
  Slide,
  Typography,
  useMediaQuery,
} from '@mui/material';
import type { TransitionProps } from '@mui/material/transitions';
import { keyframes, styled } from '@mui/system';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import DynamicFeedIcon from '@mui/icons-material/DynamicFeed';
import { useAtom, useSetAtom } from 'jotai';
import { showSuccess } from 'qapp-core';
import { composeSeedAtom } from '../../state/global/composeSeed';
import { revShareOfferAtom } from '../../state/global/revShareOffer';
import { revPostOfferAtom } from '../../state/global/settings';
import { REV_GOLD, REV_GOLD_DARK, REV_GOLD_LIGHT } from '../../styles/revRing';
import { REV_EASE_OUT, REV_SPRING } from '../../utils/revMotion';
import { REV_GOLD_FRAME } from './RevPosterFace';

/** The editor slides away first, so the two don't cross. */
export const REV_SHARE_OFFER_DELAY_MS = 450;

const rise = keyframes({
  from: { opacity: 0, transform: 'translateY(12px) scale(0.92)' },
  to: { opacity: 1, transform: 'none' },
});

const pop = keyframes({
  from: { transform: 'scale(0.4)', opacity: 0 },
  to: { transform: 'scale(1)', opacity: 1 },
});

const SlideUp = forwardRef(function SlideUp(
  props: TransitionProps & { children: ReactElement },
  ref: Ref<unknown>
) {
  return <Slide direction="up" ref={ref} {...props} />;
});

const Header = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  padding: '18px 20px 6px',
});

const Badge = styled('div')({
  flexShrink: 0,
  width: 42,
  height: 42,
  borderRadius: '50%',
  display: 'grid',
  placeItems: 'center',
  color: '#2b1f06',
  background: `linear-gradient(135deg, ${REV_GOLD_LIGHT}, ${REV_GOLD} 60%, #c39a48)`,
  boxShadow: `0 6px 16px rgba(212, 172, 79, 0.4), inset 0 0 0 2px ${REV_GOLD_DARK}33`,
  animation: `${pop} 0.42s ${REV_SPRING} both`,
  '& svg': { fontSize: 26 },
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

const Wall = styled('ul')({
  listStyle: 'none',
  display: 'flex',
  gap: 10,
  margin: 0,
  padding: '12px 20px 6px',
  overflowX: 'auto',
  scrollbarWidth: 'none',
  '&::-webkit-scrollbar': { display: 'none' },
});

const Tile = styled('li')({
  position: 'relative',
  flex: '0 0 auto',
  width: 58,
  aspectRatio: '9 / 16',
  borderRadius: 10,
  padding: 2,
  background: REV_GOLD_FRAME,
  boxShadow: '0 6px 14px rgba(0, 0, 0, 0.25)',
  animation: `${rise} 0.34s ${REV_EASE_OUT} both`,
  // Dark until its poster shows.
  '&::before': {
    content: '""',
    position: 'absolute',
    inset: 2,
    borderRadius: 8,
    backgroundColor: '#1c1810',
  },
  '& img': {
    position: 'relative',
    display: 'block',
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    borderRadius: 8,
  },
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

const Place = styled('span')({
  position: 'absolute',
  left: 4,
  top: 4,
  minWidth: 16,
  height: 16,
  padding: '0 4px',
  boxSizing: 'border-box',
  borderRadius: 999,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: '#2b1f06',
  fontSize: 10,
  fontWeight: 850,
  background: `linear-gradient(135deg, ${REV_GOLD_LIGHT}, ${REV_GOLD})`,
});

const Actions = styled('div')({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'flex-end',
  gap: 8,
  padding: '14px 20px 4px',
});

const Footnote = styled('div')({
  display: 'flex',
  justifyContent: 'center',
  padding: '0 20px max(10px, env(safe-area-inset-bottom))',
});

const ShareButton = styled(Button)({
  borderRadius: 999,
  padding: '7px 18px',
  color: '#2b1f06',
  fontWeight: 800,
  textTransform: 'none',
  background: `linear-gradient(135deg, ${REV_GOLD_LIGHT}, ${REV_GOLD} 60%, #c39a48)`,
  boxShadow: '0 4px 14px rgba(212, 172, 79, 0.35)',
  '&:hover': {
    background: `linear-gradient(135deg, ${REV_GOLD_LIGHT}, ${REV_GOLD} 60%, #c39a48)`,
    filter: 'brightness(1.06)',
  },
});

/**
 * Asks, once your Revs are posted, whether to share them to the feed too as
 * one Rev post. Share opens the composer with them, where any can be left
 * out. "Don't offer again" turns the offer off; Settings turns it back on.
 */
export function RevShareOffer() {
  const [offer, setOffer] = useAtom(revShareOfferAtom);
  const setComposeSeed = useSetAtom(composeSeedAtom);
  const setOfferOn = useSetAtom(revPostOfferAtom);
  const phone = useMediaQuery('(max-width:600px)');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!offer) return;
    const timer = window.setTimeout(
      () => setOpen(true),
      REV_SHARE_OFFER_DELAY_MS
    );
    return () => window.clearTimeout(timer);
  }, [offer]);

  // The posters were the editor's; they go with the offer.
  useEffect(
    () => () => offer?.posters.forEach((url) => URL.revokeObjectURL(url)),
    [offer]
  );

  if (!offer || !offer.items.length) return null;
  const count = offer.items.length;
  const several = count > 1;

  const share = () => {
    setOpen(false);
    setComposeSeed({ revs: offer.items });
  };
  const stopOffering = () => {
    setOpen(false);
    setOfferOn(false);
    showSuccess('Turned off. Turn it back on in Settings.');
  };

  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      fullWidth
      maxWidth="xs"
      slots={phone ? { transition: SlideUp } : undefined}
      slotProps={{ transition: { onExited: () => setOffer(null) } }}
      aria-labelledby="rev-share-offer-title"
      data-testid="rev-share-offer"
      sx={
        phone
          ? {
              '& .MuiDialog-container': { alignItems: 'flex-end' },
              '& .MuiDialog-paper': {
                m: 0,
                width: '100%',
                maxWidth: '100%',
                borderRadius: '22px 22px 0 0',
              },
            }
          : { '& .MuiDialog-paper': { borderRadius: '20px' } }
      }
    >
      <Header>
        <Badge aria-hidden>
          <CheckRoundedIcon />
        </Badge>
        <div style={{ minWidth: 0 }}>
          <Typography
            id="rev-share-offer-title"
            sx={{ fontSize: 18, fontWeight: 800, lineHeight: 1.2 }}
          >
            {several ? `Your ${count} Revs are posted` : 'Your Rev is posted'}
          </Typography>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ mt: 0.25, lineHeight: 1.35 }}
          >
            {several
              ? 'Share them to your feed too, as one Rev post with their photos and videos?'
              : 'Share it to your feed too, as a Rev post with its photo or video?'}
          </Typography>
        </div>
      </Header>
      <Wall aria-label={several ? 'Your Revs' : 'Your Rev'}>
        {offer.items.map((item, index) => (
          <Tile
            key={item.identifier}
            style={{ animationDelay: `${Math.min(index, 9) * 45}ms` }}
          >
            {offer.posters[index] ? (
              <img src={offer.posters[index]} alt="" draggable={false} />
            ) : null}
            {several ? <Place aria-hidden>{index + 1}</Place> : null}
          </Tile>
        ))}
      </Wall>
      <Actions>
        <Button onClick={() => setOpen(false)} sx={{ textTransform: 'none' }}>
          Not now
        </Button>
        <ShareButton
          variant="contained"
          disableElevation
          startIcon={<DynamicFeedIcon />}
          onClick={share}
        >
          Share to feed
        </ShareButton>
      </Actions>
      <Footnote>
        <Button
          size="small"
          color="inherit"
          onClick={stopOffering}
          sx={{
            color: 'text.secondary',
            textTransform: 'none',
            fontSize: 12.5,
          }}
        >
          Don&apos;t offer again
        </Button>
      </Footnote>
    </Dialog>
  );
}
