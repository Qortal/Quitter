import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  Button,
  Dialog,
  IconButton,
  Tab,
  Tabs,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { alpha, styled } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import LinkRoundedIcon from '@mui/icons-material/LinkRounded';
import SmartToyOutlinedIcon from '@mui/icons-material/SmartToyOutlined';
import { showSuccess } from 'qapp-core';
import { usePhoneLayout } from '../../hooks/usePhoneLayout';
import { useDialogSwipeBack } from '../../hooks/useSwipeBack';
import { copyToClipboard } from '../../utils/clipboard';
import { showFailure } from '../../utils/showFailure';
import { TORQ_STANDARD_LINK } from '../../utils/torqStandardLink';
import { CodeBlock, MarkdownDoc } from './MarkdownDoc';
import {
  STANDARD_CODE,
  STANDARD_PAGES,
  agentBrief,
  fileAsMarkdown,
} from './standardDocs';

const CODE_TAB = STANDARD_PAGES.length;
const TABS = [...STANDARD_PAGES.map((page) => page.label), 'Code'];
const FILES = [...STANDARD_PAGES, ...STANDARD_CODE].map((file) => file.file);

const CODE_NOTES: Record<string, string> = {
  'torq-standard-comments.mjs':
    'Subjects, keys, identifiers, descriptions, bodies and the thread tree. A plain ES module for browsers and Node 18+.',
  'torq-standard-embeds.mjs':
    'Links, manifests, route matching and cards. It imports the comments helpers, so keep both files side by side.',
};

const Header = styled('div')(({ theme }) => ({
  alignItems: 'center',
  backgroundColor: alpha(theme.palette.background.paper, 0.92),
  display: 'flex',
  flexShrink: 0,
  gap: theme.spacing(1.5),
  padding: theme.spacing(1.5, 1, 0.5, 2.5),
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(1.25, 0.5, 0.25, 1.5),
  },
}));

const Bar = styled('div')(({ theme }) => ({
  alignItems: 'center',
  borderBottom: `1px solid ${theme.palette.divider}`,
  display: 'flex',
  flexShrink: 0,
  flexWrap: 'wrap',
  gap: theme.spacing(1),
  padding: theme.spacing(1, 2.5),
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(1, 1.5),
  },
}));

const Body = styled('div')(({ theme }) => ({
  flex: '1 1 auto',
  minHeight: 0,
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  // It scrolls up and down; a sideways swipe closes the window on a phone.
  touchAction: 'pan-y pinch-zoom',
  padding: theme.spacing(2.5, 3, 4),
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(2, 1.75, 3),
  },
}));

async function copyText(text: string, done: string) {
  try {
    await copyToClipboard(text);
    showSuccess(done);
  } catch (error) {
    showFailure(error, "Couldn't copy it. Try again.", 'Copy');
  }
}

function CodeFiles() {
  return (
    <div>
      <Typography sx={{ fontSize: 15, lineHeight: 1.6, mb: 2 }}>
        Copy both files into your app as they are. Torq runs the same code, and
        the test vectors in the Comments page check that yours gives the same
        keys.
      </Typography>
      {STANDARD_CODE.map((file) => (
        <Box key={file.file} component="section" sx={{ mb: 3 }}>
          <Typography
            component="h3"
            sx={{ fontFamily: 'monospace', fontSize: 15, fontWeight: 700 }}
          >
            {file.file}
          </Typography>
          <Typography
            sx={{ color: 'text.secondary', fontSize: 14, lineHeight: 1.5 }}
          >
            {CODE_NOTES[file.file]}
          </Typography>
          <CodeBlock code={file.text.trimEnd()} label={`Copy ${file.file}`} />
        </Box>
      ))}
    </div>
  );
}

/**
 * The Torq Standard for builders: how a Q-App or a Qortal website makes its
 * comments and links work with Torq, drawn from the pages in docs/, with one
 * button that copies all of it for agents.
 */
export function TorqStandardDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const fullScreen = useMediaQuery('(max-width:600px)');
  const phone = usePhoneLayout();
  // On a phone, swipe it off to the right, or in from the right edge.
  const swipeRef = useDialogSwipeBack(open && phone, onClose);
  const [tab, setTab] = useState(0);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bodyRef.current?.scrollTo?.({ top: 0 });
  }, [tab]);

  const openFile = useCallback((file: string) => {
    const page = STANDARD_PAGES.findIndex((p) => p.file === file);
    setTab(page >= 0 ? page : CODE_TAB);
  }, []);

  const page = STANDARD_PAGES[tab];
  const copyPage = () =>
    void copyText(
      page
        ? fileAsMarkdown(page)
        : STANDARD_CODE.map(
            (file) => `File: ${file.file}\n\n${fileAsMarkdown(file)}`
          ).join('\n\n---\n\n'),
      page ? `${page.label} page copied` : 'Code copied'
    );

  return (
    <Dialog
      ref={swipeRef}
      open={open}
      onClose={onClose}
      fullWidth
      fullScreen={fullScreen}
      maxWidth="md"
      aria-labelledby="torq-standard-title"
      slotProps={{
        paper: {
          sx: {
            borderRadius: fullScreen ? 0 : 3,
            display: 'flex',
            flexDirection: 'column',
            height: fullScreen ? '100%' : 'calc(100% - 64px)',
            maxHeight: fullScreen ? '100%' : 'calc(100% - 32px)',
            overflow: 'hidden',
          },
        },
      }}
    >
      <Header>
        <Box sx={{ flex: 1, minWidth: 0 }} id="torq-standard-title">
          <Typography sx={{ fontSize: 20, fontWeight: 800, lineHeight: 1.2 }}>
            Torq Standard
          </Typography>
          <Typography variant="body2" color="text.secondary">
            For Q-App and website builders, and their agents
          </Typography>
        </Box>
        <IconButton
          aria-label="Copy link to the Torq Standard"
          title="Copy link"
          onClick={() =>
            void copyText(
              TORQ_STANDARD_LINK,
              'Link copied. In a post, it shows as a card.'
            )
          }
        >
          <LinkRoundedIcon />
        </IconButton>
        <IconButton
          aria-label="Close Torq Standard"
          onClick={onClose}
          data-close-x="plain"
        >
          <CloseIcon />
        </IconButton>
      </Header>
      <Box sx={{ flexShrink: 0, px: { xs: 0.5, sm: 1.5 } }}>
        <Tabs
          value={tab}
          onChange={(_, value: number) => setTab(value)}
          variant="scrollable"
          scrollButtons={false}
          aria-label="Torq Standard pages"
        >
          {TABS.map((label, index) => (
            <Tab
              key={label}
              label={label}
              id={`torq-standard-tab-${index}`}
              aria-controls="torq-standard-panel"
              sx={{
                fontWeight: 700,
                minWidth: 0,
                px: 1.5,
                textTransform: 'none',
              }}
            />
          ))}
        </Tabs>
      </Box>
      <Bar>
        <Button
          variant="contained"
          disableElevation
          startIcon={<SmartToyOutlinedIcon />}
          onClick={() => void copyText(agentBrief(), 'Copied for agents')}
          sx={{ borderRadius: 999, fontWeight: 700, textTransform: 'none' }}
        >
          Copy for agents
        </Button>
        <Button
          variant="text"
          startIcon={<ContentCopyRoundedIcon />}
          onClick={copyPage}
          sx={{ borderRadius: 999, fontWeight: 700, textTransform: 'none' }}
        >
          Copy page
        </Button>
      </Bar>
      <Body
        ref={bodyRef}
        role="tabpanel"
        id="torq-standard-panel"
        aria-labelledby={`torq-standard-tab-${tab}`}
        data-testid="torq-standard-page"
      >
        {page ? (
          <MarkdownDoc source={page.text} onOpenFile={openFile} files={FILES} />
        ) : (
          <CodeFiles />
        )}
      </Body>
    </Dialog>
  );
}
