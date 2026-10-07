import {
  cloneElement,
  type CSSProperties,
  type MouseEvent,
  type ReactElement,
} from 'react';
import { useRevRing } from '../hooks/useRevRing';
import { revOriginOf } from '../state/global/revs';

type AvatarElementProps = {
  'data-rev-ring'?: string;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  style?: CSSProperties;
};

interface WithRevRingProps {
  name: string | undefined;
  /** While ringed, a tap plays their Revs (on by default). */
  tap?: boolean;
  /** One avatar element (an MUI Avatar or a styled one). */
  children: ReactElement<AvatarElementProps>;
}

/**
 * Gives the avatar inside the gold Rev ring while `name` has Revs, for
 * avatars that aren't a QortalAvatar (which rings itself). A tap on a
 * ringed avatar plays their Revs instead of what the row would do.
 */
export function WithRevRing({ name, tap = true, children }: WithRevRingProps) {
  const { ring, open } = useRevRing(name);
  if (!ring) return children;
  if (!tap) return cloneElement(children, { 'data-rev-ring': ring });
  const own = children.props.onClick;
  return cloneElement(children, {
    'data-rev-ring': ring,
    style: { cursor: 'pointer', ...children.props.style },
    onClick: (event: MouseEvent<HTMLElement>) => {
      if (open(revOriginOf(event.currentTarget))) {
        event.stopPropagation();
        event.preventDefault();
        return;
      }
      own?.(event);
    },
  });
}
