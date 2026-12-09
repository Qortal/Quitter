import { Navigate, useParams } from 'react-router-dom';

/**
 * qortal://APP/Torq/hashtag/{tag}, the link Q-Search opens: the tag's page.
 * The tag is in the path because Hub adds its own `?theme=…` to a link's
 * path, which would break a `?q=` of ours.
 */
export function HashtagLinkRedirect() {
  const { tag = '' } = useParams();
  const clean = tag.trim().replace(/^#+/, '');
  return (
    <Navigate
      replace
      to={
        clean
          ? `/search/hashtags?q=${encodeURIComponent(clean)}`
          : '/search/hashtags'
      }
    />
  );
}
