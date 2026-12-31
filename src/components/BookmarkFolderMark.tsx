import { useId } from 'react';
import { styled } from '@mui/system';

const FolderSvg = styled('svg')({
  display: 'block',
  flexShrink: 0,
  overflow: 'visible',
});

export type BookmarkFolderVariant = 'folder' | 'all' | 'unfiled';

interface BookmarkFolderMarkProps {
  size?: number;
  fullWidth?: boolean;
  className?: string;
  /** Folder colour. Defaults to the current text colour. */
  accent?: string;
  variant?: BookmarkFolderVariant;
}

/**
 * A two-tone folder with a saved page and bookmark ribbon inside. "All" shows
 * a stack of pages, "Unfiled" a plain tray.
 */
export function BookmarkFolderMark({
  size = 22,
  fullWidth = false,
  className,
  accent = 'currentColor',
  variant = 'folder',
}: BookmarkFolderMarkProps) {
  const id = useId().replace(/:/g, '');
  const height = Math.round((size * 52) / 64);
  const front = `bf-front-${id}`;
  const shade = `bf-shade-${id}`;

  return (
    <FolderSvg
      className={className}
      viewBox="0 0 64 52"
      width={fullWidth ? '100%' : size}
      height={fullWidth ? 48 : height}
      aria-hidden="true"
      data-variant={variant}
      style={{ color: accent }}
    >
      <defs>
        <linearGradient id={front} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.72" />
          <stop offset="1" stopColor="currentColor" stopOpacity="1" />
        </linearGradient>
        <linearGradient id={shade} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.14" />
        </linearGradient>
      </defs>
      {/* Back panel and tab */}
      <path
        d="M8.5 7h13.2c1 0 1.9.45 2.5 1.2l2.9 3.8H55.5a4.5 4.5 0 0 1 4.5 4.5V44a4.5 4.5 0 0 1-4.5 4.5h-47A4.5 4.5 0 0 1 4 44V11.5A4.5 4.5 0 0 1 8.5 7z"
        fill="currentColor"
        fillOpacity={variant === 'unfiled' ? 0.45 : 0.55}
      />
      {variant === 'all' ? (
        <>
          <rect
            x="15"
            y="11"
            width="34"
            height="22"
            rx="2.5"
            fill="#fff"
            fillOpacity="0.55"
            transform="rotate(-6 32 22)"
          />
          <rect
            x="13"
            y="13"
            width="36"
            height="22"
            rx="2.5"
            fill="#fff"
            fillOpacity="0.75"
            transform="rotate(4 31 24)"
          />
        </>
      ) : null}
      {variant !== 'unfiled' ? (
        <>
          <rect
            x="12"
            y="14"
            width="40"
            height="24"
            rx="2.5"
            fill="#fff"
            fillOpacity="0.95"
          />
          <path
            d="M16 20h17M16 24.5h12"
            stroke="currentColor"
            strokeOpacity="0.28"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path d="M40 14h8v12.5l-4-3.1-4 3.1z" fill="currentColor" />
        </>
      ) : null}
      {/* Front flap */}
      <path
        d="M4 25.5A4.5 4.5 0 0 1 8.5 21h47a4.5 4.5 0 0 1 4.5 4.5V44a4.5 4.5 0 0 1-4.5 4.5h-47A4.5 4.5 0 0 1 4 44z"
        fill={`url(#${front})`}
      />
      <path
        d="M4 25.5A4.5 4.5 0 0 1 8.5 21h47a4.5 4.5 0 0 1 4.5 4.5V44a4.5 4.5 0 0 1-4.5 4.5h-47A4.5 4.5 0 0 1 4 44z"
        fill={`url(#${shade})`}
      />
      <path
        d="M9 23.2h46"
        stroke="#fff"
        strokeOpacity="0.4"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      {variant === 'unfiled' ? (
        <path
          d="M22 34.5h20"
          stroke="#fff"
          strokeOpacity="0.7"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      ) : null}
    </FolderSvg>
  );
}
