/**
 * Torq's public version and the notes shown at the bottom of Settings.
 * Add a new release at the top when the app changes in a way people will notice.
 * Keep `version` in package.json the same as TORQ_VERSION.
 */
export const TORQ_VERSION = '1.2.0';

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
