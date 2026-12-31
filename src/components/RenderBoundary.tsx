import {
  Component,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { IconButton } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { recordError } from '../utils/errorLog';
import { isStaleChunkError, reloadTorq } from '../utils/staleChunks';
import { CopyErrorDetailsButton } from './CopyErrorDetailsButton';

type RenderBoundaryProps = {
  children: ReactNode;
  /** Shown when this section throws. Optional chrome passes quiet and disappears. */
  label?: string;
  quiet?: boolean;
  /** Changing this clears a previous error, for example after navigation. */
  resetKey?: string;
  /** Called for every error caught here, stale-version ones included. */
  onError?: (error: Error) => void;
  /** Lets the quiet "Torq was updated" notice be closed without reloading. */
  onDismiss?: () => void;
};

type RenderBoundaryState = {
  error: Error | null;
};

// Quiet parts (a Rev opening, say) have no place of their own to explain.
const STALE_NOTICE: CSSProperties = {
  position: 'fixed',
  left: '50%',
  bottom: 'calc(84px + var(--torq-safe-bottom, 0px))',
  transform: 'translateX(-50%)',
  zIndex: 1700,
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  maxWidth: 'calc(100vw - 32px)',
  padding: '8px 8px 8px 16px',
  borderRadius: 999,
  background: '#1f2229',
  color: '#fff',
  fontSize: 14,
  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
};

const RELOAD_BUTTON: CSSProperties = {
  flexShrink: 0,
  border: 'none',
  borderRadius: 999,
  padding: '6px 14px',
  background: '#fff',
  color: '#111',
  fontWeight: 700,
  cursor: 'pointer',
};

export class RenderBoundary extends Component<
  RenderBoundaryProps,
  RenderBoundaryState
> {
  state: RenderBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): RenderBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(error);
    // Quiet parts vanish without a word, so keep a trace of them too.
    recordError(error, this.props.quiet ? 'render (quiet)' : 'render');
    this.props.onError?.(error);
  }

  componentDidUpdate(prev: RenderBoundaryProps) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  // Hide the notice even where the parent keeps this boundary on screen.
  dismiss = () => {
    this.setState({ error: null });
    this.props.onDismiss?.();
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    // Torq was published again while this one stayed open, and the part
    // asked for is gone: trying again can't help, loading Torq again does.
    if (isStaleChunkError(error)) {
      if (this.props.quiet) {
        return (
          <div role="alert" style={STALE_NOTICE}>
            <span>Torq was updated. Reload to open this.</span>
            <button type="button" style={RELOAD_BUTTON} onClick={reloadTorq}>
              Reload
            </button>
            {this.props.onDismiss && (
              <IconButton
                aria-label="Dismiss"
                color="inherit"
                size="small"
                data-close-x="plain"
                onClick={this.dismiss}
                sx={{ ml: -0.5 }}
              >
                <CloseIcon fontSize="small" />
              </IconButton>
            )}
          </div>
        );
      }
      return (
        <div role="alert" style={{ padding: '16px 12px', textAlign: 'center' }}>
          <p style={{ margin: 0, opacity: 0.75 }}>
            {this.props.label || 'This part couldn’t be shown.'}
          </p>
          <p style={{ margin: '4px 0 0', opacity: 0.75 }}>
            Torq was updated while it was open.
          </p>
          <button type="button" style={{ marginTop: 8 }} onClick={reloadTorq}>
            Reload
          </button>
        </div>
      );
    }
    if (this.props.quiet) return null;
    return (
      <div role="alert" style={{ padding: '16px 12px', textAlign: 'center' }}>
        <p style={{ margin: 0, opacity: 0.75 }}>
          {this.props.label || 'This part couldn’t be shown.'}
        </p>
        <div
          style={{
            display: 'flex',
            gap: 8,
            justifyContent: 'center',
            marginTop: 8,
          }}
        >
          <button type="button" onClick={() => this.setState({ error: null })}>
            Try again
          </button>
          <CopyErrorDetailsButton error={error} />
        </div>
      </div>
    );
  }
}

/**
 * `Content` in a quiet boundary of its own, for parts inside a post such as
 * a poll or a player: if it throws, it hides itself (the error log keeps
 * it) and the post around it stays.
 */
export function withQuietBoundary<P extends object>(
  Content: ComponentType<P>,
  name: string
) {
  function Bounded(props: P) {
    return (
      <RenderBoundary quiet>
        <Content {...props} />
      </RenderBoundary>
    );
  }
  Bounded.displayName = name;
  return Bounded;
}
