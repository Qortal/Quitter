# Replies: deep dive, and the Torq Standard for comments

2026-12-09. Measured on the local node (Core 6.1.9) with Torq 2.0.0 and its
live data.

## In short

- **Today a thread is walked one reply at a time.** A reply's identifier only
  names its immediate parent, so Torq needs one search per reply to find the
  next level, and one download per reply for its text. The biggest live thread
  (21 replies, 6 levels) costs 22 searches and 21 downloads in 7 rounds that
  can't overlap; the deepest (11 levels) needs 12 rounds. Each reply that
  hasn't reached the node shows as a loading ghost: 5% of a sample of 127
  didn't arrive within 8 seconds.
- **Quitter shaped all of it.** Identifiers are hashed with Quitter's app name
  and salt, one level per search, text only in the body, photos as base64
  inside the body, and notification marks hashed the same way. No other app
  can read or write Torq replies without copying Torq's code.
- **Every other app has its own comment format.** Q-Tube, Subscreen and
  Q-Mintership each key comments differently, and none of them can see each
  other's or Torq's. Subscreen's comments don't even show in Q-Tube.
- **Recommendation: the Torq Standard for comments (`tqc1`), in the COMMENT
  service.** One identifier names the thread's subject (any QDN resource or
  chain object), the parent and the comment; the text and the alert marks
  travel in the description; short comments are stored on the chain itself.
  One search of about 1 ms returns a whole thread, every level, with the full
  text of 88% of comments; 90% of comment bodies sit on the chain, readable at
  once on any node. An app's thread key is the key of its Hub reviews. Any app
  can implement it with SHA-256 and string building. Spec:
  [torq-standard-comments.md](torq-standard-comments.md), reference module:
  [torq-standard-comments.mjs](torq-standard-comments.mjs).
- **COMMENT, not DOCUMENT.** Core searches go through every resource of the
  service asked about: COMMENT holds 31, DOCUMENT 117,038, so the same search
  takes 1 ms instead of 32–40 ms, and stays fast as QDN grows. Nothing in
  Core, Hub or Hub's alerts holds COMMENT back, and Hub's app reviews already
  live there. The only limit: it is public only, so group replies keep their
  encrypted format.
- **Word search is possible**, for what is published after Torq starts
  writing the start of each text into the description: posts and replies are
  found by any word in their first ~200 bytes (the whole text of 88% of
  replies and about half of posts). It is a "contains" match, newest first,
  without ranking. Older posts can't be found by words. Hashtags stay the tool
  for topics.
- **Torq keeps every old reply.** It reads Quitter replies forever and writes
  `tqc1` from a later version. Comment sections of Q-Tube, Subscreen and
  Q-Mintership show under their cards in Torq, read from their own formats
  until each app reads the standard.

## 1. How Torq replies work today

### The format

A reply is a DOCUMENT under the replier's name, built by qapp-core:

```
{hash('quitter')}-{hash('REPLY')}-{hash(parent identifier)}-{15 random}-v1
MhNiRYdzkaP9dz-Tj2WBN-<14 chars>-<15 chars>-v1
```

Every hash is SHA-256 with Quitter's public salt, cut to 14 or 6 characters
of base64 with `+ / _` swapped for `. ~ !`. The parent is the post or the reply
it answers, so a reply to a reply sits under that reply, not under the post.

The body is the Quitter post shape: `text`, `timestamp`, `name`, `location`
(the parent: name, identifier, service), plus Torq's extras (`images` as
base64, `videos`, `gifs`, `attachments`, `poll`, `richText`, `layout`,
`superLike`…). The description carries hashtags `~#tag~`, the reply mark
`~rply{hash(parent's author)}~`, and mention marks `~@{hash}~`, `~sl@…~`,
`~qapp@…~`, `~web@…~`. Hub alerts search those marks.

Deleting publishes one byte over the same identifier (`RA==`), which Core lists
as size 32.

### What opening a thread costs

`useConversationThread`, `useReplyThread` and `useReplies` all do the same
walk:

1. search `…-{hash(post)}-` for the direct replies;
2. download each reply's body (4 to 6 at a time) to show its text;
3. search `…-{hash(reply)}-` for each reply, to find the next level;
4. repeat for every level.

The reply count on a card is the whole tree, so it walks too (up to 8 levels,
200 replies), unless the feed's batch already searched every reply made since
the oldest post on screen (`feedCounts.ts`). Profiles, bookmarks, search and
any post opened from a link walk on their own.

| Live thread | Replies | Levels | Searches | Downloads | Rounds in a row |
|---|---|---|---|---|---|
| Biggest | 21 | 6 | 22 | 21 | 7 |
| Deepest | 14 | 11 | 15 | 14 | 12 |
| Average of 1,274 threads | 2.5 | | 3.5 | 2.5 | |

About 8,000 lines in `useConversationThread.ts`, `replyThread.ts`,
`ReplyThread.tsx`, `useReplyThread.ts`, `useReplies.ts`, `listReplyChildren.ts`,
`replyAncestry.ts` and `feedCounts.ts` exist mostly to make this walk bearable:
caches per parent, primed lists, waits for bodies, ghosts and retries
(10, 20 and 40 seconds), and fixes for search results that briefly put a
nested reply on the post.

### Live data (local node, 2026-12-09)

- 6,963 posts and 3,235 replies; 44 replies deleted. About 300 new replies a
  month, 622 in October.
- 37% of replies answer another reply. Levels: 2,037 / 820 / 221 / 89 / 33 /
  15 / 8 / 5 / 3 / 2 / 2 (1 to 11).
- 1,283 posts have replies; the median thread has 2, the biggest 21.
- Reply documents: median 496 bytes, 93% under 700 bytes, the largest 1% about
  97 KB (photos inside).
- Text of 185 recent replies: median 72 bytes; 81% have 150 bytes or fewer,
  86% 200 or fewer, 91% 239 or fewer. Of another 198, 5% carried media.
- Text of 199 recent posts: median 165 bytes; 47% have 150 bytes or fewer, 57%
  200 or fewer; one in ten is over 960.
- 1,467 of the 3,235 replies (45%) are small enough to be stored on the chain
  already. Those read in 2–7 ms even on a node that had never fetched them;
  bodies kept off the chain took up to 2 seconds, and one in eight didn't
  arrive within 8.
- Descriptions reached this node for 98–99.5% of recent on-chain replies and
  92–95% of the others.
- One search for every reply on QDN took 79 ms; for every post, 160 ms.
- No identifier starts with `tqc` yet.

### What Quitter compatibility still costs

| Kept for Quitter | Cost |
|---|---|
| Parent-only identifiers | A search per reply and a round per level. |
| Salted, app-named hashes | Other apps must copy Torq's salt, app name and base64 swaps to find replies. |
| Text only in the body | A download per reply; ghosts when it is slow. |
| Photos as base64 in the body | Replies up to ~100 KB; other apps can't show the photos by address. |
| Name marks with the salt and `~` inside hashes | Notifications need Torq's hash; marks must be matched as exact strings. |
| One level per list in Quitter | Nothing now: Torq already nests, Quitter never shows replies to replies. |

Torq writes Quitter-compatible replies only so Quitter users see them. Torq
has outgrown that: none of Torq's newer features (Revs, polls, files, rich
text) show in Quitter anyway.

## 2. Comment sections in other apps

Read from each app's source in `Q-Apps/`, then counted on the local node.

| App | Service and identifier | Thread key | Body | Levels | Live |
|---|---|---|---|---|---|
| Q-Tube (and Q-Tube+) | BLOG_COMMENT `qc_v1_qtube_{K}_base_{7}`, reply `…_reply_{last 6 of the comment}_{7}` | K = 20 chars of unsalted SHA-256 base64 of the video's metadata DOCUMENT identifier (channel not included) | plain text, 200 characters | 1 | 1,577 comments in 1,111 threads; biggest 10 |
| Q-Tube before 2025-04-06 | BLOG_COMMENT `qcomment_v1_qtube_{last 12 of the id}_base_{6}` | the id's last 12 characters | plain text | 1 | 772, no longer shown by Q-Tube |
| Q-Share (and Q-Share+), q-fund, q-support | BLOG_COMMENT `qcomment_v1_{app}_{last 12 of the id}_base_{6}` | the id's last 12 characters: for Q-Share and q-support only 3 random characters plus `_metadata` | plain text, 200 (q-support 10,000) | 1 | 315 / 127 / 222 |
| Q-Blog (not cloned here) | BLOG_COMMENT `qcomment_v1_qblog_…` | same family | | | 1,812 |
| Subscreen | Q-Tube's format | hash of the video's `commentsId` instead of its identifier | plain text, 200 | 1 | 10 comments in 9 threads that Q-Tube never shows |
| Q-Mintership 4 | JSON `qmp-comment-{key}-{6}` | nominee address, or the first 40 characters of a decision's signature | JSON `{v, key, text, replyTo, edited, deleted}`, 1,000 | any | 68 |
| Q-Mintership 3 | BLOG_POST `comment-{card}-{uid}` | the card | JSON with HTML | 1 | about 5,600 |
| Q-Shop | DOCUMENT `q-store-review-{shop}-{10}-{rating}` | the shop's short id | JSON, title and text in metadata | 0 | reviews, not comments |
| Qortal Hub (your app-page branch) | COMMENT `qhub_review_v1_{SERVICE}_{key}`, reply `qhub_reply_v1_{SERVICE}_{key}_{random}` | 16 hex of SHA-256(`{SERVICE}:{name}` + `\n{identifier}`) | JSON, start of the text in the description | 1 | 4 reviews (test accounts) |
| SubWire | none (section commented out) | | | | |

What they share, and what none of them has:

- **Same lineage, different keys.** The BLOG_COMMENT apps copied one design
  and each changed the key. A comment can't be found from another app without
  knowing that app's rule.
- **One level only.** Replies point at the last 6 characters of a top-level
  comment; a reply to a reply never shows.
- **A download per comment.** Nothing is in the metadata, and Q-Tube fetches
  them one after another.
- **No likes, mentions, deletes or counts** in any BLOG_COMMENT app, no
  "edited" mark, and no alerts for a new comment (Q-Support sends a Q-Chat DM,
  Q-Share 2.1 registers Hub alerts per share).
- **Q-Tube's `commentsId`** (`qtube_vid__cm_…`) is written into every video but
  never read. Subscreen read it, which is how its comments ended up in threads
  Q-Tube doesn't look at. Five of those ten comments are yours.
- **Q-Mintership 4 is closest to what is needed**: JSON with `replyTo`, edits,
  deletes that keep their place, an admin hide record, and reply marks in the
  description (`~qmpre{FNV-1a hash}~`) that Hub alerts use.
- **Hub's reviews already chose COMMENT** and a plain SHA-256 key of the app,
  with the start of the text in the description. The standard uses the same
  key text, so the two meet (section 4).

Core's search (6.1.4 and 6.1.9 sources, timed on 6.1.9):

- Every search goes through all cached resources of the service it names, in
  memory; with no service it falls back to a slow database query. Resources
  per service: DOCUMENT 117,038, VIDEO 66,018, BLOG_COMMENT 6,729,
  CHAIN_COMMENT 6,422, COMMENT 31.
- `identifier=` is a "contains" match unless `prefix=true`, and `prefix=true`
  makes **every** text filter "starts with", the description too. Case is
  ignored.
- `query=` matches name, identifier, title and description, so Q-Tube's
  `query=` lists can pick up rows that only mention a prefix.
- Mode `LATEST` (the default) keeps one row per name; rows sort by first
  publish time; `limit=0` has no cap; the in-memory cache matches literally
  while the database fallback treats `_` as a wildcard.
- Descriptions are cut at 240 bytes and keep their line breaks (over 10,000
  video and document descriptions have them); titles are cut at 80.

## 3. What a shared format needs

1. **Any subject.** A video, a film, an article, a post, a file, a nomination,
   a trade: one way to name the thing, the same in every app.
2. **One search per thread**, every level, so the tree and its counts are
   known before any download.
3. **Text in the search results**, so most comments need no download and a
   slow node never leaves ghosts.
4. **Counts for a page of items** in one search.
5. **Alerts** that Hub can deliver for every app.
6. **Easy for builders**: no salt, no library, test vectors, a page of code.
7. **Safe to read**: every app can check what it reads, show text as text,
   hide blocked names, and let the owner of a thing hide comments on it.
8. **Fast as QDN grows**: searches that don't get slower with every other
   kind of resource.
9. **Room to grow**: versioned, unknown fields and marks ignored.

## 4. Where comments should live: DOCUMENT or COMMENT

| | DOCUMENT (Torq today) | COMMENT |
|---|---|---|
| Resources a search goes through | 117,038, growing with everything | 31: comments only |
| One thread search | 32–40 ms | about 1 ms |
| A word search over all of it | 39 ms | 0.7 ms |
| Size limit | none | 500 KiB, one file |
| Encrypted data | allowed | refused: public only |
| Bodies of 239 bytes or less on the chain | yes | yes |
| Hub alerts | any service | any service |
| Who uses it | nearly every app | Hub's app reviews; a few Q-Board and Q-Tube tests from 2023–24 |

What was checked:

- **Core** (6.1.9 source): COMMENT is a public service of one file up to
  500 KiB, with no required fields. Core refuses encrypted data in it.
- **Hub**: its publish request takes any service, and Hub itself publishes
  COMMENT for app reviews. Core's alert filter (`RESOURCE_PUBLISHED`, which
  Hub's `NOTIFICATION_ADD` uses) has no service rule either.
- **On the chain**: Core stores any single file of 239 bytes or less inside
  the transaction, whatever the service. Read times above: 2–7 ms instead of
  up to 2 seconds, or more. With a small body (`{"tqc":1,"text":…}`, the
  subject kept once per thread in its own record), 90% of recent replies fit.
- **Descriptions of on-chain resources**: older Core refused to pass them to
  other nodes (the 6.1.4 source notes the fix). On this node, 98–99.5% of
  recent on-chain replies have theirs, but only 81% of those older than six
  months.
- **An empty service**: a node with no COMMENT at all falls back to its
  database, but with the service set that uses an index, so it stays quick.
- **Growth**: the time grows with the number of comments. BLOG_COMMENT, with
  6,729 resources, takes 2.5–3 ms. At today's 300 replies a month, comments
  would take decades to reach DOCUMENT's size, which keeps growing too.
- **Hub's app reviews** key an app with exactly the text the standard uses
  for a QDN subject; all four live reviews give the same key. So a Q-App card
  in Torq can show the app's Hub reviews next to its comments, and Hub can
  show comments written in Torq.
- **CHAIN_COMMENT** (239 bytes at most, always on the chain) holds Q-Tube's
  video likes: the place for likes on comments later.

The one cost: group (encrypted) replies can't move. They keep their current
format.

## 5. Options

| Option | One search per thread | Text without download | Other apps can join | Work |
|---|---|---|---|---|
| A. Keep the Quitter format, add readers for other apps | No | No | Only by copying Torq | Small, no gain for Torq |
| B. qapp-core identifiers under the first post instead of the parent | Yes, in DOCUMENT | No | Only with Torq's salt | Medium |
| C. **Torq Standard `tqc1` in COMMENT** | Yes, about 1 ms | 88% | Yes, SHA-256 only | Medium, the biggest gain |
| D. Read and write each app's own format, no standard | No | No | Every app needs N formats | Grows with every app |

C is the only one where both Torq gets faster and other apps can join without
Torq's code. D is still useful as a bridge, for apps that don't read the
standard yet (section 7).

## 6. The recommendation: Torq Standard, comments v1

The full draft is [torq-standard-comments.md](torq-standard-comments.md). The
core of it:

```
subject     DOCUMENT:simon james⏎qtube_vid_example_abc123_metadata   (or tx:, block:, address:, name:, group:, app:)
thread key  S = first 16 hex of SHA-256(subject); for an app, its Hub review key
identifier  COMMENT tqc1-{S}-{P}-{C}, under the commenter's name
            P = 0 for a comment on the subject, else the C of the comment it answers
            C = 12 random a–z0–9
description ~tqc1~~r:{answers}~~@:{mentions}~~t:{tag}~~m~~+~~k:{keywords}~
            <the text; a long one gives its start (~160 bytes) and keywords>
body        {"tqc":1,"text":…}, plus parent, media, edited, "torq": {…}
            239 bytes or less: on the chain (220 bytes of text, 90% of replies)
subject     tqc1-{S}-subject, once per thread, by anyone: the subject in full
delete      data64 RA== and the description ~tqc1~~x~
title       never
```

| What | Today | With `tqc1` |
|---|---|---|
| Open the biggest thread | 22 searches, 21 downloads, 7 rounds | 1 search (about 1 ms), about 3 downloads |
| Open the deepest thread | 15 searches, 14 downloads, 12 rounds | 1 search, about 2 downloads |
| A reply whose description is late | ghost until the body arrives, retried for 70 s | for 3 in 4, the body is on the chain and shows at once |
| Reply count on a card | a walk, or the feed batch | one search per card, or one for the page |
| Another app's comment section | not visible | the same search |
| Alerts in Hub | Torq's marks | one filter, from every app |
| Find a reply by a word | not possible | one search, under 1 ms |

Torq-only features stay Torq's: rich text, polls, layouts and SuperLike tags go
under `"torq": { … }` in the body, and the plain `text` written for other apps
(as Torq already does for Quitter) keeps the reply readable everywhere. Photos
move out of the body into IMAGE resources next to it, as Revs already do.

## 7. Imported comment sections in Torq

**Where they show**

- A card for a Q-Tube video, a Subscreen film or a Q-Mintership nomination
  gets a comment count beside its likes. Hovering shows the newest comments,
  like a post's reply count does; a tap opens them in a sheet (phone) or a
  panel (desktop), with the same thread look as replies and a box to comment.
- A Q-App card shows the app's Hub reviews and comments the same way.
- The post page keeps the post's own replies first, then "12 comments on this
  video" folded under them. A post that is only the link opens with it
  unfolded.
- Alerts: "Alice commented on your video", "Bob answered your comment on
  'Title'". They open the comment in its thread.
- A comment from an older format carries a small "Q-Tube" label; one written
  in Torq shows in the app the thing belongs to.

**How they are read**: one `CommentSource` per format (Quitter replies,
`tqc1`, Q-Tube, Subscreen, Q-Mintership, Hub reviews), each able to list a
subject's comments, count a page of subjects, and, where it can, publish. A
thread view merges them into one tree.

**How they are written**: in the format the subject's own app reads. Until
Q-Tube reads `tqc1`, a comment on a Q-Tube video is written as a Q-Tube
comment, so Q-Tube users see it. Once an app reads the standard, Torq writes
`tqc1` for it and keeps reading the old ones.

## 8. Word search for posts and replies

**Yes, it is possible, with limits.** Core can't look inside a resource's
file: it searches names, identifiers, titles and descriptions. So a word can
only be found if it is in the description. Torq replies in `tqc1` carry the
start of their text there anyway; posts and Revs can do the same, after
their hashtag and mention marks.

| | |
|---|---|
| Posts | `service=DOCUMENT&identifier=MhNiRYdzkaP9dz-kX47dT-&description={word}&mode=ALL&includemetadata=true&reverse=true&limit=50`, without `prefix`: 39 ms |
| Comments | `service=COMMENT&identifier=tqc1-&description={word}&…`: under 1 ms |
| One person's | add `name={name}` |
| What it sees | the first ~200 bytes of each text: all of 88% of replies, all of about half of posts, the start of the rest |
| How it matches | "contains", case ignored: `art` also finds `start`. Torq can put whole-word matches first among the results. |
| Several words | search the longest word, keep the results that hold the others |
| Order | newest first; no relevance ranking, no typo tolerance |
| Not found | anything published before the change: 86% of posts on this node have no description at all, and the rest hold only marks. An edited post becomes searchable. |

Making old posts searchable would mean downloading every post to build an
index: thousands of downloads in a Q-App, or someone running and publishing a
shared index that everyone has to trust. Not worth it.

Hashtags stay the way to follow a topic: chosen by the writer, exact, and
counted for trends. Word search is for "find that post where someone said X".
It costs nothing extra: the description goes out with every publish.

## 9. Plan for Torq

**Built in the `torq-standard` branch (2026-12-09, not committed):** the
standard's core in `src/utils/tqc1.ts` and its QDN side in
`src/utils/tqc1Qdn.ts` (one search per thread, bodies only when needed,
comments shown before search lists them); a comment count on Q-Tube,
Subscreen and Q-Share cards that opens the thread with a box to comment;
Q-Tube's own comments read into that thread (`src/utils/olderComments.ts`)
and answered in `tqc1`; cards from app manifests (`tqe1`); and the bigger
text while a post or comment fits on the chain. Torq's own replies are still
written and read the Quitter way: section 12 is the work to move them.

1. **Reader and word search** (next version): read `tqc1` threads next to
   Quitter replies, merged into one tree; register the `tqc1` Hub alert; write
   the start of the text into the description of new posts, replies and Revs;
   a word search over posts and comments. Still write Quitter replies. Users
   update before anyone writes the new format.
2. **Imported sections**: Q-Tube, Subscreen and Q-Mintership sources and their
   cards, sheet and post-page section; Hub reviews on Q-App cards.
3. **Writer** (a version or two later): new replies, Rev replies and comments
   on things whose app reads the standard are `tqc1`. Replies to old replies
   use the older-comment key (standard, section 13).
4. **Simplify**: old threads get their whole shape from one search of every
   Quitter reply (3,235 rows, 79 ms), refreshed with `after=`, so the walk and
   most of its caches go.
5. **The standard**: publish the spec with the reference module, then add it
   to Subscreen, SubWire, Q-Mintership and Q-Tube (reading their old comments
   too). Hub could show `tqc1` comments beside its reviews.

Quitter users stop seeing new replies from Torq at step 3. Users of a Torq
older than step 1 miss them too, which is why step 1 ships a version ahead.

## 10. Found on the way

- **Subscreen** keys its Q-Tube-format comments by the video's `commentsId`,
  so its 10 comments never show in Q-Tube. It should key them by the metadata
  identifier, as Q-Tube does, or move to `tqc1`.
- **Q-Tube's answers to SuperLikes** use the comments' names
  (`…_reply_{last 6 of the SuperLike}_…`). Readers keep only answers whose
  comment is in the thread, as Q-Tube's comment section does.
- **Q-Tube** no longer shows its 772 comments from before 2025-04-06. Their
  key is 12 characters of the identifier, 3 of them random, so they can't be
  matched to a video safely; not worth importing.
- **Torq, `subscreenRating.ts`**: reads one page of 100 in `LATEST` mode, takes
  the first `score:` it finds, and can't clear a rating.
- **Torq, `qmintership.ts`**: `searchJson` reads a single page; comment counts
  use other time windows than Q-Mintership; `loadComment` checks less than
  Q-Mintership does and only for pending decisions.
- **Older Core** didn't pass descriptions of on-chain resources to other
  nodes, which is probably why 19% of on-chain replies older than six months
  still have none on this node.

## 11. Decisions

Settled:

1. Torq writes only `tqc1`. It reads each app's older comments and answers
   them in `tqc1` (standard, section 14); they show in that app once it reads
   the standard.
2. No titles, in posts or comments. Search uses the description: the start
   of the text and its keywords.
3. Short is shown: text is larger while it fits on the chain, and posts and
   comments stored there show larger in the feed.

Open:

4. Likes on comments in a later version (`tqr1` in CHAIN_COMMENT), not in v1?
5. Step 3 ends new Torq replies in Quitter, and in Torqs older than step 1.
   Fine to drop?

## 12. Moving Torq's own replies: the work

Mapped on 2026-12-09 (file:line in the `torq-standard` branch).

**Reading `tqc1` replies next to Quitter's**

- One merge point reaches the thread, the counts and the hover list:
  `loadCachedReplyChildren` (`utils/listReplyChildren.ts:226`), after its
  paging loop and before `sortReplyMetas`. Merging inside a page would break
  the page-size checks (`listReplyChildren.ts:221`,
  `useConversationThread.ts:1032`).
- It only gets `parentId`; the subject needs the root post's name and
  identifier. `PostPage` knows them (`useConversationRoot.ts:212-223`) but
  doesn't pass them on, so a small registry from root to subject is needed.
- Two more places: the hover list's miss path (`useReplyThread.ts:197`), and
  the body fetches (`useConversationThread.ts:446`, `useReplyThread.ts:71`),
  which must skip rows that already carry their text or fetch with the row's
  service.
- Each row becomes a reply whose `location.identifier` is its parent's full
  identifier: the threads drop or move rows otherwise (`replyThread.ts:273`,
  `344`, `452`; `useReplyThread.ts:221`). An answer to a Quitter reply names
  it in `body.parent`.
- Counts: the feed batch (`feedCounts.ts:309`) gets a COMMENT kind grouped by
  subject, merged before `primeReplyChildren`.
- About twenty places read replies as DOCUMENT (`useReplyThread.ts:83, 340`;
  `useConversationThread.ts:197, 324, 471, 1080`; `replyThread.ts:673, 692,
  1063-1104`; `replyAncestry.ts:145, 279`; `postQdn.ts:1629-1946`;
  `BookmarksPage.tsx:400`; `QuotedPostEmbed.tsx:118`; `editHistory.ts:125`;
  and others) and about twenty assume the Quitter identifier shape.

**Writing them**

- `publishReply` (`postQdn.ts:1299`) only gets the parent's identifier, name
  and group. It also needs the root post and the parent's service, passed
  from `Post.tsx:3140` through `SocialApp.tsx:532, 1276`, `PostPage.tsx:297`
  and `ReplyThread.tsx:816`.
- Edits always publish DOCUMENT (`postQdn.ts:2839`); deletes go through
  qapp-core's `deleteResource`, which can't add `~tqc1~~x~`.
- Group replies stay DOCUMENT: COMMENT can't hold encrypted data. Skip the
  merge whenever a group is set.

**Around them**

- Likes and SuperLikes key on the identifier (and author), so they work for
  `tqc1-…`. Like alerts and the profile's Likes tab search DOCUMENT replies
  only (`likeNotifications.ts:40-49`, `likedPosts.ts:228-238`).
- Hub alerts (`useMentionNotificationRegistration.ts:383-544`) need a COMMENT
  filter on `~r:{key}~` and `~@:{key}~`; their link opens
  `post/{name}/{identifier}` (`useIframeListener.tsx:107`). The in-app list
  polls DOCUMENT (`notificationQueries.ts:31, 62, 142`) and stores no service.

Order: the reader, the counts and the alerts in one version; the writer in
the next, behind one switch.
