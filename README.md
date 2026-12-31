# Torq

Torq is a Quitter-compatible social Q-App for [Qortal](https://qortal.org). It runs in Qortal Hub and Qortal GO, and it stores posts, follows, likes, and media on QDN. There is no central server and no extra account beyond a Qortal name.

Quitter was missing daily essentials: a reliable mobile composer, real paragraph breaks, playable embeds, polls, GIFs, bookmarks, and a feed that felt at home in Hub 3.0. Torq keeps the same QDN identity as Quitter so existing posts and follows still appear, then adds those pieces on top.

Open it as `qortal://APP/Torq` after you publish the zip from this repo. Source lives on Gitea: [gitea.qortal.link/simon/Torq](https://gitea.qortal.link/simon/Torq). The version in Settings is **2.0.0**.

---

## Quitter compatibility

Torq does **not** start a new social network. It reads and writes the same Quitter resources on QDN.

- App identity stays `quitter` so Hub, GO, and older Quitter clients keep finding the same data.
- Post, reply, repost, follow, and like identifiers stay on the original Quitter scheme.
- A post published in Torq is a Quitter post. A follow in Torq is a Quitter follow.
- Features Quitter cannot render still publish as extra JSON and, where needed, a `qortal://APP/Torq/...` link so the post remains readable there.

If someone is still on original Quitter, they see the text, images, videos, and links. Quitter hides GIFs and attached files, ignores polls, and shows only the first four photos, so posts with any of those also carry a `qortal://APP/Torq/post/...` link that opens the full post in Torq. On Torq that link stays hidden.

Quitter also leaves out any post of 5 MB or more. Torq shrinks photos until the post fits. Where WebP is not available, as on iPhone, it saves them as JPEG.

---

## What Torq adds

### Revs

Revs are Torq's stories: a photo, or a video up to a minute long, with captions, stickers, and drawing on top. They stay in the top bar for 7 days and are kept on QDN after that.

- **Top bar:** your avatar with a **+** sits where the Torq logo and slogan were on Home. People with Revs from the last 7 days line up next to it, unwatched first and the people you follow first among them. A gold ring that gently shimmers means unwatched; a quieter, still gold means watched. Watched state stays on your device.
- **Fully fetched first:** Torq downloads each Rev in full in the background, poster and video included, and only then shows that person. A tap plays at once.
- **New Rev pop-up:** while you scroll Home, a "New Rev from" pill shows when someone you follow posts one. Tap it to watch.
- **Rings everywhere:** every avatar gets the same gold ring (posts, replies, profiles, lists, mentions, and your own, which shows the moment you post). Tapping a ringed avatar plays that person's Revs, again as often as you like; inside a Rev, tap the avatar to see it full size.
- **Viewer:** a Rev grows out of the avatar you tap. Tap right or left to move, hold to pause, swipe sideways to turn to the next person, and swipe down to close. Arrow keys and Space work on a desktop. In Hub a Pause button sits by ⋯, and a click in the middle plays on. Paused or playing, the name, buttons and reply bar step aside unless the mouse moves or rests over them, so Space pauses on a clear picture. Videos start muted. On a phone in Qortal GO the viewer, and the editor, ask for full screen (`SET_FULL_SCREEN`) while open, as do Subwire articles, document previews, the photo viewer, and upright video; full screen ends when the last of them closes, and a GO or Hub without it simply doesn't answer. When GO ends full screen itself (`FULL_SCREEN_CHANGED`, sent on Android Back), Torq closes the newest of those views, or first a sheet or menu open over a Rev, and the editor closes its open tool or asks before discarding. The viewer pauses whenever Torq is not on screen, including when Hub shows another tab (an IntersectionObserver notices the hidden frame), so a Rev never plays or counts as watched unseen. Stickers are tappable: a link opens, a mention opens the profile, a poll takes your vote. The menu copies the Rev's link (`qortal://APP/Torq/rev/…`), edits or deletes your own, or hides someone in Torq.
- **Likes:** double-tap a Rev, or use the heart. Likes are the same QDN documents posts use, keyed by the Rev's identifier, so everyone sees the count. On your own Rev the heart lists who liked it. A Rev can swap the heart for an emoji of the poster's choosing (`likeEmoji` in its document); a like is the same either way.
- **Replies:** swipe up, or tap "Reply to", for a sheet with the Rev's replies (newest first), a reply box, and quick reactions. On a phone, drag the sheet down from anywhere to close it. Each reply is a small public DOCUMENT under the replier's name (`REV_REPLY` entity, parented to the Rev). You can delete your own.
- **One approval for likes:** double-tap likes and quick reactions don't ask Qortal one at a time. They count straight away and wait on the device, per account. When the viewer closes, a summary lists them and one `PUBLISH_MULTIPLE_QDN_RESOURCES` request saves them all. Anything not approved waits as "Rev likes need your approval" at the top of Notifications and in Hub's notifications panel, with the bell dot on, until it is approved or discarded. The heart button and typed replies still ask right away.
- **Opening the editor from outside:** `qortal://APP/Torq/rev/new` opens the Rev editor over Home (signed in with a name), and Qortal GO can post `{ action: 'OPEN_REV_COMPOSER', requestId, file }` to start it from a shared photo or video. Only frames above Torq are listened to, and the file goes through the editor's usual checks.
- **Notifications:** a reply to your Rev, or a mention in someone's Rev, shows in Hub and on the Notifications page. Reply alerts open the Rev with its replies showing (`qortal://APP/Torq/rev-reply/…`).
- **Loading:** a Rev you open jumps the background download queue, shows its picture blurred with how much has arrived, and says so if it can't be played. It pauses while Qortal asks about a poll vote or a delete.
- **Profile tab:** every profile has a **Revs** tab with a month calendar (round pictures on days with Revs). Under it, one day's Revs at a time: the newest day, or the day you tap, marked in blue. It loads only that day, however many Revs someone has.
- **Editor:** frame the photo or video with drag and pinch, then add:

  - captions in five styles, which turn and resize with two fingers or a corner handle and snap straight and centred, with a text colour and a background colour of their own (either can be picked straight off the photo)
  - stickers: @mentions, Qortal link cards, GIFs from the GIFs Q-App, emoji, and one poll
  - up to four photos on top, which move, resize and turn like stickers; tap one to bring it to the front, send it to the back under captions and stickers, or put it behind the main photo. Each is published with the Rev as IMAGE `<rev>_i<n>` (one approval still), baked into the poster, and waited for before the Rev shows; older Torq versions show the Rev without them
  - drawing with a pen, marker, neon, or eraser
  - the like button's look: the heart, or any one emoji

  You can undo every step.

- **Editing a posted Rev:** **Edit Rev** sits in the ⋯ menu while you watch one of yours, and on the ⋯ in the corner of each of your Revs on your profile (a long press opens it too). Captions, stickers, photos, framing, the drawing and the like button can all change; an earlier drawing can be drawn over or rubbed out. **Save Rev** republishes it under the same identifier with one approval, so it keeps its link, likes, replies and day, and its photo or video is not uploaded again.
- **Deleting a Rev:** **Delete Rev** is in the same menus. The Rev goes the moment you confirm and comes back if Qortal's approval is declined. Delete also clears a Rev whose files no node holds any more, such as one posted from a public node that dropped it.
- **Torq post cards:** a link sticker holding a Torq post or reply link becomes a card with the author, the words and a small thumbnail of the post's first picture, in four looks (Postcard, Glass, Polaroid, Quote). The card keeps a validated snapshot inside the Rev (text, time, a thumbnail under 48 KB), so it shows at once; older Torq versions show their plain link card.
- **Posting video:** sharing mutes a video Rev at once and pauses it for the approval and upload, which can take minutes, so its sound never plays behind Qortal's windows. A declined or failed post plays it again. A reply or edit hidden while it publishes stops any video or song in it too.
- **Sets of Revs:** pick up to 10 photos or videos at once and arrange them in a strip (switch, add, remove with Undo, drag to reorder). One `PUBLISH_MULTIPLE_QDN_RESOURCES` request posts the set, files first and documents last; each Rev's description carries its place in the set (`rv1;i;6000;<setId>.<place>`), so everyone plays it in the chosen order. A retry after a partial failure reuses the same identifiers.
- **Drafts:** unfinished Revs save themselves in IndexedDB on this device (one draft per name, never on QDN). Closing the editor keeps them, an orange DRAFT tab on your bubble reopens them, and the editor's bin discards them.
- **Hide Revs** in Settings takes them out of the top bar and brings the logo and slogan back. It also stops all background Rev work (downloads, Rev notifications and their Hub alerts) and hides the profile Revs tab. Hiding a user removes their Revs everywhere at once; their replies and likes on Revs still show.

Revs are Torq-only. Quitter never searches the Rev identifiers, so they never show up there or in Q-Tube.

### Composer that works on mobile

Quitter’s composer was unreliable on phones: focus glitches, IME issues, and Enter not making a real paragraph. Torq uses a content-editable composer that:

- keeps the software keyboard stable
- inserts a visible paragraph gap when you press Enter
- supports mentions with `@` autocomplete
- lets you paste a Torq/Quitter post link to quote it, or publish a clean repost when the reply is only that link

### Media

- Up to **10 images** per post, rearrangable before publish (drag or arrows). Photos are sized so the post stays under Quitter's 5 MB limit
- Photos saved the way Quitter saves them, including JPEG, load in the feed
- **1 video** per post, including Q-Tube uploads. Video can fill the screen on a phone
- The composer shows the video as the post will: a Q-Tube card (title, channel, description, likes, SuperLikes) or just the player, chosen on the video. Uploads to a public post can be cards too; group videos stay the player. Long card descriptions have Show more
- Files and audio play in the post. The raw file address stays hidden. On Quitter the post shows a Torq link. The speaker on the music player mutes
- PDFs open in a preview inside Torq. The PDF viewer (about 1.6 MB) downloads with the first PDF, not with the app; if that download fails, Torq tries again once by itself, and Retry asks for it under a fresh address, since Hub's browser otherwise refuses a failed file until Torq reloads
- A single picture shows whole, in its own shape. On a wide screen (Hub on a desktop) it stops at 9:16; on a phone only past 1:3. A taller one shows its middle, with **Tap to see full image**
- A linked QDN picture that a reader's node hasn't fetched yet keeps a placeholder and waits for it (a few at a time), instead of failing; a real failure offers tap to retry
- Fullscreen image viewer: pinch / two-finger touchpad zoom, save, and swipe through a set
- Profile avatars open fullscreen from the user’s page

### Embeds

Paste a supported link into a post and Torq turns it into a card or player. The same post still carries a plain `qortal://` URL for Quitter.

| Link                                   | On Torq                                                                            | On Quitter                                    |
| -------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------- |
| Q-Tube video                           | Player, or a Q-Tube card with likes and SuperLikes                                 | Video link                                    |
| Subscreen                              | Playable / playlist preview                                                        | Link                                          |
| Subwire article                        | Opens in Torq, including its video or audio. You can like it or open it in Subwire | Link                                          |
| Q-Chat group                           | Group invite card                                                                  | Link                                          |
| Q-App or website, including deep links | Avatar, description, Hub-compatible rating                                         | Link                                          |
| Torq / Quitter post                    | Quoted post card with its music, files and pictures, or a repost                   | Link                                          |
| GIFs Q-App embed                       | Animated GIF                                                                       | Hidden by Quitter; the post shows a Torq link |

Deep links such as `qortal://APP/Subscreen/title/PLAYLIST/...` still preview the parent app, not a raw URL.

### GIFs

The composer has a GIF button that opens a picker against the community **GIFs** Q-App (`qortal://APP/GIFs/`), the same library used in GO 3.0 chat.

- Search and tag chips are client-side after one catalog fetch
- Masonry grid, most-used row, moderation list
- Selecting a GIF stores a QDN pointer (`IMAGE` + `gif-…`), not a re-upload
- The animation plays in the feed for other Torq users. On Quitter the post shows a Torq link
- Up to 4 GIFs per post; pasting a GIFs embed link also attaches it

### Polls

Create a multi-option poll on a post. Votes are optimistic in the UI and stored on QDN.

- Live percentages and voter avatars
- Hover on desktop, long-press on mobile, for who voted
- Picture choices sit in a grid, all in view
- **Who can vote:** only members of one of your groups (public or private), only accounts at a minting level or above, or both. Votes from anyone else aren't counted; the poll says who can vote and tells others why they can't
- **Results by:** one vote each (the default), or minter weight, where each vote counts by the blocks its voter has minted, as in Qortal's own polls
- On Torq the poll is interactive
- On Quitter the post shows a Torq link instead of a broken poll

### SuperLikes

Send QORT to the author of a post or reply, with an emoji and a message, the way Q-Tube's SuperLikes work but kept to Torq (Quitter doesn't show them).

- Like a post and a ✦ springs up beside the like count. It opens a sheet to pick the emoji (heart by default), the amount (1, 5, 10, 25 or any whole QORT) and a message
- Hub asks to approve the payment to the author, then the SuperLike document. The SuperLike shows on the post as soon as the payment is approved. If the second approval is declined, **Finish SuperLike** publishes it later without paying again
- A SuperLiked post gets a gold edge along the bottom that curves up its corners, and a row of the SuperLikers' avatars, each wearing their emoji. Hover (or tap on a phone) for the amount and messages. One avatar per person, however many they send
- A SuperLike only counts when its payment checks out on chain: a payment of at least 1 QORT from the sender's address to the author's, within ten minutes of the document. One payment counts once
- A SuperLike's message is also published as an ordinary reply, in the same approval as the SuperLike. It can be replied to, liked and counted like any reply, and shows in gold (emoji and amount) in threads and the reply hover once its payment checks out. It leaves out the reply-notification marker, since the SuperLike notification already carries the message; Quitter shows it as a plain reply
- Discover has a **SuperLiked** tab, latest first. The author gets a gold notification, and a Hub or GO alert when notifications are on
- On QDN: a `DOCUMENT` under the sender's name, `hash("superlike") + hash(post) + 8 random characters`. The emoji is its title, and the description carries the payment signature, the post, the author, and a `~sl<hash(author)>~` marker the author searches for

### Bookmarks

Save posts to QDN-backed bookmarks, organize them into folders, and open them from the Bookmarks page. Folder marks show on the post menu. On a phone, swipe sideways on the bookmarks to move between folders, in the order their cards show.

### Profiles, bios, and names

- Profile button uses the **current account avatar**, not a generic person icon
- Name switcher at the top of Settings. On desktop, turn on **Name switcher on Home** to show it in the corner of the left panel instead, with transparent avatars for the chosen name
- Longer names ellipsis in the picker; the menu arrow points up
- Click a profile avatar to view it fullscreen
- On a phone, swipe sideways on a profile to move between its tabs. The tabs scroll when they don't fit (with Sub Posts on, for example) and keep the open one in the middle. Switching tabs keeps the profile in place, and Back (in Hub and GO too) leaves the profile instead of stepping through its tabs. A swipe right on the first tab goes back
- Bios keep paragraph breaks
- `qortal://` bio links open in a new tab; `https://` bio links copy so they can be opened in a web2 browser
- Cancelled names render as cancelled instead of looking like a normal account

### Conversations, Discover, and edits

- Reply threads show replies and replies to replies. The reply count includes those nested replies. A reply notification opens on that reply
- Discover lists creators, people, hashtags, and SuperLiked posts, and suggests tags as you type. Hashtag search includes replies, and Revs tagged in their captions
- A link can stay as a card or go back to text, and you can write under the card
- An edited post can show a quiet **Edited** mark next to the date. It stays off until you turn it on in Settings. QDN keeps the latest file, so the old wording is not still there to open. The mark shows that the post was edited, and when. Open it for the published and edited dates and the current message, which you can select and copy
- On a phone, a back button sits over the feed. It hides while you write a reply and the keyboard is open, so it does not cover Post
- A post that couldn't be fetched has **Try again**. Discover's keyboard has a Search key and closes after a search, and an × clears it
- Notifications filters scroll as a row on a phone, and the page pulls to refresh

### Feed, hide, and settings

Settings is a first-class page. Hub 3.0 is the default theme. Quitter, X, and White are there too. The version button at the bottom opens the changelog.

- Hide words and hide users **inside Torq only** — this is not a Qortal-wide block
- Hide a user from that user’s post menu
- View a hidden profile for this visit when you choose to
- Hidden posts do not leave holes in the feed
- Turn trending on or off
- Notification popup and sound toggles
- **Light or dark:** follow Hub (the default), or always dark or light on this device. Torq remembers Hub's theme and language for the tab, so its own Reload (after an update) never comes back in the node's default light theme
- Blocked users remain available from Settings

When trending is off, Notifications opens a scrollable preview under the right-rail button. **See all** opens the full Notifications page in the main column.

Copying text on a post selects the text. It does not open the post. Opening who liked, who replied, or poll voters also does not navigate away from the card. On mobile those panels drag down to close.

### Layout and Hub 3.0 look

- Hub 3.0 theme by default (Hub chat surfaces and soft blue); Quitter charcoal/Twitter-blue remains in Settings
- Main feed centered between the left and right rails
- Page headers hide while you read down and come back when you scroll up; on a phone they stay at the top, solid in GO where blur is off
- With Hide Revs on: subtle rotating slogans next to the Torq mark (click a slogan for the Torq manifesto) and the transparent home logo, where the Rev row sits otherwise
- On a phone, round buttons in the bottom-right corner in Qortal GO's style: the menu (a side bar with Home, profile, Notifications, Discover, Bookmarks, Settings, and your account), post or back, and scroll to top once you are far down. They are solid and fade in place as you scroll
- **Swipe to go back (phone):** every page over Home (Notifications, Discover, a profile, a post, Bookmarks, Settings, Subscriptions, blocked users) slides off to the right under the finger, as the side bar closes, over a dimmed app; let go a third of the way across, or flick, and it goes back as the Back button does. A pull in from the right edge is Android's predictive back: the page shrinks into a rounded card as the finger comes in and leaves once let go. Headers a page pins to the screen move with it. What's new, About Torq and SubWire articles close the same way. Where Qortal GO's system back gesture owns the screen edges, it keeps them
- **Swipe between tabs (phone):** Home's Everything and Following, Discover's Creators, Users and Hashtags, the Notifications filters, profile tabs, and bookmark folders all follow the finger sideways. The next tab's name rides in beside the content and fills in once letting go will open it; the new tab comes in from that side. On the first tab, a swipe right goes back instead. Rows that scroll sideways, players, sliders and text fields keep their own gestures

### Speed on Qortal

Likes, replies, poll votes, and deep-link opens are tuned for Hub and GO: coalesced QDN searches, short session caches, and fewer unlimited searches. The goal is that a phone on GO 3.0 feels as fast as original Quitter, not slower.

---

## What stays from Quitter

These already lived on QDN and still do:

- Public posts, replies, and reposts
- Likes and follows
- User profiles, followers, and following
- Hashtag search and trending
- Private encrypted group posts
- Block list
- Light / dark mode from the host UI
- `qortal://APP/Quitter/post/{name}/{id}` links, which Torq also understands

---

## Requirements

- [Qortal Hub](https://github.com/Qortal/Qortal-Hub) or [GO 3.0](https://gitea.qortal.link/simon/GO-3.0) — Torq is a Q-App, not a standalone website
- A **Qortal name** to publish, follow, like, vote, or bookmark
- Node.js ≥ 18 and npm for local development

---

## Develop and publish

Clone Torq from Gitea. Do not clone Quitter and expect this app.

```bash
git clone https://gitea.qortal.link/simon/Torq.git
cd Torq
npm install
npm run dev
npm test
npm run qortal
```

`npm run qortal` writes `Torq.zip` at the project root, with `index.html` at the zip root. Publish that zip in Hub as the **Torq** app. Do not run `npm run initialize` unless `src/qapp-config.ts` is present — that file holds the shared Quitter salt.

Push updates to the Gitea remote named `gitea`. A remote named `origin` in an older checkout may still be the Quitter repository.

Deep links:

```
qortal://APP/Torq
qortal://APP/Torq/post/{name}/{identifier}
qortal://APP/Torq/user/{name}
```

Quitter post URLs keep working in Torq.

---

## License and lineage

Torq is built from [Quitter](https://github.com/Qortal/Quitter). The social graph on QDN remains the Quitter graph. New Torq-only fields (polls, GIFs, bookmarks, pins, hide lists, theme) are additive so older clients can ignore them.
