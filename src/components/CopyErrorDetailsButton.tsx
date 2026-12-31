import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { copyToClipboard } from '../utils/clipboard';
import { formatErrorDetails } from '../utils/errorLog';

type CopyErrorDetailsButtonProps = {
  /** The error on screen; Torq's recent errors are copied with it. */
  error?: unknown;
  style?: CSSProperties;
};

/**
 * Copies what went wrong for a bug report. Plain styles: it also shows on
 * error screens where the theme may be what broke.
 */
export function CopyErrorDetailsButton({
  error,
  style,
}: CopyErrorDetailsButtonProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    await copyToClipboard(formatErrorDetails(error));
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button type="button" onClick={() => void copy()} style={style}>
      {copied ? 'Copied' : 'Copy details'}
    </button>
  );
}
