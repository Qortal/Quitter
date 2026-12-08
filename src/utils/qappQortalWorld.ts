import { cached, rawJson, textField } from './qappData';

/**
 * Qortal World (Mugician's 3D map of Qortal, checked against the build
 * published 2026-12-07). Every name with something published is an island;
 * its owner can dress it with JSON `qworld_area_v1`. The app opens
 * `island/<name>`, `venue/<id>` or `lookout`, in the path, the query or the
 * hash, and writes `island=<name>` too.
 */

export type QortalWorldLink =
  | { kind: 'qworld-island'; url: string; name: string }
  | { kind: 'qworld-venue'; url: string; venue: QortalWorldVenue }
  | { kind: 'qworld-lookout'; url: string };

export type QortalWorldVenue =
  | 'harbor'
  | 'cinema'
  | 'concert'
  | 'gallery'
  | 'arcade'
  | 'library'
  | 'chartroom'
  | 'market'
  | 'forum'
  | 'shipyard';

/** Each place's name and line, as the app writes them in English. */
export const QORTAL_WORLD_VENUES: Record<
  QortalWorldVenue,
  { label: string; icon: string; description: string }
> = {
  harbor: {
    label: 'Arrival harbour',
    icon: '⚓',
    description:
      'Every journey starts here. What is Qortal, how does this world work, where to begin?',
  },
  cinema: {
    label: 'Cinema',
    icon: '🎬',
    description:
      'Videos from all over Qortal – watch on the big screen or continue in a video app.',
  },
  concert: {
    label: 'Concert hall',
    icon: '🎵',
    description:
      'Music, podcasts and audio – listen right here or open a music app.',
  },
  gallery: {
    label: 'Gallery',
    icon: '🖼️',
    description: 'New images and photography from the network.',
  },
  arcade: {
    label: 'Arcade',
    icon: '🕹️',
    description: 'Games on Qortal – from retro classics to role-playing.',
  },
  library: {
    label: 'Library',
    icon: '📚',
    description: 'Blogs, articles and documents. Reading without an algorithm.',
  },
  chartroom: {
    label: 'Chart room',
    icon: '🧭',
    description:
      'How this world is made: legend, numbers and who surveyed the map.',
  },
  market: {
    label: 'Market',
    icon: '🛍️',
    description:
      'Shops, products and bounties – trade with QORT and other coins.',
  },
  forum: {
    label: 'Forum',
    icon: '💬',
    description: 'Social apps, messaging and community.',
  },
  shipyard: {
    label: 'Shipyard',
    icon: '🛠️',
    description:
      'New apps and websites are launched here – and here you build your own.',
  },
};

function isVenue(value: string): value is QortalWorldVenue {
  return Object.prototype.hasOwnProperty.call(QORTAL_WORLD_VENUES, value);
}

function decoded(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** `rest` is the link after `qortal://APP/Qortal%20World`. */
export function parseQortalWorldLink(
  url: string,
  rest: string
): QortalWorldLink | null {
  const place = /(?:^|[#/?&])(island|venue)[=/]([^/?#&\s]+)/i.exec(rest);
  if (place) {
    const value = decoded(place[2]).trim();
    if (!value) return null;
    if (place[1].toLowerCase() === 'island') {
      return { kind: 'qworld-island', url, name: value.slice(0, 40) };
    }
    const venue = value.toLowerCase();
    return isVenue(venue) ? { kind: 'qworld-venue', url, venue } : null;
  }
  if (/(?:^|[#/])lookout\/?$/i.test(rest)) {
    return { kind: 'qworld-lookout', url };
  }
  return null;
}

export type QortalWorldBiome =
  | 'meadow'
  | 'forest'
  | 'beach'
  | 'autumn'
  | 'snow'
  | 'desert'
  | 'volcano';

/** The app's ground colours for each landscape. */
export const QORTAL_WORLD_BIOMES: Record<
  QortalWorldBiome,
  {
    label: string;
    grass: string;
    cliff: string;
    sand: string;
    tree: string;
    trees: number;
  }
> = {
  meadow: {
    label: 'Meadow',
    grass: '#6fae5d',
    cliff: '#b08a62',
    sand: '#e9dcae',
    tree: '#3f7d46',
    trees: 1,
  },
  forest: {
    label: 'Forest',
    grass: '#3f7d46',
    cliff: '#7a5a3c',
    sand: '#d9cb98',
    tree: '#2c5e34',
    trees: 2.2,
  },
  beach: {
    label: 'Beach',
    grass: '#d8cf98',
    cliff: '#c9a978',
    sand: '#f4e9c6',
    tree: '#4f9a52',
    trees: 0.6,
  },
  autumn: {
    label: 'Autumn',
    grass: '#b9893d',
    cliff: '#8a6440',
    sand: '#e6d3a3',
    tree: '#c8553d',
    trees: 1.4,
  },
  snow: {
    label: 'Snow',
    grass: '#eef3f7',
    cliff: '#9aa7b4',
    sand: '#dfe7ee',
    tree: '#d7e4ea',
    trees: 1,
  },
  desert: {
    label: 'Desert',
    grass: '#d9a75f',
    cliff: '#b5793f',
    sand: '#ecd29c',
    tree: '#5f8f4a',
    trees: 0.4,
  },
  volcano: {
    label: 'Volcano',
    grass: '#4a3f3a',
    cliff: '#2f2a28',
    sand: '#5a4d45',
    tree: '#3b3330',
    trees: 0.3,
  },
};

export interface QortalWorldArea {
  /** Null when the island follows its group's landscape. */
  biome: QortalWorldBiome | null;
  /** The island's colours, up to five. */
  palette: string[];
  /** One short line about the island. */
  banner: string;
  greet: string;
  line: string;
  guestbook: boolean;
}

export function parseQortalWorldArea(data: unknown): QortalWorldArea | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const area = data as Record<string, unknown>;
  const biome = typeof area.biome === 'string' ? area.biome : '';
  const palette = (area.palette as { c?: unknown } | null)?.c;
  const sign = (
    area.sign && typeof area.sign === 'object' ? area.sign : {}
  ) as Record<string, unknown>;
  return {
    biome: Object.prototype.hasOwnProperty.call(QORTAL_WORLD_BIOMES, biome)
      ? (biome as QortalWorldBiome)
      : null,
    palette: Array.isArray(palette)
      ? palette
          .filter(
            (color): color is string =>
              typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)
          )
          .slice(0, 5)
      : [],
    banner: textField(area.banner, 40),
    greet: textField(sign.greet, 80),
    line: textField(sign.line, 140),
    guestbook: area.guestbook !== false,
  };
}

/** An island's dressing, or null when its owner never set one. */
export function loadQortalWorldArea(
  name: string
): Promise<QortalWorldArea | null> {
  return cached(`qworld-area:${name.toLowerCase()}`, async () =>
    parseQortalWorldArea(await rawJson('JSON', name, 'qworld_area_v1'))
  );
}

/** The apps the world places at each venue (the app's own settings). */
export function loadQortalWorldVenueApps(
  venue: QortalWorldVenue
): Promise<string[]> {
  return cached(`qworld-venue:${venue}`, async () => {
    const config = await rawJson<{ venues?: Record<string, unknown> }>(
      'JSON',
      'Qortal World',
      'qworld_config_v1'
    );
    const apps = config?.venues?.[venue];
    return Array.isArray(apps)
      ? apps
          .map((app) => textField(app, 40))
          .filter(Boolean)
          .slice(0, 8)
      : [];
  });
}
