/**
 * The release notes shown at the bottom of Settings.
 * Add a new release at the top when the app changes in a way people will notice.
 * Its version goes in version.ts (TORQ_VERSION) and in package.json too.
 */
export { TORQ_VERSION } from './version';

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
    version: '2.0.7',
    date: '30 December 2026',
    title: 'App pages, CVs and albums as cards, and Back that keeps your place',
    summary:
      'Paste a link to an app’s page and slide through its screenshots. CVs, songs, albums and podcasts get cards of their own, and Back brings you to where you were on every page.',
    sections: [
      {
        title: 'New cards',
        notes: [
          'A link to an app’s page in Hub’s library shows its screenshots: swipe or drag through them, and tap one to see it full screen. What the app does, what’s new, its links and its rating are on the card too.',
          'A link to a widget’s page shows the widget, with Add to Home.',
          'A CV shared from QCV shows the person’s photo, role, words, pictures and links, with their level, blocks minted, activity and work on QDN. A link to the pinned CVs lists the newest ones.',
          'Songs, albums, podcast episodes and playlists shared from the new Q-Tube get cards of their own, also from NewPipe, where it is tested.',
          'A pasted album names each song by its own name instead of the album’s, and its link no longer falls apart into website cards. Older posts show the right names too.',
        ],
      },
      {
        title: 'Finding your way back',
        notes: [
          'Back returns you to the same spot on every page, however many pages later, and not to the top of the feed. Hub’s and GO’s Back, the round Back button, the swipe and the mouse buttons all do the same.',
          'Replying in the replies list of a posted Rev no longer scrolls the feed away to other posts.',
        ],
      },
      {
        title: 'Notifications',
        notes: [
          'Opening one notification marks only that one as read. Before, looking at the list marked them all.',
          'Mark all as read clears the rest with one button, on the page and in the side panel.',
        ],
      },
    ],
  },
  {
    version: '2.0.6',
    date: '24 December 2026',
    title: 'Bookie’s open lines, and Rev replies at a glance',
    summary:
      'Bookie’s card shows its open lines again, a Rev post lists its replies under the mouse, and names, tags, links and polls read better.',
    notes: [
      'Bookie’s card shows the open lines again. Bookie now publishes a game’s sides together, and the card missed those and said no lines were open.',
      'On a computer, rest the mouse on the replies button of a post that is one Rev to see its replies, and answer right there. A tap still opens them in the player.',
      'Names with spaces in a Rev’s caption read as @names instead of raw text. On a Rev’s card in a post, tap a @name for the profile or a #tag for its page.',
      'A new or edited Rev post can be found by the #tags written on its Revs.',
      'Q-Apps named after @ in a reply stay small in the sentence once it is posted. Under posts that carry comments from a video or an article, they turned into large cards.',
      'Take the card off a link and you can edit the link in place, without the card coming back at every letter.',
      'Long poll choices have room on a phone: the votes move under a choice that needs the width.',
      'App names stay on one line at the top of link cards.',
    ],
  },
  {
    version: '2.0.5',
    date: '19 December 2026',
    title: 'Polls of pictures',
    summary:
      'A poll choice can be just a photo, and a poll never goes missing from a post: if it can’t go out yet, Torq says why.',
    notes: [
      'A poll choice can be words, a photo, or both. A poll of logos or pictures needs no words: each picture shows as Picture 1, Picture 2 and so on, under it and in the results.',
      'A poll whose choices were only photos used to be left out without a word, so the post, in a group too, went out as the question alone. Now Post stays put and says what the poll still needs, such as a second choice.',
      'A SubWire article opened from a comment alert shows as its card, above its comments, instead of an empty post.',
    ],
  },
  {
    version: '2.0.4',
    date: '18 December 2026',
    title: 'A new Rev player, comments that come with a link, and tips',
    summary:
      'Revs play in a new player, with All Revs, likes and replies at a glance, SuperLikes and reply conversations. Paste a link and its comments come with your post, tip SubWire authors from their comments, and GIF avatars keep moving.',
    sections: [
      {
        title: 'A new Rev player',
        notes: [
          'On a computer the Rev stands in the middle of the screen with like, replies, Share and ⋯ beside it, and sound, All Revs and close at the top right. On a phone the same buttons sit over the Rev.',
          'Its progress, who made it and when run along the top of the Rev. The buttons stay while it plays; hold the Rev still to clear them.',
          'A tap in the middle or Space pauses and plays, and video Revs also have a pause button beside the sound. While a Rev is paused, everything over it fades so the whole Rev shows.',
          'The up and down steps on the right, or the arrow keys, move to the previous or next person or day.',
          'Share holds Share to feed and Copy link. The ⋯ menu keeps edit, delete and hide.',
        ],
      },
      {
        title: 'All Revs',
        notes: [
          'The grid button in the player opens All Revs: every Rev, by person or by day. Your own Revs come first, then whoever is playing, then everyone else in the top bar. Unwatched Revs show in gold.',
          'Each Rev says when it was posted, with the full date on hover, and a name opens that person’s profile.',
          'Each row shows how many likes and replies its Revs have. Tap the replies to unfold them under the row, Rev by Rev, and answer from the box at the foot. Hover or tap the likes to see who reacted.',
          'Right click a Rev on the grid, or hold it on a phone, to like it or reply to it from there.',
          'Once you pick a Rev on the grid, closing it, or reaching the end, brings you back to the grid.',
        ],
      },
      {
        title: 'Likes, replies and SuperLikes on Revs',
        notes: [
          'On a computer, rest the mouse on a Rev’s heart or replies button to see who liked it or what they wrote, and reply right there. The Rev waits while the list is open.',
          'Like someone’s Rev and a gold SuperLike button springs in under the heart, as on posts. A Rev’s SuperLikes show in gold above its likes, and its maker’s alert says SuperLiked your Rev and opens it.',
          'Rev replies read oldest first, as a conversation. Each reply has Reply, and an answer sits under the reply it answers, with Replying to and the person’s name.',
          'Reply boxes on Revs suggest people and Q-Apps after @ and the tags people use after #. Names in replies show with the person’s picture, and Q-Apps as their icon and title, as in posts.',
          'A reply that answers or @mentions someone now tells them, in Torq’s alerts and in Hub’s, on anyone’s Rev. The alert opens the Rev’s replies at that reply.',
        ],
      },
      {
        title: 'Rev posts',
        notes: [
          'A post that is one Rev and nothing else is that Rev: its likes, SuperLikes and replies are the Rev’s, so the counts match the player, and the replies button opens the Rev’s replies. Likes and replies made on such a post itself before no longer show.',
          'Rev posts have a new REV mark with a small red light. Tap it to open All Revs.',
          'A Rev post of only photos has a Full screen button instead of Play, and only video Revs show a play badge.',
        ],
      },
      {
        title: 'Covered faces stay covered',
        notes: [
          'The emoji, photos and drawing on a photo Rev are now drawn into the photo itself when it is shared, so a face you covered in Torq stays covered in every app. Saving an edit to an older photo Rev draws them in too.',
          'Small pictures of a Rev, on All Revs, profile calendars and elsewhere, show it as published, with its text and stickers, never the bare photo.',
          'A post no longer hands other apps the bare photo or video of a Rev with something over it. They get a link that opens it in Torq.',
        ],
      },
      {
        title: 'Comments that come with a link',
        notes: [
          'Paste a link to a SubWire article, a Q-Tube or Subscreen film, series or playlist, or another app’s card that has comments, and its comments come with your post. Replies under your post are its comments, so its own app shows them too, and comments written there show under your post.',
          'While you write, the card’s comment pill says In your post. Tap it to leave the comments out, or tap another card’s pill to bring that one’s in instead.',
          'Posts already published with such a link carry its comments too. Replies written there before stay under the post.',
          'A Q-Tube video works as before: With comments & likes brings its conversation in, Just the video leaves it on Q-Tube.',
          'A comment written in another app shows that app’s name beside its time. Tap the name to open the article, video or app it was written in.',
        ],
      },
      {
        title: 'Tips on SubWire articles',
        notes: [
          'A SubWire article’s comments, on its card and in the reader, have a Tip button. Pay the author 1, 5 or 10 QORT or another amount, with a few words if you like. SubWire shows the tip among the article’s supporters and in its comments, as if it was sent there.',
          'A tipped comment shows its amount in a small badge, with a light tint, once the payment is found on the chain. A tip still being checked shows grey for up to 30 minutes.',
          'Editing a tipped comment keeps its tip. If publishing stops after the payment went out, a row at the top of the comments finishes it without paying again.',
        ],
      },
      {
        title: 'Writing @ and #',
        notes: [
          'Put @ in front of a word you already wrote and the list looks that word up. The person, Q-App or website you pick takes its place. This works in the post box, SuperLike messages and Rev captions.',
          'Writing a #tag in a post offers the tags people use, closest first, with how many mentions each has. Enter on a tag exactly as written still starts a new line.',
        ],
      },
      {
        title: 'Avatars',
        notes: [
          'GIF avatars keep moving. Before, they stopped after the first time they showed.',
          'A reply’s Replying to line shows the person with their picture and name. The name opens their profile.',
        ],
      },
      {
        title: 'SubWire articles',
        notes: [
          'Articles written in SubWire’s editor read as they do in SubWire: escaped characters, strikethrough, rules and underlined headings, task boxes, nested lists, and numbered lists that keep their numbers.',
          'Comments an article’s author hid, pinned or closed are hidden, pinned and closed in Torq too, however long their lists are.',
          'A comment you edit or delete no longer flips back to its old words for a moment while search catches up.',
        ],
      },
      {
        title: 'Torq Standard',
        notes: [
          'The Torq Standard guide in Settings has a new Tips section, and says how a post’s links bring their comments in.',
        ],
      },
    ],
  },
  {
    version: '2.0.3',
    date: '14 December 2026',
    title: 'Reply chains, Q-Tube reply editing, and longer Revs',
    summary:
      'A reply shows what it answers, all the way up to the first post. Your own comments and SuperLike messages in a post that carries a Q-Tube video can be edited right there, video Revs can run up to 3 minutes, and SubWire articles bring their comments into a post.',
    sections: [
      {
        title: 'Editing replies from Q-Tube',
        notes: [
          'In a post that carries a Q-Tube video, your own comments and SuperLike messages have Edit in their ⋯ menu, whether you wrote them in Torq or in Q-Tube. Change the words where they are and Save.',
          'Only the words change. A SuperLike keeps its payment and still counts, and a comment stays where it was, with its pictures and its app label. A comment in Q-Tube’s older format keeps to Q-Tube’s 200 characters.',
          'Your Torq Standard comments there have Delete too, after a check. They go from the conversation in every app, Q-Tube included, and answers to them stay. Q-Tube’s older comments and SuperLike messages have no Delete: Q-Tube can’t show those as deleted, and a SuperLike’s message holds its payment’s proof.',
          'The comments of a Q-Tube or Subscreen card have the same Edit, beside Reply: on your comments, your comments in Q-Tube’s older format, and your SuperLike messages.',
        ],
      },
      {
        title: 'What a reply answers',
        notes: [
          'A reply opened from an alert, or from anywhere, shows what it answers above it, all the way up to the first post. The page opens at the first post, then glides down to the reply, which glows for a moment so you can see which one you opened. A long chain folds its middle: tap Show more replies to see it all.',
          'An answer written in Q-Tube to your comment or SuperLike on a video opens under it, with the video at the top, instead of on its own.',
        ],
      },
      {
        title: 'Longer Rev videos',
        notes: [
          'A video Rev can now be up to 3 minutes long, up from 1 minute. It still has to be 100 MB or less, since everyone who watches it downloads the whole video first.',
          'A long phone video at full quality can be over 100 MB. Record it at a lower resolution to fit.',
        ],
      },
      {
        title: 'Arrow keys on Revs',
        notes: [
          'In Hub, after liking a Rev with the heart or voting in a poll on one, the arrow keys and Space work on the Revs again straight away. Before, they went to Hub after its Accept prompt until you clicked the Rev.',
        ],
      },
      {
        title: 'Pasting lists',
        notes: [
          'A numbered list with blank lines between its items keeps its numbers when pasted: 1, 2, 3 and on, not 1 every time.',
          'Lines pasted next to a list stay on their own lines, and the blank lines between them stay too.',
        ],
      },
      {
        title: 'Scores on cards',
        notes: [
          'Subscreen ratings on a card count every rater, not just the newest hundred, and leave out a rating its rater took back, as Subscreen does.',
          'Q-Mintership cards count every vote and comment on a busy nomination or decision, not just the newest hundred.',
        ],
      },
      {
        title: 'SubWire comments',
        notes: [
          'A public SubWire article’s card has a comments pill, as Q-Tube and Subscreen cards do, and the article reader has one beside the like. It shows how many comments there are and opens them, with SubWire’s comments labelled as SubWire’s.',
          'While you write a post, the pill on a SubWire card brings the article’s comments in: replies under your post then go to the article’s comments, where SubWire shows them, and comments written in SubWire show under your post.',
          'Group articles have no comments pill, since comments are public.',
        ],
      },
      {
        title: 'SubWire test copies',
        notes: [
          'A link to an article in a test copy of SubWire, such as GsB, shows the same card and reader as a SubWire link, with a small “test” label beside SubWire. Open goes to the copy the link names, so testers stay in the version they are testing.',
        ],
      },
      {
        title: 'Mouse buttons',
        notes: [
          'The back and forward buttons on a mouse go back and forward through the pages you opened in Torq, in step with Hub’s Back.',
        ],
      },
    ],
  },
  {
    version: '2.0.2',
    date: '12 December 2026',
    title: 'Conversations in posts, Q-Tube cards, and undo',
    summary:
      'Share a Q-Tube video with its comments and likes, and your post arrives already full: the video’s comments and SuperLikes become your post’s replies, its likes and SuperLikes count with yours, and the replies written here join the video’s own comments. Other links whose cards have comments can bring their conversation in too. Q-Tube and Subscreen films, series, playlists, channels and people get cards of their own, a SuperLike never charges you twice, and the post box has its own undo and redo, with Ctrl+Enter to post.',
    sections: [
      {
        title: 'Conversations in posts',
        notes: [
          'Paste a Q-Tube video link and keep With comments & likes: your post arrives already full. The video’s comments become your post’s replies, each in its place, and its SuperLikes with a message show among them in gold, with who sent them and how much.',
          'The video’s likes and SuperLikes count with your post’s, each person once. The heart likes the video on Q-Tube, so your like counts in both places.',
          'When someone else made the video, SuperLike asks who it’s for: the channel, whoever posted it, or both, one after the other, each with its own amount and message.',
          'Replies written under the post join the video’s own comments, so Q-Tube shows them too. A reply with anything besides words, such as photos or a poll, stays with the post.',
          'Comments written in Q-Tube carry a small Q-Tube label.',
          'Pick Just the video to share only the player. Its comments stay on Q-Tube.',
          'Other cards with comments can bring their conversation in the same way: Q-Tube and Subscreen films and series, Q-Tube playlists, and apps and websites that publish Torq Standard cards. While you write the post, tap Bring them in on the card.',
        ],
      },
      {
        title: 'Answers to SuperLikes',
        notes: [
          'The comments of a Q-Tube video or film show its SuperLikes at the top, in gold, with their answers under them, Q-Tube’s older answers too. Reply answers a SuperLike right there.',
        ],
      },
      {
        title: 'Q-Tube and Subscreen cards',
        notes: [
          'Q-Tube links to films, series, TV series, playlists, channels and people show as cards in the same family as the video card, in posts and while you write. Subscreen film and series links get the same cards, with Watch in Subscreen.',
          'Cards keep their place while they load, and say when something has gone, keeping the button that opens it.',
          'Watch on Q-Tube opens the link exactly as it was posted, start time and all, and the video starts there in Torq too.',
          'Replies and mentions on a Q-Tube video, series, playlist or TV series say what they’re about in Notifications.',
          'An @name in a Q-Tube comment shows as the name and opens that profile.',
          'Older posts that shared a Subscreen film as a video still play, now inside its card.',
        ],
      },
      {
        title: 'SuperLikes paid once',
        notes: [
          'A SuperLike never charges you twice. Once its payment goes out, Torq keeps it, even across a reload, and only finishes that same SuperLike, however long Hub takes. This holds for SuperLikes on posts and on Q-Tube videos.',
        ],
      },
      {
        title: 'Undo in the post box',
        notes: [
          'Undo in the post box works again, one step at a time: a run of typing, a new line, a paste, bold or a list, an @name, or a link that became a card. Ctrl+Shift+Z or Ctrl+Y redoes (Cmd on a Mac).',
          'Ctrl+Enter (Cmd+Enter on a Mac) posts.',
        ],
      },
      {
        title: 'Torq Standard',
        notes: [
          'The guide in Settings now covers bringing a whole conversation into a post, comments that say which app they were written in, and answers to SuperLikes.',
        ],
      },
    ],
  },
  {
    version: '2.0.1',
    date: '10 December 2026',
    title: 'Private group posts, post search, and chain cards',
    summary:
      'Post privately to any closed group you’re in: the post, its attachments, its poll and its replies are encrypted so only members read them, and Discover gets a Groups tab. Search posts by their words from the new search box on Home, with results as you type. Link a Qortal transaction, trade or block in a post and it shows as a live card read from the chain, with Buy on names for sale and open trade offers, and votes on polls. Q-Mintership links show nominations and decisions with their scores, and links to Linqs, Bookie, Qortal World, Cooperate and QBounty get proper cards. Q-Tube, Subscreen and Q-Share cards get comments, and Settings has the Torq Standard, a guide for builders.',
    sections: [
      {
        title: 'Private group posts',
        notes: [
          'Post to any closed group you’re in: pick the group under the post box instead of Public. The post, its photos, videos, files and poll are encrypted, so only the group’s members can read it, vote or reply. No subscription needed, and it works with Subscriptions on or off.',
          'Replies to a group post are encrypted to the same group.',
          'In a creator’s subscription group only the owner starts posts. Subscribers still reply, like and vote.',
          'Group posts show on Home with the group’s badge. Tap the badge to open the group.',
          'Discover has a new Groups tab listing your private groups, most recently active first. Open one to see its posts, or tap Post to this group.',
          'Hashtags, mentions, file names, video titles and covers stay inside the encryption too, so nothing about a group post is public beyond who posted it and to which group.',
          'Someone outside the group sees that the post is for members only. If you joined a group after its encryption key was made, Torq says so as soon as you pick the group, and on its posts: a group admin needs to renew the key in Hub’s group chat.',
          'Torq and Hub tell you when someone replies to your group post.',
        ],
      },
      {
        title: 'Search posts',
        notes: [
          'Home has a search box beside Everything and Following. Type some words to see the posts and replies that hold them, newest first, from everyone or only from the people you follow. Results come in as you type, from three letters, or at once when you press Enter.',
          'Type #tag and press Enter to open a hashtag, or @name to find a person.',
          'On a phone it’s a round button beside Everything and Following that opens into the search box.',
          'Every new post, reply and edit now saves the start of its text and its key words where search can find them. Posts from before this update turn up only by their hashtags, until they are edited.',
          'Group posts are never searchable: nothing they say leaves the encryption.',
        ],
      },
      {
        title: 'Torq Standard',
        notes: [
          'Settings → Torq Standard is a guide for builders, coders and agents: how a Q-App or website can make its comments and links work with Torq. The link qortal://APP/Torq/standard opens it, and shows in posts as a card with Open guide.',
          'Q-Tube, Subscreen and Q-Share cards get a comments button: read an item’s comments and answer them right in Torq. Q-Tube’s own comments show there too.',
          'Comments other apps write under a Torq post in the Torq Standard show with its replies, and Torq and Hub tell you when one answers or mentions you.',
          'A Q-App or website that publishes Torq Standard cards gets its own card for its links in posts.',
          'A post of words alone, short enough to be stored on the chain itself, shows a quarter larger: in the post box while it fits, and in the feed.',
        ],
      },
      {
        title: 'Missed notifications',
        notes: [
          'Mentions and replies whose mark sat later in a post’s description never showed in notifications. Now they do: mentions in posts, replies, SuperLikes and Revs, mentions of your Q-Apps and websites, and replies to your posts and Revs.',
        ],
      },
      {
        title: 'Cards in long posts',
        notes: [
          'A Q-App or website link at the end of a sentence, just before a full stop or comma, now shows its card. Before, the link dropped out of the text and no card showed.',
          'A long post with a card inside its text folds in one piece: Show more comes after the start of the text and the card follows, instead of Show more sitting in the middle of the post with the rest of the text under it.',
        ],
      },
      {
        title: 'Hashtags in Q-Search',
        notes: [
          'Q-Search can list Torq’s hashtag pages. A hashtag result opens that hashtag’s page in Torq, newest posts first.',
        ],
      },
      {
        title: 'Chain cards',
        notes: [
          'Link a Qortal transaction, trade or block in a post and it shows as a card read straight from the chain. Tap it for a page with every detail.',
          'Paste a bare signature, trade address or block signature into the post box and it becomes the link.',
          'Cards for trades with their live state, names registered, bought, sold or put up for sale, payments, groups with the group’s own card, polls with live results, and Hub app ratings as stars.',
          'Cards for assets and asset orders with how much is filled, Q-Fund crowdfunds and gifts to them, sponsorships and minting keys with the minter’s level, and QDN publishes shown as the app, post, Q-Fund, Q-Blog or Q-Music card they point to. Anything else gets a plain card.',
          'A block card opens a page listing the block’s transactions.',
          'Private messages never get a card.',
          'Every chain card and its page has an Explorer button that opens it in Q-Mintership Explorer.',
        ],
      },
      {
        title: 'Buy and vote from a card',
        notes: [
          'A name for sale gets Buy for its price while the seller still owns it.',
          'An open trade offer gets Buy only while the seller’s trade bot is online, so your coins aren’t locked waiting for a seller who has gone. If the price is well above the market, or the market price can’t be found, Torq asks first.',
          'Tap an option on a poll card to vote.',
          'Each button checks the chain again first, and Hub asks you to confirm. None show in the post box or on your own listing.',
        ],
      },
      {
        title: 'Q-Mintership',
        notes: [
          'Q-Mintership links show live cards: the board of open nominations, a nomination, a decision, a Minter Admin poll, a comment, a Q-Mintership 3 card with its poll, Explorer accounts and transactions, and the Propose pages.',
          'Nominations and decisions show their score: the Minter Admins’ approvals against the number needed, and the community’s Yes and No. Score so far while it’s open, and Final score with the outcome once it’s decided.',
          'Older Q-Mintership+ links show the same cards and open in Q-Mintership.',
        ],
      },
      {
        title: 'Q-App cards',
        notes: [
          'Linqs pages show in their own colours, font and background, with their first buttons and the coins they take tips in.',
          'Bookie and Bookie Pro links show the next open games with their odds and stake limits, and say that the bookmaker holds the stakes.',
          'Qortal World islands show in their landscape and flag colours with their sign. Venues list their apps, and the lookout has a card too.',
          'Cooperate projects show their cover, status, reward, helpers and milestones. Private projects and drafts stay hidden.',
          'QBounty bounties show their reward, deadline or winner, and their submissions.',
          'A chain card for one of these apps’ QDN publishes shows the same card.',
        ],
      },
    ],
  },
  {
    version: '2.0.0',
    date: '8 December 2026',
    title: 'Rev posts, Revs on profiles, and a faster Torq',
    summary:
      'Share your Revs to the feed as gold Rev posts, ready to watch with a tap. Profiles open with a row of Revs, a calendar and a featured Rev, and a day you tap plays on into the next. Torq opens again in about half a second, stays light in long feeds and is half the size. Settings is simpler, settings and bookmarks can be backed up encrypted to your name, and Torq tells you when someone mentions you in a reply or a SuperLike, or mentions your Q-App or website.',
    sections: [
      {
        title: 'Rev posts',
        notes: [
          'Share your own Revs to the feed as a Rev post. Once your Revs are posted, Torq offers to share them. A set goes out as one post, and you can untick any Rev you’d rather leave out.',
          'Share to feed in the ⋯ menu now makes a Rev post from your own Revs too. Someone else’s Rev still goes as a card.',
          'A Rev post shows the Revs themselves, in gold: one Rev large, or a set as a wall of tiles. Tap one to watch them in order from there.',
          'A gold line on top says when it was shared, and the day the Rev was made if that was earlier.',
          'Rev posts show and play even with Revs turned off. Quitter and other apps that read posts show the photos and play the videos, and nothing is uploaded twice.',
          'Don’t offer again stops the offer. Settings → Home → Offer to share new Revs brings it back.',
        ],
      },
      {
        title: 'Revs on profiles',
        notes: [
          'There’s no Revs tab any more. Revs head the Posts tab: a row of the latest 10, however old, above a smaller calendar. On a computer, drag or flick the row with the mouse.',
          'Feature one of your Revs beside the row, where visitors see it: tap Feature a Rev, or Feature on profile in a Rev’s ⋯ menu. Change featured Rev and Remove from featured swap it or take it down.',
          'A profile with no featured Rev shows visitors a small calendar with Latest Revs beside it.',
          'A profile with no Revs goes straight to its posts. On your own, a gold Add your first Rev today card starts one.',
          'Scroll past the top of a profile and its header folds into the tabs bar.',
          'Subscribe shows together with the profile. Before, it often came last, seconds later.',
        ],
      },
      {
        title: 'Watching Revs',
        notes: [
          'Tap a day in the calendar and it plays on through the later days, with the calendar following along.',
          'While you watch, the next three Revs load ahead, with the next photo and video, so each one starts without a wait.',
          'On other people’s profiles, days you’ve watched get a grey ring and Revs you haven’t seen a gold one. Torq remembers what you watched for 180 days.',
          'A Rev posted moments ago opens sharp the first time. Torq waits for Qortal to unpack its photo or video, and tries once more if it fails, instead of showing a blank.',
        ],
      },
      {
        title: 'Faster and lighter',
        notes: [
          'Opening Torq again shows the last Home page at once, and the first posts in about half a second. Before, it took about 2 seconds.',
          'Avatars are kept on your device, so they show at once instead of downloading on every open, and a changed avatar still updates. A repeat open now downloads about 0.2 MB, down from 1.7 MB.',
          'Long feeds stay light. Posts far off screen are set aside and come back as you scroll near, and each post downloads as it comes close instead of twenty at once. At 140 posts Torq keeps about 1,000 page elements instead of 12,000 and uses about a third of the memory, with far fewer stalls while you scroll and like.',
          'Torq itself is half the size, 3.3 MB instead of 6.8 MB, so it downloads faster the first time and after each update.',
        ],
      },
      {
        title: 'Home and the top bar',
        notes: [
          'New in Settings → Home: Rev heads in the top bar. Turn it off and the Torq logo comes back, and a + on your avatar by What’s happening starts a new Rev. It turns orange while a draft waits.',
          'With no Rev heads, Top bar on Home can turn the bar off, so Home starts with What’s happening. New posts still pop up.',
        ],
      },
      {
        title: 'Simpler Settings',
        notes: [
          'Settings is in four groups, Look, Home, Notifications and Privacy & safety, with the rest folded under More. Each switch has one plain line saying what it does.',
          'Hide posts from people you follow is now Posts from people you follow, the right way round: on means you’re notified each time they post. Your choice carries over.',
          'The trending hashtags in the right panel are called Trending now, not What’s happening.',
          'Your Subscriptions choice is backed up with your other settings now.',
        ],
      },
      {
        title: 'Backups to your Qortal name',
        notes: [
          'Settings and bookmarks can be backed up to your Qortal name, encrypted so only you can read them, and come back on your other devices.',
          'Nothing saves by itself. After you change a setting or add a bookmark, an orange banner asks whether to save them to QDN. Save does it, and ✕ waits for your next change.',
          'Settings → More → Back up settings and bookmarks shows when you last saved, with Back up now, and Restore, which asks first. Its switch turns backups off.',
          'Torq reads the backup when it opens and keeps whichever copy is newer. Light or dark stays with each device.',
          'Bookmarks are private now, so Quitter no longer sees the ones you add in Torq.',
        ],
      },
      {
        title: 'Mentions and alerts',
        notes: [
          'The @ list now works in a SuperLike’s message too, for people, Q-Apps and websites.',
          'New notifications, in Torq and as Hub alerts: someone mentioned you in a reply, mentioned you in a SuperLike, or mentioned your Q-App or your website.',
          'A reply to your post that also names you shows once, as a reply, not again as a mention.',
          'Editing a reply no longer takes it out of the other person’s Replies.',
          'The Mentions and Replies tabs now say what they show: everyone except people you’ve blocked. Before, the note said only people you follow.',
        ],
      },
      {
        title: 'Discover',
        notes: [
          'People are under Creators now, with a search bar to find anyone by name. The separate Users tab is gone.',
        ],
      },
      {
        title: 'Who can vote',
        notes: [
          'A poll’s Who can vote list now has your private groups as well as public ones, each with a lock and Private group.',
        ],
      },
      {
        title: 'When something goes wrong',
        notes: [
          'Notifications, the Follow button, search, Subscriptions and a profile’s Replies and Sub posts tabs now say when they couldn’t load, with Retry. Before, they could look empty, and Follow showed even when Torq couldn’t tell whether you follow.',
          'Close the post box with ✕ and Draft discarded shows with Undo for a few seconds.',
          'A SuperLike still waiting for Hub can be cancelled after 20 seconds. If the QORT went but the SuperLike wasn’t posted, Finish SuperLike posts it.',
          'While Torq signs in it says Connecting to Qortal…, with Retry after 15 seconds.',
          'A card or player that breaks hides only itself, and if Torq can’t be shown at all you get Try again instead of a blank screen. Error screens have Copy details, to send with a report.',
          'Deleting a post removes its pin in the same Hub approval, and an encrypted post’s videos and files go with it.',
          'Messages are shorter and say what to do next.',
        ],
      },
      {
        title: 'Fixes',
        notes: [
          'Buttons in sheets work with a mouse when the window is narrow.',
          'Pasting a link with an unfinished @name after it keeps the name you pick from the @ list.',
          'In a Rev’s text, the @ list closes once you’ve picked a name.',
        ],
      },
    ],
  },
  {
    version: '1.8.0',
    date: '4 December 2026',
    title: 'Likes that show at once',
    summary:
      'A heart fills in the moment you tap it and turns solid once Qortal has saved the like. The New posts button stays away while the newest posts are already on screen. Click beside a full screen photo to close it. A timed poll, once it ends, opens with who won on its own post too.',
    sections: [
      {
        title: 'Liking',
        notes: [
          'Tap the heart on a post or a Rev and it fills in straight away, a little faded while Qortal saves the like. It turns solid once the like is saved. Before, the heart waited for Hub to finish, which could take a few seconds.',
          'While a like is saving, tapping the same heart again does nothing, so it can’t flip back and forth.',
          'If you decline Hub’s window, the heart quietly goes back. If the like could not be saved, the heart goes back and a short note says so.',
        ],
      },
      {
        title: 'New posts in the feed',
        notes: [
          'The New posts button no longer shows while you are at the top of the feed and can already see the new posts. It still shows when you have scrolled down.',
          'Scrolling back up to the newest post takes the button away.',
        ],
      },
      {
        title: 'Full screen photos',
        notes: [
          'On a computer, click the dark space beside a full screen photo to close it. On a phone, a tap still shows and hides the buttons.',
        ],
      },
      {
        title: 'Finished polls',
        notes: [
          'A timed poll, once it ends, now opens with its result on its own post as well. Before, the result only showed where the poll was reposted or quoted.',
        ],
      },
    ],
  },
  {
    version: '1.7.9',
    date: '28 November 2026',
    title: 'Mention apps and widgets, and poll results',
    summary:
      'After @, choose whether a name means the person or their Q-App, website or widget. A mentioned person shows with their picture, and an app with its icon and title, already in the post box as they will be in the post. A finished poll that is reposted or quoted opens with who won. A link to a widget shows a card that opens its page in Hub, to add it to Home.',
    sections: [
      {
        title: 'Mentioning people and apps',
        notes: [
          'Type @ and a name, then choose what it stands for: the person, or the Q-App, website or widget published under that name. A name that has published one shows Mention as: Person, Q-App, Website or Widget. Tap one, or pick with the arrow keys and Enter.',
          'A mentioned person shows with their picture in place of the @. A Q-App, website or widget shows with its icon and title, as part of the sentence. Tap it to open it.',
          'The post box shows mentions just as the post will. Backspace takes one out whole, selecting text selects them too, and copying keeps them.',
          '@ now works in the text under and between cards too. Before, it only worked above them.',
          'Other Qortal apps still get a working link where you mention an app, and reply previews show the app’s name instead of a gap.',
        ],
      },
      {
        title: 'Widgets in posts',
        notes: [
          'A link to a Home widget shows as a widget card, with Add to Home and Open. Before, it showed the card of the name’s main Q-App.',
          'Add to Home, and tapping a mentioned widget, open the widget’s page in Hub, where you add it to Home. A Hub that can’t open widget pages from a link yet opens the widget itself.',
        ],
      },
      {
        title: 'Results of a finished poll',
        notes: [
          'A finished poll that is reposted or quoted now opens with its result: the winning choice and its share, how far ahead it finished, how many people voted, and the faces of those who chose it.',
          'A tie, and a poll that closed with no votes, say so.',
        ],
      },
    ],
  },
  {
    version: '1.7.8',
    date: '27 November 2026',
    title: 'Quotes from Repost, and polls that finish counting',
    summary:
      'Repost can now quote a post, and a quoted post shows its poll and its music and podcast players. Polls counted by minter weight or limited to a level or group no longer get stuck on Checking voters. A Rev picture published moments ago loads once it is ready instead of staying blank. A video that is still downloading shows Torq’s own loading screen and no longer hides the list of who liked a post.',
    sections: [
      {
        title: 'Quoting a post',
        notes: [
          'Tap Repost and choose Quote to write your own words above someone’s post. The post opens in a new post box, already attached. Send it without writing anything and it goes out as a plain repost.',
          'A quoted post now shows its poll, and you can vote in it right there. Before, the quote only said “Poll”.',
          'A quoted post now shows its Q-Music and Q-Podcasts players, SubWire articles, Q-Share links and app cards, as the post itself does. Before, the quote dropped them and showed only the text.',
        ],
      },
      {
        title: 'Polls',
        notes: [
          'Polls counted by minter weight, or open only to a level or a group, now count every vote. Before, a few voters could stay on Checking voters… until you reloaded.',
          'A voter that could not be checked is tried again after two seconds, then a little longer each time, instead of waiting half a minute.',
        ],
      },
      {
        title: 'Rev pictures',
        notes: [
          'A Rev picture published moments ago keeps trying for a few minutes while its block confirms, then shows. Before, it could stay blank.',
        ],
      },
      {
        title: 'Videos while they download',
        notes: [
          'A video still downloading from Qortal shows a new Torq loading screen: its picture blurred behind the Torq logo in a progress ring, with how far along it is, the time left and how many peers are sending it.',
          'If no peers can be reached, a Try again button starts the download again.',
          'Who liked or reposted a post now shows in full over a video that is still downloading. Before, the video covered part of the list.',
        ],
      },
    ],
  },
  {
    version: '1.7.7',
    date: '21 November 2026',
    title: 'A clear picture in full screen',
    summary:
      'A full screen video hides its buttons as soon as it plays. Double-click a video to open or leave full screen. The time under a full screen video is larger.',
    notes: [
      'In full screen, the buttons, the timeline and the mouse pointer disappear as soon as the video plays. Move the mouse to bring them back. They go again after two seconds without moving.',
      'They stay while the video is paused, and while the pointer is on the timeline.',
      'On a phone, the buttons go the moment a full screen video starts playing. Tap the picture to pause and bring them back.',
      'Double-click a video to open it in full screen, and double-click again to leave. The video carries on playing, or stays paused, as it was.',
      'The time under a full screen video, such as 00:04 / 00:58, is larger and easier to read.',
    ],
  },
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
