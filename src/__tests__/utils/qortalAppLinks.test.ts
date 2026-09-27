import { describe, expect, it } from 'vitest';
import {
  findQortalAppOrWebsiteLinks,
  isQortalAppOrWebsiteLink,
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
    expect(
      parseQortalAppOrWebsiteLink(
        'qortal://APP/Subscreen/title/PLAYLIST/subscreen/subscreen_series_peakyblinders'
      )
    ).toEqual({
      url: 'qortal://APP/Subscreen/title/PLAYLIST/subscreen/subscreen_series_peakyblinders',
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
      parseQortalAppOrWebsiteLink(
        'qortal://use-group/action-join/groupid-1143'
      )
    ).toBeNull();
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
    expect(
      findQortalAppOrWebsiteLinks(
        'Watch qortal://APP/Subscreen/title/PLAYLIST/subscreen/subscreen_series_peakyblinders tonight'
      )
    ).toEqual([
      {
        url: 'qortal://APP/Subscreen/title/PLAYLIST/subscreen/subscreen_series_peakyblinders',
        name: 'Subscreen',
        service: 'APP',
      },
    ]);
    expect(isQortalAppOrWebsiteLink('qortal://APP/Torq')).toBe(true);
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
