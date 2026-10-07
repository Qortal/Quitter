import { createContext } from 'react';

/** What tapping a sticker does. Only the viewer makes stickers tappable. */
export interface RevStageActions {
  interactive: boolean;
  /** The Rev being shown: its poll's votes are counted under it. */
  revIdentifier?: string;
  /** The viewer posted this Rev, so poll results show without a vote. */
  own?: boolean;
  onMention?: (name: string) => void;
  onTag?: (tag: string) => void;
  onLink?: (url: string) => void;
  /**
   * A sticker is waiting on Hub (a poll vote): the viewer holds the Rev
   * still until it answers. Must keep the same identity between renders.
   */
  onBusy?: (busy: boolean) => void;
  /**
   * Small previews such as grid tiles: link cards show what the link itself
   * says instead of fetching titles and pictures.
   */
  lite?: boolean;
}

export const RevStageContext = createContext<RevStageActions>({
  interactive: false,
});
