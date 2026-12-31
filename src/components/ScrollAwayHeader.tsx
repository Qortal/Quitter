import {
  useLayoutEffect,
  type ComponentType,
  type HTMLAttributes,
} from 'react';
import {
  revealScrollChrome,
  useScrollChromeHidden,
} from '../utils/scrollChrome';

type HeaderProps = HTMLAttributes<HTMLDivElement> & {
  'data-testid'?: string;
};

/**
 * A page header styled with scrollAwayHeader, marked `data-hidden` while
 * the reader moves down the page. It follows the shared scroll state by
 * itself, so a flip re-renders the header and not the page under it.
 */
export function ScrollAwayHeader({
  header: Header,
  ...props
}: HeaderProps & { header: ComponentType<HeaderProps> }) {
  const hidden = useScrollChromeHidden();
  // A page opens with its header showing, even when the last page was left
  // with its header away.
  useLayoutEffect(() => {
    revealScrollChrome();
  }, []);
  return <Header {...props} data-hidden={hidden ? 'true' : 'false'} />;
}
