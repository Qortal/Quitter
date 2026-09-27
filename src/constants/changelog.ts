/**
 * Torq's public version and the notes shown at the bottom of Settings.
 * Add a new release at the top when the app changes in a way people will notice.
 * Keep `version` in package.json the same as TORQ_VERSION.
 */
export const TORQ_VERSION = '1.1.1';

export interface TorqRelease {
  version: string;
  date: string;
  title: string;
  summary: string;
  notes: string[];
}

export const TORQ_CHANGELOG: TorqRelease[] = [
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
