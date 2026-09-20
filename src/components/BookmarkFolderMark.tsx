import { styled } from '@mui/system';

const FolderSvg = styled('svg')({
  display: 'block',
  flexShrink: 0,
});

interface BookmarkFolderMarkProps {
  size?: number;
  fullWidth?: boolean;
  className?: string;
}

export function BookmarkFolderMark({
  size = 22,
  fullWidth = false,
  className,
}: BookmarkFolderMarkProps) {
  const height = Math.round((size * 48) / 64);

  return (
    <FolderSvg
      className={className}
      viewBox="0 0 64 48"
      width={fullWidth ? '100%' : size}
      height={fullWidth ? 44 : height}
      aria-hidden="true"
    >
      <path
        d="M6 16V10.8c0-1.5 1.2-2.8 2.8-2.8h16.2c.7 0 1.3.3 1.7.9L30 14.8H55c1.7 0 3 1.3 3 3v21.4c0 1.7-1.3 3-3 3H9c-1.7 0-3-1.3-3-3V16z"
        fill="currentColor"
        fillOpacity="0.18"
      />
      <path
        d="M6 21h52v18c0 1.7-1.3 3-3 3H9c-1.7 0-3-1.3-3-3V21z"
        fill="currentColor"
        fillOpacity="0.5"
      />
      <path
        d="M6 21h52"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.2"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </FolderSvg>
  );
}
