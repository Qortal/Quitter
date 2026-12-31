import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Dialog,
  DialogContent,
  IconButton,
  Typography,
} from '@mui/material';
import { styled } from '@mui/system';
import CloseIcon from '@mui/icons-material/Close';
import torqMark from '../assets/images/torq-mark.webp';
import {
  DEFAULT_TORQ_HEADLINE,
  TORQ_HEADLINE_FADE_MS,
  TORQ_HEADLINE_ROTATE_MS,
  nextTorqHeadline,
} from '../utils/torqHeadlines';
import { requestHomeRefresh } from '../utils/homeFeedRefresh';
import { usePhoneLayout } from '../hooks/usePhoneLayout';
import { useDialogSwipeBack } from '../hooks/useSwipeBack';
import { useShownOnScreen } from '../hooks/useShownOnScreen';

export const TORQ_SLOGAN = DEFAULT_TORQ_HEADLINE;

const BrandRoot = styled('div')({
  display: 'flex',
  alignItems: 'center',
  minWidth: 0,
  maxWidth: '100%',
});

const LogoButton = styled('button')({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0,
  width: 36,
  height: 36,
  padding: 0,
  border: 0,
  borderRadius: 8,
  overflow: 'hidden',
  backgroundColor: 'transparent',
  cursor: 'pointer',
  color: 'inherit',
  '@media (max-width: 600px)': {
    width: 30,
    height: 30,
  },
});

const LogoImage = styled('img')({
  display: 'block',
  width: '100%',
  height: '100%',
  objectFit: 'contain',
  flexShrink: 0,
});

const SloganButton = styled('button')(({ theme }) => ({
  display: 'inline-flex',
  alignItems: 'center',
  minWidth: 0,
  flex: 1,
  margin: 0,
  marginLeft: 12,
  padding: 0,
  border: 0,
  background: 'transparent',
  cursor: 'pointer',
  overflow: 'hidden',
  color: theme.palette.text.disabled,
  font: 'inherit',
  textAlign: 'left',
  '&:hover, &:focus-visible': {
    color: theme.palette.text.secondary,
    outline: 'none',
  },
}));

const SloganText = styled('span', {
  shouldForwardProp: (prop) => prop !== '$visible',
})<{ $visible?: boolean }>(({ $visible }) => ({
  display: 'block',
  width: '100%',
  fontSize: 12,
  fontWeight: 400,
  fontStyle: 'italic',
  letterSpacing: '0.03em',
  lineHeight: 1.3,
  paddingRight: 4,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  opacity: $visible ? 0.46 : 0,
  transition: `opacity ${TORQ_HEADLINE_FADE_MS}ms ease`,
}));

const AboutPaper = styled(Box)(({ theme }) => ({
  width: '100%',
  maxWidth: 560,
  padding: theme.spacing(1, 0.5, 2),
}));

const Manifesto = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(2.25),
  color: theme.palette.text.primary,
}));

const ManifestoLogoFrame = styled('div')({
  flex: 'none',
  alignSelf: 'flex-start',
  width: 72,
  height: 72,
  marginBottom: 4,
  borderRadius: 12,
  overflow: 'hidden',
  backgroundColor: 'transparent',
});

const ManifestoTitle = styled('img')({
  display: 'block',
  width: '100%',
  height: '100%',
  maxWidth: 'none',
  objectFit: 'contain',
  objectPosition: 'left center',
});

const ManifestoBody = styled(Typography)({
  fontSize: 15,
  lineHeight: 1.7,
  letterSpacing: '0.01em',
});

const ManifestoList = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(1.25),
  paddingLeft: 2,
}));

const ManifestoPoint = styled(Typography)(({ theme }) => ({
  fontSize: 15,
  lineHeight: 1.6,
  position: 'relative',
  paddingLeft: theme.spacing(2.25),
  '&::before': {
    content: '"→"',
    position: 'absolute',
    left: 0,
    color: 'rgb(0, 212, 255)',
    fontWeight: 700,
  },
}));

const ManifestoClose = styled(Typography)(({ theme }) => ({
  marginTop: theme.spacing(1),
  fontSize: 16,
  fontWeight: 700,
  letterSpacing: '0.04em',
  lineHeight: 1.5,
}));

function AboutDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const phone = usePhoneLayout();
  // On a phone, swipe it off to the right, or in from the right edge.
  const swipeRef = useDialogSwipeBack(open && phone, onClose);
  return (
    <Dialog
      ref={swipeRef}
      open={open}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      scroll="body"
      slotProps={{
        paper: {
          sx: {
            borderRadius: '12px',
            overflow: 'hidden',
            border: '1px solid',
            borderColor: 'divider',
          },
        },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          px: 1.5,
          pt: 1,
        }}
      >
        <IconButton
          aria-label="Close"
          onClick={onClose}
          size="small"
          data-close-x="plain"
        >
          <CloseIcon />
        </IconButton>
      </Box>
      <DialogContent sx={{ pt: 0, px: 4, pb: 4 }}>
        <AboutPaper>
          <Manifesto>
            <ManifestoLogoFrame data-testid="torq-manifesto-logo">
              <ManifestoTitle
                src={torqMark}
                alt="Torq"
                width={1024}
                height={1024}
              />
            </ManifestoLogoFrame>
            <ManifestoBody>
              Every platform You have ever used was built around a center.
              Someone sits at it. They decide what rises, what sinks, what
              quietly stops existing. You called it a feed, but a feed is
              something you are given.
            </ManifestoBody>
            <ManifestoBody>
              Torque is what happens when force is applied away from the
              center. The further out you stand, the more you can turn. This is
              not a metaphor we chose to be clever. It is the physics of what a
              network becomes when no one owns the middle.
            </ManifestoBody>
            <ManifestoBody>
              Quitter showed that leaving was possible. Torq is what You build
              after You have left.
            </ManifestoBody>
            <ManifestoList>
              <ManifestoPoint>
                No algorithm deciding who deserves to be read.
              </ManifestoPoint>
              <ManifestoPoint>
                No account to suspend, because there is no one holding the
                switch.
              </ManifestoPoint>
              <ManifestoPoint>
                No archive that can be deleted, because it lives on every node
                that chose to carry it.
              </ManifestoPoint>
            </ManifestoList>
            <ManifestoBody>
              What You post here is not stored — it is witnessed. It sits on
              QDN with everyone else&apos;s words, kept alive by people who
              will never know your name. That is not a feature. That is what
              solidarity looks like when you write it into a protocol.
            </ManifestoBody>
            <ManifestoBody>
              The old platforms sold Your attention and called it connection.
              Torq asks nothing from You, offers no reach to buy, and promises
              only this: what You say stays said.
            </ManifestoBody>
            <ManifestoClose>
              Force, applied off-center.
              <br />
              Unmutable.
            </ManifestoClose>
          </Manifesto>
        </AboutPaper>
      </DialogContent>
    </Dialog>
  );
}

interface TorqBrandMarkProps {
  /**
   * Shown instead of the logo and slogan, such as the Revs row, which then
   * has the whole width.
   */
  lead?: ReactNode;
}

export function TorqBrandMark({ lead }: TorqBrandMarkProps = {}) {
  const navigate = useNavigate();
  const [aboutOpen, setAboutOpen] = useState(false);
  const [headline, setHeadline] = useState(DEFAULT_TORQ_HEADLINE);
  const [sloganVisible, setSloganVisible] = useState(true);
  const [brandNode, setBrandNode] = useState<HTMLElement | null>(null);
  // Not while Torq is hidden, nor under another page or in a hidden Hub tab.
  const onScreen = useShownOnScreen(brandNode);

  const showSlogan = !lead;

  useEffect(() => {
    if (aboutOpen || !showSlogan || !onScreen) return;
    let fadeTimer = 0;
    const cycle = window.setInterval(() => {
      setSloganVisible(false);
      fadeTimer = window.setTimeout(() => {
        setHeadline((current) => nextTorqHeadline(current));
        setSloganVisible(true);
      }, TORQ_HEADLINE_FADE_MS);
    }, TORQ_HEADLINE_ROTATE_MS);
    return () => {
      window.clearInterval(cycle);
      window.clearTimeout(fadeTimer);
    };
  }, [aboutOpen, onScreen, showSlogan]);

  const goHome = () => {
    requestHomeRefresh();
    navigate('/');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      <BrandRoot ref={setBrandNode} data-testid="torq-brand">
        {lead ?? (
          <LogoButton type="button" aria-label="Torq home" onClick={goHome}>
            <LogoImage src={torqMark} alt="Torq" width={1024} height={1024} />
          </LogoButton>
        )}
        {showSlogan && (
          <SloganButton
            type="button"
            aria-label={headline}
            onClick={(event) => {
              event.stopPropagation();
              setAboutOpen(true);
            }}
          >
            <SloganText $visible={sloganVisible}>{headline}</SloganText>
          </SloganButton>
        )}
      </BrandRoot>
      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </>
  );
}
