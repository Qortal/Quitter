import { useContext, type MouseEvent } from 'react';
import { styled } from '@mui/system';
import { RevStageContext } from './revStageContext';

export const Tappable = styled('div')({
  '&[data-rev-action]': { pointerEvents: 'auto', cursor: 'pointer' },
});

export interface RevTapProps {
  'data-rev-action'?: string;
  role?: string;
  tabIndex?: number;
  onClick?: (event: MouseEvent) => void;
}

/** Props that make a sticker tappable in the viewer, and only there. */
export function useTap(action: (() => void) | undefined): RevTapProps {
  const { interactive } = useContext(RevStageContext);
  if (!interactive || !action) return {};
  return {
    'data-rev-action': '',
    role: 'button',
    tabIndex: 0,
    onClick: (event: MouseEvent) => {
      event.stopPropagation();
      action();
    },
  };
}
