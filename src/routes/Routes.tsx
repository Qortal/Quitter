import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { AppWrapper } from '../AppWrapper';
import App from '../App';
import { resolveQdnBase } from '../utils/hubLocation';

const baseUrl = resolveQdnBase();

const appRoute = { element: <App /> };

export function Routes() {
  const router = createBrowserRouter(
    [
      {
        path: '/',
        element: <AppWrapper />,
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
            path: 'user/:userName',
            ...appRoute,
          },
          {
            path: 'user/:userName/replies',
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
            path: 'search/users',
            ...appRoute,
          },
          {
            path: 'search/hashtags',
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
      basename: baseUrl,
    }
  );

  return <RouterProvider router={router} />;
}
