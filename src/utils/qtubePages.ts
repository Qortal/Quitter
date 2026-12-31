import { categories } from '../constants/Categories';

/**
 * What a page of the new Q-Tube's Music or Podcasts shows, from its address.
 * Hub's Copy link gives the address of any page, so each gets a card that
 * says what it is. A page that isn't known gets the app's own card.
 */
export interface QTubePage {
  area: 'Music' | 'Podcasts';
  title: string;
  /** A line under the title: what is on the page. */
  about: string;
  icon: 'music' | 'artist' | 'video' | 'search' | 'podcast';
  /** The channel a podcast show is of, for its picture. */
  channel?: string;
}

/** Q-Tube's genres of music, by how its addresses name them. */
const MUSIC_GENRES: Record<string, string> = {
  pop: 'Pop',
  rock: 'Rock',
  metal: 'Metal',
  punk: 'Punk',
  alternative: 'Alternative & Indie',
  electronic: 'Electronic & Dance',
  house: 'House',
  techno: 'Techno',
  trance: 'Trance',
  ambient: 'Ambient & Chill',
  hiphop: 'Hip-Hop',
  rnb: 'R&B & Soul',
  funk: 'Funk & Disco',
  jazz: 'Jazz',
  blues: 'Blues',
  classical: 'Classical',
  country: 'Country',
  folk: 'Folk & Songwriters',
  reggae: 'Reggae & Dub',
  latin: 'Latin',
  world: 'World',
  christian: 'Christian & Gospel',
  meditation: 'New Age & Meditation',
  soundtrack: 'Soundtracks',
  other: 'Other',
};

/** Podcast topics that aren't among the categories older Q-Tube has. */
const TOPICS: Record<string, string> = {
  403: 'Philosophy',
  504: 'Entertainment',
  701: 'AI',
  901: 'News',
  902: 'Politics',
  903: 'World Affairs',
  904: 'Activism',
  905: 'True Crime',
  1502: 'Family',
  1904: 'Gardening',
  2001: 'Business',
  2002: 'Finance',
  2003: 'Crypto',
};

const MUSIC_SECTIONS: Record<string, [title: string, about: string]> = {
  new: ['New music', 'The newest songs and albums'],
  genres: ['Music genres', 'Songs, albums and music videos by genre'],
  albums: ['Albums', 'Albums people shared on Qortal'],
  artists: ['Artists', 'Everyone with songs on Qortal'],
  liked: ['Liked songs', 'The songs you liked'],
  recent: ['Recently played', 'The songs you played last'],
};

/** An artist's address has the name in small letters. */
function asName(words: string): string {
  return words.replace(
    /(^|[\s\-(&/.])(\p{Ll})/gu,
    (_, before: string, letter: string) => before + letter.toUpperCase()
  );
}

const quoted = (words: string) => `“${words}”`;

function musicPage([page = '', a = '', b = '']: string[]): QTubePage | null {
  const area = 'Music';
  if (!page) {
    return {
      area,
      title: 'Music',
      about: 'Songs, albums and music videos on Qortal',
      icon: 'music',
    };
  }
  const section = a ? undefined : MUSIC_SECTIONS[page.toLowerCase()];
  if (section) {
    return { area, title: section[0], about: section[1], icon: 'music' };
  }
  const genre = MUSIC_GENRES[a.toLowerCase()];
  switch (page.toLowerCase()) {
    case 'genre':
      return genre
        ? {
            area,
            title: genre,
            about: 'Songs, albums and music videos of this genre',
            icon: 'music',
          }
        : null;
    case 'artist':
      return a
        ? {
            area,
            title: asName(a),
            about: 'Songs and albums by this artist',
            icon: 'artist',
          }
        : null;
    case 'search':
      return a
        ? {
            area,
            title: quoted(a),
            about: 'Search in songs, albums and artists',
            icon: 'search',
          }
        : null;
    case 'videos':
      if (a && a.toLowerCase() !== 'all' && !genre) return null;
      return {
        area,
        title: b ? quoted(b) : genre ? `${genre} music videos` : 'Music videos',
        about: b
          ? `Search in ${genre ? `${genre} ` : ''}music videos`
          : 'Music videos on Qortal',
        icon: b ? 'search' : 'video',
      };
    default:
      return null;
  }
}

function podcastPage([page = '', a = '', b = '']: string[]): QTubePage | null {
  const area = 'Podcasts';
  switch (page.toLowerCase()) {
    case '':
      return {
        area,
        title: 'Podcasts',
        about: 'Podcasts and interviews on Qortal',
        icon: 'podcast',
      };
    case 'all': {
      const topic =
        a === 'interviews'
          ? 'Interviews'
          : TOPICS[a] || categories.find(({ id }) => id === Number(a))?.name;
      const what = topic || 'All episodes';
      return b
        ? {
            area,
            title: quoted(b),
            about: topic ? `Search in ${topic}` : 'Search in podcasts',
            icon: 'search',
          }
        : {
            area,
            title: what,
            about:
              a === 'interviews'
                ? 'Interviews on Qortal'
                : topic
                  ? 'Podcasts about this topic'
                  : 'Every podcast and interview, newest first',
            icon: 'podcast',
          };
    }
    case 'shows':
      return a
        ? { area, title: quoted(a), about: 'Search in shows', icon: 'search' }
        : {
            area,
            title: 'Shows',
            about: 'Podcast shows on Qortal',
            icon: 'podcast',
          };
    case 'show':
      return a
        ? {
            area,
            title: b ? asName(b) : a,
            about: b ? `A podcast show by ${a}` : 'A podcast show',
            icon: 'podcast',
            channel: a,
          }
        : null;
    default:
      return null;
  }
}

/** `parts`: the address after the app's name, decoded: `music`, `genre`, `rock`. */
export function qtubePageOf(parts: string[]): QTubePage | null {
  const [area, ...rest] = parts.filter(Boolean);
  if (rest.length > 3) return null;
  return area?.toLowerCase() === 'music' ? musicPage(rest) : podcastPage(rest);
}
