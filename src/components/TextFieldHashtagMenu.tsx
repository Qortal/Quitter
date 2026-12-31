import { useEffect, useMemo } from 'react';
import { HashtagSuggestions } from './search/HashtagSuggestions';
import { useHashtagTrends } from '../hooks/useHashtagTrends';
import { suggestHashtags, type HashtagTrend } from '../utils/hashtagTrends';

export const TEXT_FIELD_HASHTAG_MENU_ID = 'text-field-hashtag-menu';

/** Where a text box is, to put its list below or above it. */
export type TextFieldAnchor = {
  top: number;
  left: number;
  width: number;
  aboveTop: number;
};

/**
 * The # list. It mounts only while a tag is being written, so the tags
 * people use load then and not with every reply box.
 */
export function TextFieldHashtagMenu({
  query,
  anchor,
  selectedIndex,
  onOptions,
  onHoverIndex,
  onSelect,
}: {
  query: string;
  anchor: TextFieldAnchor;
  selectedIndex: number;
  onOptions: (options: HashtagTrend[]) => void;
  onHoverIndex: (index: number) => void;
  onSelect: (topic: string) => void;
}) {
  const { trends, isLoading } = useHashtagTrends();
  const options = useMemo(
    () => suggestHashtags(trends, `#${query}`),
    [query, trends]
  );
  useEffect(() => {
    onOptions(options);
  }, [onOptions, options]);
  // Nothing matches: a new tag is written as usual, with no list in the way.
  if (!options.length && !isLoading) return null;
  return (
    <HashtagSuggestions
      id={TEXT_FIELD_HASHTAG_MENU_ID}
      query={query}
      suggestions={options}
      selectedIndex={Math.min(selectedIndex, Math.max(options.length - 1, 0))}
      isLoading={isLoading}
      top={anchor.top}
      left={anchor.left}
      width={anchor.width}
      aboveTop={anchor.aboveTop}
      onSelect={onSelect}
      onHoverIndex={onHoverIndex}
    />
  );
}
