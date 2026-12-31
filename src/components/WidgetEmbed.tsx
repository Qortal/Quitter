import { useEffect, useState } from 'react';
import { Box, Button, Skeleton, Typography, useTheme } from '@mui/material';
import WidgetsRoundedIcon from '@mui/icons-material/WidgetsRounded';
import AddHomeRoundedIcon from '@mui/icons-material/AddHomeRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import { showError } from 'qapp-core';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import { EmbedDismissButton } from './EmbedDismissButton';
import {
  fetchWidgetDetails,
  openWidgetPage,
  type WidgetDetails,
} from '../utils/appMentions';

declare const qortalRequest: (params: {
  action: string;
  qortalLink?: string;
}) => Promise<unknown>;

const WIDGET_ACCENT = '#9b6bff';

async function openLink(qortalLink: string) {
  await qortalRequest({ action: 'OPEN_NEW_TAB', qortalLink });
}

/**
 * A Home widget linked in a post: what it is, Open to try it in a tab, and
 * Add to Home, which opens its page in Hub's library where the reader adds
 * it. A Q-App can't put a widget on Home itself; Hub keeps that list, and a
 * link only ever shows the page. A Hub that can't open widget pages from a
 * link yet opens the widget instead.
 */
export function WidgetCard({
  url,
  name,
  identifier,
  onDismiss,
}: {
  url: string;
  name: string;
  identifier: string;
  onDismiss?: (url: string) => void;
}) {
  const theme = useTheme();
  const [details, setDetails] = useState<WidgetDetails | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    void fetchWidgetDetails(name, identifier).then((found) => {
      if (!live) return;
      setDetails(found);
      setLoading(false);
    });
    return () => {
      live = false;
    };
  }, [identifier, name]);

  const title = details?.title || name;
  const retired = Boolean(details && !details.isWidget);

  const open = async (event: React.MouseEvent) => {
    event.stopPropagation();
    try {
      await openLink(url);
    } catch (error) {
      console.error('Failed to open widget:', error);
      showError("Couldn't open this widget. Try again.");
    }
  };

  const addToHome = async (event: React.MouseEvent) => {
    event.stopPropagation();
    try {
      await openWidgetPage(name, identifier, url);
    } catch (error) {
      console.error('Failed to open widget:', error);
      showError("Couldn't open this widget. Try again.");
    }
  };

  const stop = (event: React.SyntheticEvent) => event.stopPropagation();

  return (
    <Box
      data-post-control=""
      data-qortal-widget-embed=""
      onPointerDown={stop}
      onMouseDown={stop}
      onClick={stop}
      sx={{
        bgcolor: 'background.paper',
        border: '1px solid',
        borderColor: 'divider',
        borderLeft: `3px solid ${WIDGET_ACCENT}`,
        borderRadius: '12px',
        boxShadow:
          theme.palette.mode === 'dark'
            ? '0 6px 15px rgba(0,0,0,0.18)'
            : '0 4px 12px rgba(0,0,0,0.08)',
        mt: 1,
        overflow: 'hidden',
        position: 'relative',
        pr: onDismiss ? 4.5 : undefined,
        width: 'min(520px, 100%)',
      }}
    >
      {onDismiss ? (
        <EmbedDismissButton onDismiss={() => onDismiss(url)} />
      ) : null}
      <Box
        sx={{
          alignItems: 'center',
          color: 'text.secondary',
          display: 'flex',
          fontSize: 11,
          fontWeight: 800,
          gap: 0.75,
          letterSpacing: '0.08em',
          px: { xs: 1.25, sm: 1.5 },
          py: 1,
          textTransform: 'uppercase',
        }}
      >
        <WidgetsRoundedIcon sx={{ color: WIDGET_ACCENT, fontSize: 15 }} />
        Widget
      </Box>

      <Box
        sx={{
          alignItems: 'center',
          display: 'flex',
          gap: { xs: 1, sm: 1.5 },
          minWidth: 0,
          px: { xs: 1.25, sm: 1.5 },
        }}
      >
        <QortalAvatar
          name={name}
          alt={`${title} icon`}
          variant="rounded"
          revRing={false}
          sx={{
            bgcolor: 'action.hover',
            borderRadius: '14px',
            flexShrink: 0,
            fontSize: 22,
            fontWeight: 800,
            height: { xs: 56, sm: 64 },
            width: { xs: 56, sm: 64 },
          }}
        >
          {name[0]?.toUpperCase()}
        </QortalAvatar>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          {loading ? (
            <>
              <Skeleton width="55%" />
              <Skeleton width="35%" />
              <Skeleton width="85%" />
            </>
          ) : (
            <>
              <Typography
                data-testid="widget-embed-title"
                sx={{
                  fontSize: 16,
                  fontWeight: 750,
                  lineHeight: 1.25,
                  overflowWrap: 'anywhere',
                }}
              >
                {title}
              </Typography>
              <Typography
                noWrap
                sx={{ color: 'text.secondary', fontSize: 13, mt: 0.15 }}
              >
                By <QortalDisplayName name={name} />
              </Typography>
              {retired ? (
                <Typography
                  sx={{ color: 'warning.main', fontSize: 13, mt: 0.75 }}
                >
                  No longer offered as a widget by its publisher.
                </Typography>
              ) : details?.description ? (
                <Typography
                  sx={{
                    color: 'text.secondary',
                    display: '-webkit-box',
                    fontSize: 13,
                    lineHeight: 1.4,
                    mt: 0.75,
                    overflow: 'hidden',
                    WebkitBoxOrient: 'vertical',
                    WebkitLineClamp: 2,
                  }}
                >
                  {details.description}
                </Typography>
              ) : null}
            </>
          )}
        </Box>
      </Box>

      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 1,
          px: { xs: 1.25, sm: 1.5 },
          py: 1.5,
        }}
      >
        {retired ? null : (
          <Button
            onClick={(event) => void addToHome(event)}
            variant="contained"
            startIcon={<AddHomeRoundedIcon sx={{ fontSize: 17 }} />}
            sx={{
              bgcolor: WIDGET_ACCENT,
              borderRadius: '8px',
              flex: { xs: 1, sm: 'none' },
              fontSize: 13,
              fontWeight: 700,
              minHeight: 38,
              textTransform: 'none',
              '&:hover': { bgcolor: '#8656f5' },
            }}
          >
            Add to Home
          </Button>
        )}
        <Button
          onClick={(event) => void open(event)}
          variant="outlined"
          startIcon={<OpenInNewRoundedIcon sx={{ fontSize: 16 }} />}
          sx={{
            borderRadius: '8px',
            flex: { xs: 1, sm: 'none' },
            fontSize: 13,
            fontWeight: 700,
            minHeight: 38,
            textTransform: 'none',
          }}
        >
          Open
        </Button>
      </Box>
    </Box>
  );
}
