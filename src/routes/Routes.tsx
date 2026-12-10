import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { AppWrapper } from '../AppWrapper';
import App from '../App';
import { RouteErrorPage } from './RouteErrorPage';
import { HashtagLinkRedirect } from './HashtagLinkRedirect';
import { resolveQdnBase } from '../utils/hubLocation';

const appRoute = { element: <App /> };

const router = createBrowserRouter(
  [
    {
      path: '/',
      element: <AppWrapper />,
      errorElement: <RouteErrorPage />,
      children: [
        {
          index: true,
          ...appRoute,
        },
        {
          path: 'post/:name/:postId',
          ...appRoute,
        },
        {
          path: 'post/:name/:postId/reply/:replyId',
          ...appRoute,
        },
        {
          path: 'user/:userName',
          ...appRoute,
        },
        {
          // Opens the Rev editor over Home (GO's "Rev" button).
          path: 'rev/new',
          ...appRoute,
        },
        {
          path: 'rev/:name/:identifier',
          ...appRoute,
        },
        {
          path: 'rev-reply/:name/:identifier',
          ...appRoute,
        },
        {
          // A SuperLike alert: opens the post the SuperLike is on.
          path: 'superlike/:name/:identifier',
          ...appRoute,
        },
        {
          // A transaction, or a trade by its AT, from a chain card or link.
          path: 'tx/:signature',
          ...appRoute,
        },
        {
          path: 'trade/:atAddress',
          ...appRoute,
        },
        {
          // A block, by its height or its signature.
          path: 'block/:blockRef',
          ...appRoute,
        },
        {
          path: 'user/:userName/replies',
          ...appRoute,
        },
        {
          path: 'user/:userName/likes',
          ...appRoute,
        },
        {
          path: 'user/:userName/revs',
          ...appRoute,
        },
        {
          path: 'user/:userName/followers',
          ...appRoute,
        },
        {
          path: 'user/:userName/following',
          ...appRoute,
        },
        {
          path: 'user/:userName/group-posts',
          ...appRoute,
        },
        {
          path: 'search/creators',
          ...appRoute,
        },
        {
          path: 'search/users',
          ...appRoute,
        },
        {
          path: 'search/hashtags',
          ...appRoute,
        },
        {
          // qortal://APP/Torq/hashtag/{tag}: Q-Search's link to a tag's page.
          path: 'hashtag/:tag',
          element: <HashtagLinkRedirect />,
        },
        {
          path: 'search/superliked',
          ...appRoute,
        },
        {
          // Discover's Groups: the viewer's private groups, and one group.
          path: 'search/groups',
          ...appRoute,
        },
        {
          path: 'search/groups/:groupId',
          ...appRoute,
        },
        {
          path: 'notifications',
          ...appRoute,
        },
        {
          path: 'bookmarks',
          ...appRoute,
        },
        {
          path: 'settings',
          ...appRoute,
        },
        {
          // qortal://APP/Torq/standard: the Torq Standard guide over Home.
          path: 'standard',
          ...appRoute,
        },
        {
          path: 'blocked',
          ...appRoute,
        },
        {
          path: 'groups',
          ...appRoute,
        },
      ],
    },
  ],
  {
    basename: resolveQdnBase(),
  }
);

export function Routes() {
  return <RouterProvider router={router} />;
}
