# Development

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Generate the app config

This creates `src/qapp-config.ts` with a unique public salt used for identifier generation. Run this **once** — the script is a no-op if the file already exists.

```bash
npm run initialize
```

### 3. Start the development server

```bash
npm run dev
```

The app is served at `http://localhost:5173` by default. To use Qortal features (publishing, authentication) you still need to access it through the Qortal UI.

### 4. Build for production

```bash
npm run build
```

Output is written to `dist/`. The build is optimized with Terser minification, manual chunk splitting, and both Gzip (`.gz`) and Brotli (`.br`) compressed variants of every asset.

---

## Project Structure

```text
src/
├── App.tsx                   # Root component — reads auth from qapp-core
├── AppWrapper.tsx            # Providers: theme, router, i18n
├── main.tsx                  # Entry point
├── qapp-config.ts            # Generated — contains publicSalt (gitignored)
├── routes/
│   └── Routes.tsx            # Browser router with all app routes
├── components/
│   ├── SocialApp.tsx         # Main layout: sidebar, feed, modals, handlers
│   ├── Feed.tsx              # Global post feed
│   ├── UserFeed.tsx          # Per-user profile + post list
│   ├── Post.tsx              # Single post card (likes, replies, reposts…)
│   ├── PostPage.tsx          # Full post view with reply thread
│   ├── PostWrapper.tsx       # Post data fetching wrapper
│   ├── NewPostInput.tsx      # Inline compose bar (images, video, emoji)
│   ├── NewPostModal.tsx      # Full-screen compose modal (lazy loaded)
│   ├── VideoMetadataDialog.tsx # Video title/description before upload
│   ├── UserProfile.tsx       # Profile header (avatar, bio, follow button)
│   ├── Sidebar.tsx           # Left navigation + right trending sidebar
│   ├── MobileNavigation.tsx  # Bottom nav bar on mobile
│   ├── GroupsPage.tsx        # Encrypted group posts
│   ├── SearchPage.tsx        # User and hashtag search
│   ├── NotificationsPage.tsx # Mentions and reply notifications
│   ├── BlockedUsersPage.tsx  # Manage blocked users
│   └── …
├── hooks/
│   ├── useFollowsList.ts     # Follows list from blockchain (Jotai atom)
│   ├── useFollowingStorage.ts # Background IndexedDB sync for following list
│   ├── useFollowingListDB.ts # Reactive access to IndexedDB following data
│   ├── useNotifications.ts   # Notification polling hook
│   ├── useProfileCache.ts    # In-memory profile data cache
│   ├── useVideoMetadata.ts   # Fetch video metadata documents from QDN
│   └── …
├── utils/
│   ├── postQdn.ts            # Publish / delete / like / follow on QDN
│   ├── followingStorageDB.ts # Low-level IndexedDB CRUD for following list
│   ├── followingHelpers.ts   # Optimistic follow/unfollow helpers
│   ├── videoUtils.ts         # Canvas-based thumbnail generation
│   └── …
├── state/global/             # Jotai atoms (follows, notifications, system…)
├── i18n/                     # i18next setup + locale files
└── styles/                   # MUI theme + Inter font variants
```

---

## Architecture

### Data layer — QDN

All persistent data lives on the Qortal Data Network as typed resources:

| Resource type | Usage |
| --- | --- |
| `DOCUMENT` | Post metadata JSON, video metadata JSON, follow records |
| `IMAGE` | Post images (one resource per image) |
| `VIDEO` | Post video files |

A post publishes all its resources in a single `PUBLISH_MULTIPLE_QDN_RESOURCES` call. Each media file gets its own identifier derived from the post identifier (e.g. `post_abc123_image_0`).

Video uploads additionally create a separate `DOCUMENT` resource containing the title, description, auto-generated thumbnail, extract frames, and a reference to the `VIDEO` resource.

Group posts are encrypted with `ENCRYPT_QORTAL_GROUP_DATA` so only group members can read them.

### Local state — IndexedDB + Jotai

The following list is mirrored to IndexedDB via `localforage` for instant UI reads without waiting for the blockchain. A background hook (`useFollowingStorage`) syncs the blockchain state in batches of 5 every 3 minutes and validates stale data every 30 minutes.

Global UI state (followed users, notifications, blocked names, group memberships) is managed with Jotai atoms.

### Authentication

Authentication is provided by `qapp-core`'s `useGlobal()` hook, which exposes the user's Qortal name and wallet from the Qortal UI runtime. A Qortal name is required for any write operation.

---

## Available Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start Vite dev server with HMR |
| `npm run build` | Production build (minified, code-split, compressed) |
| `npm run preview` | Serve the production build locally |
| `npm run initialize` | Generate `src/qapp-config.ts` with a random public salt |
| `npm run lint` | Run ESLint |
| `npm run lint:fix` | Run ESLint with auto-fix |
| `npm run format` | Format all files with Prettier |
| `npm run format:check` | Check formatting without writing |

---

## Internationalization

Translation strings live under `src/i18n/locales/<locale>/`. The `core` namespace is active by default. To add a new language, create a new locale folder (e.g. `src/i18n/locales/de/`) and add a `core.json` file with the translated keys. The i18next language detector will pick up the browser locale automatically.

---

## Key Dependencies

| Package | Purpose |
| --- | --- |
| `qapp-core` | Qortal Q-App framework (auth, QDN operations, toast notifications) |
| `react` 19 | UI framework |
| `react-router-dom` 7 | Client-side routing |
| `@mui/material` 7 | UI component library |
| `jotai` | Lightweight global state |
| `react-quill-new` | Rich text editor for posts |
| `localforage` | IndexedDB wrapper for following list persistence |
| `mediainfo.js` | Video file metadata extraction |
| `compressorjs` | Client-side image compression before upload |
| `emoji-picker-react` | Emoji picker (lazy loaded) |
| `i18next` / `react-i18next` | Internationalization |
| `short-unique-id` | Unique identifier generation for QDN resources |

---

## Notes for Developers

- `src/qapp-config.ts` is **not committed** to the repository. Run `npm run initialize` after cloning to generate it.
- The Qortal `qortalRequest` global is injected at runtime by the Qortal UI. It is not available outside that environment, so most data-fetching features will not work in a plain browser.
- The `NewPostModal` and `EmojiPicker` components are **lazy loaded** — they only download when the user opens the compose dialog or emoji picker for the first time.
- Videos are limited to **one per post** at the UI and publishing logic level. The data structures support arrays to allow future expansion.
- Post deletion does **not** delete associated video resources. Videos must be removed separately through the Q-Tube app.
