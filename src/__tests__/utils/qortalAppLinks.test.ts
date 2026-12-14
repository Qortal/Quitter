import { describe, expect, it } from 'vitest';
import {
  findQortalAppOrWebsiteLinks,
  isKnownRichEmbedLink,
  isQortalAppOrWebsiteLink,
  openableQortalLink,
  parseQortalAppOrWebsiteLink,
} from '../../utils/qortalAppLinks';

describe('qortalAppLinks', () => {
  it('parses Q-App and website links', () => {
    expect(parseQortalAppOrWebsiteLink('qortal://APP/Q-Tube')).toEqual({
      url: 'qortal://APP/Q-Tube',
      name: 'Q-Tube',
      service: 'APP',
    });
    expect(
      parseQortalAppOrWebsiteLink('qortal://WEBSITE/Simon%20James/about')
    ).toEqual({
      url: 'qortal://WEBSITE/Simon%20James/about',
      name: 'Simon James',
      service: 'WEBSITE',
    });
  });

  it('leaves richer embeds and post links alone', () => {
    expect(
      parseQortalAppOrWebsiteLink(
        'qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata'
      )
    ).toBeNull();
    expect(
      parseQortalAppOrWebsiteLink(
        'qortal://APP/Q-Tube/channel/Dane%20Wigington/videos'
      )
    ).toBeNull();
    expect(parseQortalAppOrWebsiteLink('qortal://APP/Subscreen')).toEqual({
      url: 'qortal://APP/Subscreen',
      name: 'Subscreen',
      service: 'APP',
    });
    expect(
      parseQortalAppOrWebsiteLink(
        'qortal://APP/SubWire/article/JonahQ/article-1'
      )
    ).toBeNull();
    expect(
      parseQortalAppOrWebsiteLink('qortal://APP/Torq/post/bob/POST_1')
    ).toBeNull();
    expect(
      parseQortalAppOrWebsiteLink(
        'qortal://WEBSITE/alice/library#folder-file-pdf'
      )
    ).toBeNull();
    expect(
      parseQortalAppOrWebsiteLink('qortal://use-group/action-join/groupid-1143')
    ).toBeNull();
  });

  it("shows SubWire's test copy's articles as SubWire cards, not app cards", () => {
    const article =
      'qortal://APP/GsB/article/Alice/7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-a1-v1';
    expect(isKnownRichEmbedLink(article)).toBe(true);
    expect(parseQortalAppOrWebsiteLink(article)).toBeNull();
    expect(
      parseQortalAppOrWebsiteLink(article.replace('/article/', '/publication/'))
    ).toBeNull();

    // The copy itself, its writers and its other content stay app links.
    for (const url of [
      'qortal://APP/GsB',
      'qortal://APP/GsB/author/Alice',
      'qortal://APP/GsB/article/Alice/notes-1',
    ]) {
      expect(isKnownRichEmbedLink(url)).toBe(false);
      expect(parseQortalAppOrWebsiteLink(url)).toEqual({
        url,
        name: 'GsB',
        service: 'APP',
      });
    }
  });

  it('reads a bare qortal://Name link as that name’s website, like Hub', () => {
    expect(parseQortalAppOrWebsiteLink('qortal://igorcoin')).toEqual({
      url: 'qortal://igorcoin',
      name: 'igorcoin',
      service: 'WEBSITE',
    });
    expect(parseQortalAppOrWebsiteLink('qortal://Simon%20James.')).toEqual({
      url: 'qortal://Simon%20James',
      name: 'Simon James',
      service: 'WEBSITE',
    });
    expect(
      findQortalAppOrWebsiteLinks('qortal://igorcoin\n\nqortal://app/igorcoin')
    ).toEqual([
      { url: 'qortal://igorcoin', name: 'igorcoin', service: 'WEBSITE' },
      { url: 'qortal://app/igorcoin', name: 'igorcoin', service: 'APP' },
    ]);
    expect(parseQortalAppOrWebsiteLink('qortal://use-group')).toBeNull();
    expect(parseQortalAppOrWebsiteLink('qortal://igorcoin?tab=1')).toBeNull();
    expect(parseQortalAppOrWebsiteLink('qortal://')).toBeNull();
    expect(openableQortalLink('qortal://igorcoin')).toBe(
      'qortal://WEBSITE/igorcoin'
    );
    expect(openableQortalLink('qortal://Simon%20James')).toBe(
      'qortal://WEBSITE/Simon%20James'
    );
    expect(openableQortalLink('qortal://APP/Torq')).toBe('qortal://APP/Torq');
  });

  it('finds unique app and website cards in post text', () => {
    expect(
      findQortalAppOrWebsiteLinks(
        'Try qortal://APP/Torq and also qortal://WEBSITE/Qortal and qortal://APP/Torq again'
      )
    ).toEqual([
      { url: 'qortal://APP/Torq', name: 'Torq', service: 'APP' },
      { url: 'qortal://WEBSITE/Qortal', name: 'Qortal', service: 'WEBSITE' },
    ]);
    // A Subscreen title is a card of its own now, as Q-Tube's are.
    expect(
      findQortalAppOrWebsiteLinks(
        'Watch qortal://APP/Subscreen/title/PLAYLIST/subscreen/subscreen_series_peakyblinders tonight'
      ).map((link) => link.url)
    ).toEqual([
      'qortal://APP/Subscreen/title/PLAYLIST/subscreen/subscreen_series_peakyblinders',
    ]);
    // A link at the end of a sentence keeps its card.
    expect(
      findQortalAppOrWebsiteLinks(
        'Read the guide at qortal://APP/Torq/standard. Or try qortal://APP/Q-Mail, too.'
      ).map((link) => link.url)
    ).toEqual(['qortal://APP/Torq/standard', 'qortal://APP/Q-Mail']);
    expect(isQortalAppOrWebsiteLink('qortal://APP/Torq')).toBe(true);
    expect(isQortalAppOrWebsiteLink('qortal://APP/Subscreen')).toBe(true);
    expect(
      isQortalAppOrWebsiteLink(
        'qortal://APP/Subscreen/title/PLAYLIST/subscreen/subscreen_series_peakyblinders'
      )
    ).toBe(true);
    expect(
      isQortalAppOrWebsiteLink(
        'qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata'
      )
    ).toBe(false);
    expect(
      isQortalAppOrWebsiteLink(
        'qortal://APP/Q-Share/share/PixelMage/qshare_file_abc_metadata'
      )
    ).toBe(false);
  });
});
