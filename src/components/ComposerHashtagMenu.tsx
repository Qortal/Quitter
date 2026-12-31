import { useEffect, useMemo } from 'react';
import { useHashtagTrends } from '../hooks/useHashtagTrends';
import { suggestHashtags, type HashtagTrend } from '../utils/hashtagTrends';
import { HashtagSuggestions } from './search/HashtagSuggestions';

export const COMPOSER_HASHTAG_MENU_ID = 'composer-hashtag-menu';

/**
 * The post box's # list: tags people use that match the one at the caret.
 * It mounts only while a tag is being written, so the trends load then and
 * not with every post box. Says nothing when no tag matches, so a new tag
 * is written as usual.
 */
export function ComposerHashtagMenu({
  query,
  top,
  left,
  selectedIndex,
  onOptions,
  onHoverIndex,
  onSelect,
}: {
  /** The tag at the caret, without its "#". */
  query: string;
  top: number;
  left: number;
  selectedIndex: number;
  /** The tags shown, for the keys the post box handles. */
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

  if (!options.length && !isLoading) return null;
  return (
    <HashtagSuggestions
      id={COMPOSER_HASHTAG_MENU_ID}
      query={query}
      suggestions={options}
      selectedIndex={Math.min(selectedIndex, Math.max(options.length - 1, 0))}
      isLoading={isLoading}
      top={top}
      left={left}
      width={0}
      onSelect={onSelect}
      onHoverIndex={onHoverIndex}
    />
  );
}
