/**
 * Torq's public version and the notes shown at the bottom of Settings.
 * Add a new release at the top when the app changes in a way people will notice.
 * Keep `version` in package.json the same as TORQ_VERSION.
 */
export const TORQ_VERSION = '1.7.6';

export interface TorqReleaseSection {
  /** A short heading, such as "Video and files". */
  title: string;
  notes: string[];
}

export interface TorqRelease {
  version: string;
  date: string;
  title: string;
  summary: string;
  /** Notes in one list. A large release can group them in `sections` instead. */
  notes?: string[];
  sections?: TorqReleaseSection[];
}

/** A release's notes as sections; a flat list becomes one untitled section. */
export function releaseSections(release: TorqRelease): TorqReleaseSection[] {
  if (release.sections?.length) return release.sections;
  return release.notes?.length ? [{ title: '', notes: release.notes }] : [];
}

export const TORQ_CHANGELOG: TorqRelease[] = [
  {
    version: '1.7.6',
    date: '14 November 2026',
    title: 'Arrange everything in a post, and share Revs',
    summary:
      'Photos, GIFs, video, audio, files, polls and quoted posts can be moved around a post like link cards. Share a Rev to the feed as a card. New posts from people you follow no longer send a notification unless you turn it back on, and Hub’s alerts open Torq. Q-Share collections show as cards in their own look.',
    sections: [
      {
        title: 'Arranging a post',
        notes: [
          'Everything under your text can now change places, not only link cards: the photos, GIFs, a video or Q-Tube and Subscreen video, audio, other files, a poll and a quoted post. Use the arrows above each one, or drag it by its handle on a computer.',
          'Your post shows them in the order you chose. Older posts keep the order they always had.',
          'The arrows on a GIF no longer swap it with a photo.',
        ],
      },
      {
        title: 'Sharing Revs',
        notes: [
          'Share a Rev to the feed with Share to feed in the ⋯ menu while watching it, or in the ⋯ on your own Revs on your profile.',
          'It opens a new post with the Rev as a card: its picture with the captions, its colours, who made it, how long it is, its likes and replies, and a Watch button.',
          'The card shows and plays even if you turned Revs off.',
        ],
      },
      {
        title: 'Notifications',
        notes: [
          'Settings → Notifications has a new switch, Hide posts from people you follow. It starts on, so you no longer get a notification each time someone you follow posts. Replies to your posts and mentions still notify you.',
          'Turn it off to get those notifications back. It is saved with your other settings on QDN.',
          'Hub’s alerts for mentions, replies and posts from people you follow now show Torq’s logo and open Torq. They used to show Quitter’s and open Quitter.',
        ],
      },
      {
        title: 'Q-Share collections',
        notes: [
          'A shared Q-Share collection or folder shows as a card in the collection’s own look: Music with album sleeves and the first five tracks playable in the post, Cinema with posters on a dark billboard, Library with its books on a shelf, and Album with a wall of pictures.',
        ],
      },
      {
        title: 'Also',
        notes: [
          'The Torq logo in What’s new is built into the app, so it no longer goes missing.',
        ],
      },
    ],
  },
  {
    version: '1.7.5',
    date: '1 November 2026',
    title: 'Cards and text in your order, and an Unfollowed tab',
    summary:
      'Change the order of link cards in a post and write text between them. Notifications has an Unfollowed tab with real dates. A reply you sent no longer comes back as a draft, and Show more only appears when it hides something.',
    sections: [
      {
        title: 'Arranging cards and text',
        notes: [
          'Add two or more link cards to a post, such as Q-Shop products, Q-Apps, websites, SubWire articles, channels or group invites, and you can change their order. Use the arrows above each card, or drag it by its handle on a computer.',
          'Write between your cards. With two or more, there is a place to type between each pair, with bold, lists and the rest. Moving a card leaves the text where it is.',
          'A link pasted under or between cards makes its card right there, with the text after the link under it.',
          'A post now shows its cards in the order of its links, whatever kind they are. Before, group invites always came first, then articles, then the rest.',
          'A link to an app no longer loses its card when a longer link to the same app comes before it.',
        ],
      },
      {
        title: 'Notifications',
        notes: [
          'Notifications has a new Unfollowed tab. Followers now shows only people who followed you.',
          'Unfollows come from Qortal itself, so they show the time they happened, include ones from before this update, and match on every device. Blocking someone no longer looks like they unfollowed you.',
        ],
      },
      {
        title: 'Drafts',
        notes: [
          'A post or reply you have sent no longer comes back as a draft.',
          'While a draft waits, a small orange Draft tab sits on the Post button, or on the reply button of the post you were answering.',
          'The ✕ throws a draft away. Clicking outside the window or pressing Escape keeps it.',
          'Start writing in the field at the top of Home on a computer and an ✕ appears there to clear it.',
        ],
      },
      {
        title: 'Reading and writing',
        notes: [
          'A post or reply only a little over the old limit now shows in full, with no Show more.',
          'Show more no longer appears when it would change nothing, as it could on formatted text or text under a card.',
          'Text under a card keeps its line breaks. Lines used to run together.',
          'In the post window, the Public picker and Post button stay on one line with the icons.',
        ],
      },
    ],
  },
  {
    version: '1.7.4',
    date: '29 October 2026',
    title: 'Drafts that wait for you, and quicker name switching',
    summary:
      'Close a post or reply by mistake and it is still there when you open it again. The names you used last stay at the top of the name switcher, and switching keeps you on the page you were on. Saving photos works in the new test version of Qortal Hub.',
    sections: [
      {
        title: 'Drafts',
        notes: [
          'Close a new post or a reply before sending it, and it is still there when you open it again: the text and its formatting, photos, videos, files, a poll or a quoted post.',
          'A reply’s draft belongs to the post you are answering, so starting a reply somewhere else doesn’t lose it.',
          'Drafts last until Torq is closed or reloaded. Sending the post clears its draft, and the ✕ in the post box throws one away.',
        ],
      },
      {
        title: 'Switching names',
        notes: [
          'The names you used last, up to five, stay at the top of the name switcher, with a line between them and the rest.',
          'Switching to another name keeps you on the page you were on. Before, Torq jumped to that name’s profile.',
        ],
      },
      {
        title: 'Q-Shop cards on a phone',
        notes: [
          'On a phone, the shop under a product or collection runs across the whole card, so its name and stars aren’t squeezed beside the picture.',
          'An auction’s end date wraps onto a second line instead of being cut off, and so does a shop’s rating.',
        ],
      },
      {
        title: 'The new test version of Qortal Hub',
        notes: [
          'Saving a photo works. Torq said “Image saved”, but nothing was saved. Hub now asks first, then lets you choose where the photo goes.',
          'Torq tells Hub which page you are on, so Hub’s Back button and address bar can follow it.',
        ],
      },
    ],
  },
  {
    version: '1.7.3',
    date: '26 October 2026',
    title: 'Q-Shop cards, and replies from people you hid',
    summary:
      'Shops, products, collections and names for sale shared from Q-Shop or Q-Shop+ show as cards with pictures, prices and ratings. Replies from people you hid fold into a row you can open, and their SuperLike messages always show.',
    sections: [
      {
        title: 'Q-Shop and Q-Shop+ links',
        notes: [
          'A shared shop shows its logo, description, star rating, where it is and ships to, what it takes as payment, and how many products it has.',
          'A shared product shows its picture beside the title, the QORT price first with other prices smaller, the old price on a sale, and its auction’s starting bid and end date.',
          'A shared collection shows its picture, description, how many products it has and the lowest price.',
          'A shared name for sale shows its avatar, the seller, the price, or the leading bid and end date of its auction, and what is published under it.',
          'Links naming Q-Shop work the same as Q-Shop+ ones, and open in the app they name.',
        ],
      },
      {
        title: 'Replies',
        notes: [
          'A reply from someone you hid now shows as a small “Reply from someone you hid” row with Show, in the thread and when you hover the comment count, instead of a loading ghost that disappears.',
          'A SuperLike’s message always shows, even from someone you hid, once its payment checks out.',
          'Replies on a post you made under any of your names show in full, even from people you hid. Before, only the name you were using counted.',
          'A reply that quotes a post with five or more photos shows six of them in Hub, with “+N” for the rest. On a phone it still shows four.',
        ],
      },
      {
        title: 'Profiles and articles',
        notes: [
          'A website or Q-App link in a bio shows as a small card with its icon and title.',
          'SubWire articles with more than ten pictures now show all of them. The eleventh picture onwards didn’t load before.',
          'A Qortal link written as code in a SubWire article now opens in a new tab.',
        ],
      },
    ],
  },
  {
    version: '1.7.2',
    date: '24 October 2026',
    title: 'Vote tags deeper in threads, and full file titles',
    summary:
      'Replies to replies under a poll show what their author voted, shared files keep the version number in their title, and the likes and comments lists no longer get cut off at the top of the screen.',
    notes: [
      'Under a poll, replies to replies now show what their author voted, as direct replies already did. Before, the tag disappeared below the first level of the thread.',
      'A shared file keeps its whole title. A Q-Share link titled “GO 3.0 v0.0.19” showed as “GO 3.0 v0.0”, because Torq took the “.19” for a file extension. Posts you have already made show the full title too.',
      'Hover a like, repost or comment count on a post near the top of the screen and its list now opens downwards, instead of being cut off under the header. If there is no room either way, the list scrolls.',
    ],
  },
  {
    version: '1.7.1',
    date: '16 October 2026',
    title: 'New replies show up, and SuperLiked fills in',
    summary:
      'Replies other people post now appear without restarting Torq, the SuperLiked tab no longer comes up empty for people who hide or block someone, and Torq keeps Hub’s light or dark mode when it reopens.',
    notes: [
      'A reply someone posts under a reply, such as their SuperLike message, now shows in the thread and in the reply count. Torq used to remember each reply list until it was restarted.',
      'Replies, likes and reposts that take a minute or two to reach the network are no longer missed while you scroll the feed.',
      'Discover’s SuperLiked tab showed nothing at all if one of its posts was from someone you hid or blocked. Now only that post is left out.',
      'On a phone, Discover’s four tabs fit side by side again instead of one tab filling the row.',
      'When Torq reopens on its own, such as after GO restarts it or a link opens it in a new tab, it keeps Hub’s light or dark mode and language. A light Hub could get a dark Torq.',
      'The home feed is full width while its posts load, instead of starting as a narrow strip.',
    ],
  },
  {
    version: '1.7.0',
    date: '13 October 2026',
    title: 'SuperLikes, and who can vote in a poll',
    summary:
      'Send QORT to the author of a post or reply you love, with an emoji and a message. SuperLiked posts get a gold edge and show who SuperLiked them, and Discover has a new SuperLiked tab. Polls can now be limited to a group or a minting level, and counted by minter weight.',
    sections: [
      {
        title: 'SuperLike a post',
        notes: [
          'Like a post or reply and a ✦ springs up beside the like count. Tap it to SuperLike: pick an emoji (the heart unless you choose another), an amount of QORT, and a message if you like.',
          'Hub asks you to approve the payment to the author, then the SuperLike. Your SuperLike shows on the post the moment the payment is approved.',
          'If the second approval is declined, your payment isn’t lost: tap ✦ again and Finish SuperLike publishes it without paying twice.',
          'You can SuperLike the same post again. The ✦ stays filled once you have.',
        ],
      },
      {
        title: 'On SuperLiked posts',
        notes: [
          'A SuperLiked post gets a soft gold edge along the bottom, round its corners.',
          'Under it, each person who SuperLiked it has a small avatar wearing the emoji they chose. Hover one to see what they sent and their messages; on a phone, tap it.',
          'Someone who sends more than one still has one avatar, with their newest emoji and their total.',
          'A SuperLike’s message is also posted as your reply, marked in gold with the emoji and amount. People can reply to it and like it, and it shows when you hover the reply count, like any other reply.',
          'Only SuperLikes whose payment reached the author count, so they can’t be faked.',
        ],
      },
      {
        title: 'Discover and notifications',
        notes: [
          'Discover has a SuperLiked tab: posts people sent QORT to, the most recently SuperLiked first.',
          'When someone SuperLikes your post, a gold notification shows who, the emoji, the amount and their message. It sits under Likes in Notifications, and Hub or GO alerts you too when notifications are on.',
        ],
      },
      {
        title: 'Polls',
        notes: [
          'Who can vote: limit a poll to the members of one of your public groups, to accounts at a minting level or above, or both. Search your groups when you have many. Votes from anyone else aren’t counted.',
          'The poll shows everyone who can vote, and tells someone who can’t why, such as their level.',
          'Results by Minter weight counts each vote by the blocks its voter has minted, as Qortal’s own polls do. One vote each is still the default.',
        ],
      },
      {
        title: 'Also',
        notes: [
          'The ⋯ menu on a post no longer offers Follow for someone you already follow. Unfollow them from their profile.',
        ],
      },
    ],
  },
  {
    version: '1.6.2',
    date: '11 October 2026',
    title: 'A clear view when you pause a Rev',
    summary:
      'In Hub, pausing a Rev with Space now shows the Rev on its own. Move the mouse to bring the name and buttons back.',
    notes: [
      'In Hub, Space pauses a Rev with the name, buttons and reply bar out of the way, so the photo or video is all you see. Move the mouse and they come back for a moment; hover over them and they stay.',
      'Long answers on a Rev poll now wrap onto a second line instead of being cut off, and the vote share always shows in full.',
      "A second name on an account no longer shows the main name's subscribers, Subscribe button or Sub Posts on its profile.",
    ],
  },
  {
    version: '1.6.1',
    date: '11 October 2026',
    title: 'PDF previews',
    summary:
      'A PDF preview that couldn’t load the first time now loads when tried again.',
    notes: [
      'When the PDF preview can’t load at first, Torq tries again by itself, and Retry now works too. Before, it kept failing until Torq was opened again.',
    ],
  },
  {
    version: '1.6.0',
    date: '11 October 2026',
    title: 'Swipe to go back, swipe between tabs, and edit your Revs',
    summary:
      'On a phone, slide any page away to go back, or pull in from the right edge as with Android’s back. Swipe between Everything and Following on Home, and through the tabs of Discover, Notifications, profiles and your bookmark folders. Change or delete a Rev after posting it, and a profile’s Revs tab shows one day at a time.',
    sections: [
      {
        title: 'Swipe to go back',
        notes: [
          'On a phone, slide Notifications, Discover, a profile, a post, Bookmarks, Settings or any other page off to the right to go back, the way the side bar closes. It follows your finger, and a quick flick is enough.',
          'Or pull in from the right edge of the screen, as with Android’s back gesture: the page shrinks back as your finger comes in, and goes once you let go. Where Qortal GO’s own back gesture has the screen edges, it works as before.',
          'What’s new, About Torq and SubWire articles close the same way.',
        ],
      },
      {
        title: 'Swipe between tabs',
        notes: [
          'Swipe left on Home for Following, and right for Everything.',
          'Swipe through Creators, Users and Hashtags in Discover, the Notifications filters, the tabs of a profile, and your bookmark folders.',
          'The page follows your finger, with the name of the tab you are heading to riding in beside it. It fills in once letting go will open that tab.',
          'Swiping right on the first tab goes back instead.',
        ],
      },
      {
        title: 'Edit your Revs',
        notes: [
          'Change a Rev after posting it: Edit Rev is in the ⋯ menu while you watch one of yours, and on the ⋯ in the corner of each of your Revs on your profile.',
          'Captions, stickers, photos, framing, the drawing and the like button can all be changed. A drawing from before can be drawn over, or rubbed out with the eraser.',
          'Save Rev puts it back in place with one approval. It keeps its link, likes, replies and day, and its photo or video isn’t uploaded again.',
          'Delete Rev is in the same menus. A long press on one of your Revs on your profile opens them too.',
          'A deleted Rev goes the moment you confirm, and comes back if Qortal’s approval is declined. Delete also clears away a Rev whose files no node has any more, such as one posted from a public node that dropped it.',
        ],
      },
      {
        title: 'Revs tab and watching',
        notes: [
          'Under the calendar, a profile’s Revs tab shows one day at a time: the newest day, or the day you tap, marked in blue. It loads far less, however many Revs someone has.',
          'In Qortal Hub, a Pause button sits by ⋯ while you watch, and Space pauses too. While paused, the name and buttons stay on screen; click the middle of the Rev to play on.',
          'The name and buttons also stay up while the mouse is over them.',
        ],
      },
      {
        title: 'Posting video',
        notes: [
          'A video Rev goes quiet as soon as you share it, and holds still while it uploads, so its sound no longer plays behind Qortal’s approval. If posting doesn’t go through, it plays again.',
          'A video or song in a reply or edit stops while it posts, too.',
        ],
      },
      {
        title: 'Fixes',
        notes: [
          'Adding a poll to a post on a phone keeps the box for your question in view, ready to type in.',
          'On a phone, Watch on Q-Tube fits on the same row as the likes and SuperLike, with the Q-Tube logo in place of its name.',
          'The gold Rev ring around the avatar in “Reply to” is no longer cut off.',
        ],
      },
    ],
  },
  {
    version: '1.5.0',
    date: '8 October 2026',
    title: 'Video cards, tidier pictures, and Revs by hashtag',
    summary:
      'See a video in the composer just as it will post, as a Q-Tube card or just the player. Long screenshots no longer stretch posts, reposts in replies play their music and open their files, picture polls fit on screen, and hashtags find Revs.',
    sections: [
      {
        title: 'Videos',
        notes: [
          'A video you add to a post shows full size in the composer, just as it will look once posted. Watch it before you post.',
          'Choose Video card or Just the video right on it. The card shows the title, your channel, the description, likes and SuperLikes. The choice stays for your next video.',
          'Videos you upload through Torq can be posted as the card too, not only linked Q-Tube videos. Videos in group posts stay the player.',
          'Long video descriptions on Q-Tube and Subscreen cards have Show more, and Show less to close them again.',
        ],
      },
      {
        title: 'Pictures',
        notes: [
          'In Qortal Hub on a computer, a very tall picture, like a long screenshot, no longer stretches the post. It shows its middle, with “Tap to see full image” to see all of it. Photos, memes and phone screenshots still show whole.',
          'On a phone, pictures show whole as before. Only an extremely tall one, more than three times as tall as it is wide, shows its middle with “Tap to see full image”.',
          'A poll with pictures shows all its choices in a grid, so you can see them all and vote without scrolling sideways.',
        ],
      },
      {
        title: 'Reposts and music',
        notes: [
          'A post you paste into a reply shows its attachments: music plays, PDFs and files open, and its pictures and videos show, instead of a long link.',
          'Tap the speaker on the music player to mute, and again to get your volume back.',
        ],
      },
      {
        title: 'Revs by hashtag',
        notes: [
          'Searching a #hashtag in Discover shows the Revs with that tag in their captions, above the posts, with whose each one is.',
          'Hashtags on Revs count toward trending hashtags.',
        ],
      },
    ],
  },
  {
    version: '1.4.0',
    date: '7 October 2026',
    title: 'Drafts, sets of Revs, post cards, and photos',
    summary:
      'Make several Revs at once and post them together, pick up where you left off with drafts, put Torq posts on your Revs as postcards, and stick photos on top.',
    sections: [
      {
        title: 'Drafts',
        notes: [
          'An unfinished Rev saves itself on this device as you work. Close the editor any way you like, even with Android Back in Qortal GO, and nothing is lost.',
          'An orange DRAFT tab on your bubble at the top of Home brings it back exactly as you left it: the photo or video, framing, captions, stickers, drawing, and like button.',
          'The bin in the editor throws a draft away, after asking. Drafts stay on this device, one for each of your names.',
        ],
      },
      {
        title: 'Several Revs at once',
        notes: [
          'Pick up to 10 photos or videos at once; each becomes its own Rev.',
          'A row of small pictures under the Rev switches between them, adds another with +, and removes one with × (with Undo). Drag them, or long-press and drag on a phone, to change their order.',
          'Share them all with one approval. Everyone sees them in the order you chose.',
          'A very large set gets a size warning before it goes out. If posting stops part way, nothing is lost: share again to finish, and nothing is posted twice.',
        ],
      },
      {
        title: 'Torq posts on Revs',
        notes: [
          'Paste a link to a Torq post or reply into a link sticker and it turns into a card with the author, the words, and the post’s first picture.',
          'Tap the card to switch between four looks: Postcard, Glass, Polaroid, and Quote.',
          'People watching tap the card to open the post in Torq. Subscribers-only posts show as such, without their content.',
        ],
      },
      {
        title: 'Photos on Revs',
        notes: [
          'Photo in the sticker picker puts another photo on your Rev, up to four. Drag it, pinch or use the corner handle to make it small or big and turn it, and drop it on the bin to take it off.',
          'Tap a photo to send it to the front, to the back under your captions and stickers, or behind the main photo, so it can be the background when the main photo is made smaller.',
        ],
      },
      {
        title: 'Hiding and turning Revs off',
        notes: [
          'Hiding someone takes their Revs out of the top bar, the rings, and the “New Rev” pop-up at once. Their replies and likes on Revs still show.',
          'With Hide Revs on, Torq stops all work for Revs in the background, including downloads, Rev notifications, and Hub alerts for Revs, and the Revs tab leaves profiles.',
          'Torq’s alerts in Qortal Hub are kept up to date without ever being cleared first, so a refused update can no longer turn your alerts off.',
        ],
      },
    ],
  },
  {
    version: '1.3.1',
    date: '7 October 2026',
    title: 'Smoother Revs and pictures',
    summary:
      'Revs pause when you leave Torq’s tab, replies are easier to close, and a picture that was just published waits for itself instead of failing.',
    notes: [
      'Revs pause when you switch to another tab in Qortal Hub, and carry on where they were when you come back. A Rev can no longer play, or be marked watched, while you can’t see it.',
      'Replies to a Rev show the newest first. On a phone, drag the replies down from anywhere to close them; a long list scrolls back to the top first.',
      'A Rev you post is fetched straight away, so tapping your ring plays it at once.',
      'A picture in the feed that was published moments ago waits until your node has it, then shows, instead of “Failed to load”. If it really can’t load, tap it to try again.',
      'In Qortal Hub, a post with one picture shows the whole picture in its own shape, as it does on a phone.',
      'Qortal GO can open the Rev editor from its Home screen, or with a photo or video you share to Torq. The link is qortal://APP/Torq/rev/new.',
    ],
  },
  {
    version: '1.3.0',
    date: '7 October 2026',
    title: 'Revs',
    summary:
      'Share Revs: photos and short videos that sit at the top of Home for a week, with captions, stickers, drawings, and polls. Like them with a double tap, swipe up to reply, and find everyone’s Revs on their profile.',
    sections: [
      {
        title: 'Revs at the top of Home',
        notes: [
          'Your avatar with a + now sits where the Torq logo and slogan were on Home. Tap the + to make a Rev.',
          'People who posted Revs in the last 7 days line up next to it, with the people you follow first. A gold ring that gently shimmers means a Rev you have not watched; it turns a quieter gold once you have.',
          'Torq downloads each Rev in full in the background, so it plays the moment you tap it.',
          'While you scroll, a "New Rev from" pop-up says when someone you follow posts one. Tap it to watch.',
          'Avatars everywhere get the same gold ring: posts, replies, profiles, lists, and your own. Yours shows the moment you post a Rev. Tap a ringed avatar to watch that person’s Revs, again whenever you like.',
          'Hide Revs in Settings takes them out of the top bar and brings the logo and slogan back.',
        ],
      },
      {
        title: 'Watching',
        notes: [
          'A Rev grows out of the avatar you tap and shrinks back into it when you close it.',
          'Tap the right side for the next Rev and the left side for the one before. Hold to pause, swipe sideways to turn to the next person, and swipe down to close. On a desktop, use the arrow keys and Space.',
          'While a Rev plays, the name, buttons, and reply bar step aside so only the Rev shows. Tap the middle to bring them back.',
          'On a phone in Qortal GO, Revs take the whole screen while you watch or make one: GO’s bars step aside until you close them. This needs a GO version that supports it.',
          'Videos start muted. Turn the sound on once and it stays on. If the phone refuses sound for the next video, it plays muted instead of stopping.',
          'While a Rev loads you see its picture, blurred, and how much has arrived. A Rev that can’t be played says so.',
          'A Rev waits while Qortal asks about your poll vote or a delete.',
          'In Qortal GO, Android Back closes the Rev, or first the replies or menu you have open over it.',
          'Tap a sticker to open its link, a mention to open the profile, or a poll choice to vote.',
          'The menu copies a Rev’s link, deletes your own Revs, or hides someone in Torq.',
        ],
      },
      {
        title: 'Likes and replies',
        notes: [
          'Double-tap a Rev to like it, or use the heart. A relaxed double tap counts too, instead of skipping two Revs. Everyone sees how many likes a Rev has, and on your own Revs the heart shows who liked them.',
          'Swipe up, or tap "Reply to", to reply. Send a few words or a quick reaction such as 🔥 or 😂. Replies are public, and you can delete your own.',
          'Double-tap likes and quick reactions no longer ask Qortal one at a time. They count straight away and wait on your device. When you close the Revs, a summary lists them and Qortal asks once to save them all. The heart button still asks right away.',
          'If you say not yet, "Rev likes need your approval" waits at the top of Notifications, and in Hub’s notifications panel, until you approve or discard them. The bell keeps its dot until then.',
          'You get a notification, in Hub and on the Notifications page, when someone replies to your Rev or mentions you in one.',
        ],
      },
      {
        title: 'Revs on profiles',
        notes: [
          'Every profile has a Revs tab with a month calendar. Days with Revs show a round picture of that day’s newest one; tap a day to watch it.',
          'Under the calendar, a grid shows that month’s Revs, newest first. Long-press one of your own to delete it.',
          'Each Rev in the grid shows its likes and replies. Point at them to see who liked it, tap the heart to like it, or tap the bubble to read the replies and add one.',
        ],
      },
      {
        title: 'Making a Rev',
        notes: [
          'Pick a photo, or a video up to a minute long, then drag and pinch it to frame it.',
          'Write captions in five styles, in any colour, on a background of their own colour. Pick either colour straight off your photo. Drag captions anywhere, and turn or resize them with two fingers or the corner handle. They snap straight and to the middle.',
          'The photo stays the size you set while the keyboard is open, and a caption wraps on the Rev exactly as it did while you typed it.',
          'Add stickers: @mentions, Qortal links that show as cards, GIFs, emoji, and a poll.',
          'Draw with a pen, marker, neon, or eraser.',
          'Choose what your Rev’s like button shows: the heart, or any emoji. A double tap pops that emoji too.',
          'Undo any step, and drag anything onto the bin to remove it.',
          'Escape, or Android Back in GO, closes the tool you have open instead of asking to discard the Rev. A Rev holds up to 40 captions and stickers, and Torq says so when you reach that.',
        ],
      },
      {
        title: 'Everywhere',
        notes: [
          'Every × turns and tints red when you point at it, like the one on the new post window.',
          'On a phone in Qortal GO, Subwire articles, PDFs and other documents, full-size photos, and videos played upright also take the whole screen while open.',
          'On a phone, the bottom bar is gone: Home, your profile, Notifications, and Discover join Bookmarks and Settings in the side bar, with your account and name switcher at the top. Open it from the round menu button in the bottom-right corner, which carries the new-notifications dot, and swipe it away to close it.',
          'The round buttons match Qortal GO’s own: solid, with a fine edge and a soft shadow, the post button tinted. They fade and grow in place as you scroll, so they never slide across each other, and a scroll-to-top button joins them once you are far down a page.',
          'If Torq is updated while it is open, a part it can no longer load (such as a profile’s Revs tab) says so and offers Reload, instead of a Try again that could never work.',
          'If the emoji list can’t download, in the composer or the Rev editor, common emoji stay on offer and Try again really fetches it again.',
          'Your avatar keeps its real picture everywhere. The see-through version made for the desktop name switcher could spread to the top bar and Share Rev, which was most visible on the White theme.',
        ],
      },
      {
        title: 'Phones',
        notes: [
          'Swipe left or right on a profile to move between its tabs. When the tabs don’t fit, as with Sub Posts on, they scroll, and the open tab slides to the middle.',
          'Switching profile tabs no longer reloads the profile or jumps to the top, and Back leaves the profile instead of stepping through its tabs.',
          'Page headers stay at the top and slide away while you read down, then come back as soon as you scroll up. In Qortal GO they are solid, so text never shows through.',
          'In Qortal GO, Android Back closes photos, articles, and documents before it goes back a page.',
          'Notifications: the filters are a row you can scroll, and you can pull down to refresh.',
          'Discover: the keyboard shows a Search key and closes after a search, and an × clears the search.',
          'A post that couldn’t be fetched has a Try again button, and an empty Following feed offers to find people to follow.',
          'Lists react the moment you tap them, and hover effects no longer stay behind after a tap.',
        ],
      },
      {
        title: 'Qortal Hub',
        notes: [
          'Fixed: reloading Torq in Hub could bring it back in the light theme and keep it there. Reloads now keep Hub’s theme and language.',
          'Settings has a new Light or dark choice: follow Hub, which is the default, or always use dark or light on this device.',
        ],
      },
    ],
  },
  {
    version: '1.2.0',
    date: '28 September 2026',
    title: 'Cards, side panel, and replies',
    summary:
      'Videos and files keep downloading in the side panel while you read, links to other Q-Apps get their own cards, and reply threads load faster and more reliably.',
    sections: [
      {
        title: 'Side panel',
        notes: [
          'Every video that is still fetching has a button that moves it to the side panel, so you can keep scrolling. This includes videos in Subscreen and Q-Tube cards.',
          'PDFs, images, text, audio, and other files can keep fetching in the side panel too. When one is ready, the side panel says so, and you open it from there.',
          'A text file preview opens right away and shows how far along it is.',
        ],
      },
      {
        title: 'Q-Tube, Subscreen, and Q-App cards',
        notes: [
          'A Q-Tube video can show as a card with its title, channel, description, and length. Like it, send a SuperLike in QORT with an optional message, or watch it on Q-Tube.',
          'Hover the like or SuperLike button on a Q-Tube card to see who liked the video and who sent a SuperLike, with the amount and their message.',
          'When you post a Q-Tube link, Torq asks whether to show the video card or just the video, and remembers your choice.',
          'Subscreen links show a card with the poster, genres, and average rating. You can rate the title from 1 to 10 without leaving Torq.',
          'Links to Q-Share, Q-Blog, Q-Mail, Q-Fund, Q-Assets, Q-Podcasts, Q-Music, and Q-Shop show their own cards, each with a button that opens that app.',
          'Subwire articles show who liked them.',
        ],
      },
      {
        title: 'Replies and the feed',
        notes: [
          'Reply threads show each level as soon as it loads. A reply that is slow to arrive is marked as loading and tried again. A reply is no longer counted twice.',
          'The feed loads more posts before you reach the bottom, and like, repost, and reply counts appear sooner. A count that fails to load is tried again instead of showing 0.',
          'The new posts notice works on Following, and notifications refresh without redrawing the page.',
        ],
      },
      {
        title: 'Posting',
        notes: [
          'Text you write under a link card keeps its bold, italics, and lists, and editing a post no longer removes its link cards.',
          'When you add a video Hub cannot play, such as MKV, AVI, or HEVC, Torq tells you why and suggests saving it as MP4 or WebM.',
          'Deleting a post also deletes the videos and files you uploaded with it.',
        ],
      },
      {
        title: 'Bookmarks, groups, and settings',
        notes: [
          'Bookmark folders each have their own colour, and the folder row scrolls sideways so a long list does not push your posts down.',
          'Group pictures show in posts, group cards, and the composer once they have downloaded.',
          'New setting on desktop: Name switcher on Home shows the name switcher at the bottom of the left panel. On a phone it stays in Settings.',
        ],
      },
      {
        title: 'Faster and fixed',
        notes: [
          'Torq opens faster: the PDF viewer, emoji picker, and video checker load the first time you need them.',
          "Back leaves Discover in one step, and a profile's Following list no longer includes names that only look similar.",
          'This changelog now looks like a Torq post, with the newest release first.',
        ],
      },
    ],
  },
  {
    version: '1.1.1',
    date: '27 September 2026',
    title: 'Edits, photos, and replies',
    summary:
      'A quiet way to see that a post was edited, photos that match what Quitter shows, and a reply composer the back button no longer covers.',
    notes: [
      'Edited posts can show a quiet Edited mark next to the date. Turn it on in Settings, then open it to see when the post was published and edited. The message in that window can be selected and copied.',
      'Photos that showed in Quitter now load in Torq, including pictures saved as JPEG.',
      'On a phone, the back button stays out of the way while you write a reply and the keyboard is open.',
    ],
  },
  {
    version: '1.1.0',
    date: '26 September 2026',
    title: 'Threads, Discover, and reading',
    summary:
      'Torq grew from a familiar feed into a place you can follow a conversation, find people, and read without leaving the app.',
    notes: [
      'Reply threads show replies and replies to replies. The reply count includes those nested replies. A reply notification opens on that reply.',
      'Discover lists creators, people, and hashtags, and suggests tags as you type.',
      'Hashtag search includes replies, and popular tags stay available when the field is empty.',
      'On a phone: a back button, a wider reply composer, photos that open full screen, and video that fills the screen.',
      'Comment previews drag closed. Create Post scrolls when the draft is long.',
      'A link can stay as a card or go back to text, and you can write under the card.',
      'Q-Tube channels, files, and audio play in the post. The raw file address stays hidden.',
      'A Subwire article opens in Torq, including its video or audio, and you can like it or open it in Subwire.',
      'Copying a web link on a phone shows one notice at the top.',
      'The heart updates after you approve the like in Hub.',
      'Home recovers after the app has been sitting idle.',
    ],
  },
  {
    version: '1.0.0',
    date: '20 September 2026',
    title: 'First Torq',
    summary:
      'The first release. The same Quitter posts and follows, with the everyday pieces that were missing.',
    notes: [
      'Torq reads and writes the same Quitter posts, follows, likes, and replies.',
      'The composer keeps real paragraphs, mentions, and quotes.',
      'Posts can include images, one video, GIFs, and polls.',
      'Bookmarks, pins, and profiles you can browse.',
      'Hide words and hide users inside Torq, without blocking them on Qortal.',
      'Hub theme, notification sound, and a phone navigation bar.',
      'Cards for Q-Tube, Subscreen, groups, websites, and quoted posts.',
    ],
  },
];
