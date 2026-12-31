import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 'HIGH' },
  objectToBase64: vi.fn(),
  useGlobal: vi.fn(() => ({ auth: { name: 'viewer' } })),
}));

vi.mock('../../hooks/useLinkPreview', () => ({
  useLinkPreview: (url: string) => ({ kind: 'Q-App', title: url }),
}));

vi.mock('../../hooks/usePollVotes', () => ({
  usePollVotes: vi.fn(() => ({
    counts: { a: 3, b: 1 },
    total: 4,
    myOptionId: null,
    vote: pollVote,
    isVoting: false,
  })),
}));

const pollVote = vi.fn();

import { RevStage } from '../../components/revs/RevStage';
import type {
  RevFrame,
  RevImageLayer,
  RevLayer,
  RevTextLayer,
} from '../../utils/revLayers';

const blurFrame: RevFrame = {
  background: 'blur',
  media: { x: 540, y: 960, scale: 1.2, rotation: 0 },
};

function caption(overrides: Partial<RevTextLayer> = {}): RevTextLayer {
  return {
    id: 'caption',
    type: 'text',
    z: 1,
    x: 300,
    y: 400,
    scale: 1.5,
    rotation: 10,
    text: 'Good morning\nQortal',
    style: 'strong',
    color: '#ffffff',
    background: 'solid',
    align: 'left',
    size: 90,
    ...overrides,
  };
}

const photo = {
  type: 'image' as const,
  src: 'blob:photo',
  width: 1080,
  height: 1920,
};

describe('RevStage', () => {
  it('draws what the photo holds only past its edges', () => {
    const emoji: RevLayer = {
      id: 'face',
      type: 'emoji',
      emoji: '😌',
      z: 2,
      x: 600,
      y: 700,
      scale: 1,
      rotation: 0,
    };
    const { container } = render(
      <RevStage
        media={photo}
        frame={blurFrame}
        layers={[caption(), emoji]}
        drawingSrc="blob:ink"
        baked={{ layers: ['face'], drawing: true }}
      />
    );
    const outside = container.querySelector(
      '[data-rev-outside]'
    ) as HTMLElement;
    expect(outside.style.clipPath).toMatch(/^polygon\(evenodd/);
    expect(outside.querySelector('[data-rev-layer="face"]')).not.toBeNull();
    expect(outside.querySelector('img[src="blob:ink"]')).not.toBeNull();
    // The caption isn't in the photo: it is drawn whole, over it.
    expect(outside.querySelector('[data-rev-layer="caption"]')).toBeNull();
    expect(
      container.querySelector('[data-rev-layer="caption"]')
    ).not.toBeNull();
    expect(container.querySelectorAll('img[src="blob:ink"]')).toHaveLength(1);
  });

  it('draws everything whole for a Rev whose photo holds nothing', () => {
    const { container } = render(
      <RevStage media={photo} frame={blurFrame} layers={[caption()]} />
    );
    expect(container.querySelector('[data-rev-outside]')).toBeNull();
  });

  it('draws a photo over a blurred copy of itself', () => {
    const { container } = render(
      <RevStage media={photo} frame={blurFrame} layers={[]} />
    );
    const images = container.querySelectorAll('img');
    expect(images).toHaveLength(2);
    expect(images[0]).toHaveAttribute('src', 'blob:photo');
    expect(images[0]).toHaveAttribute('aria-hidden');
    expect(images[1]).toHaveAttribute('src', 'blob:photo');
  });

  it('places the media where the frame puts it', () => {
    const { container } = render(
      <RevStage media={photo} frame={blurFrame} layers={[]} />
    );
    const media = container.querySelectorAll('img')[1].parentElement!;
    expect(media.style.left).toBe('540px');
    expect(media.style.top).toBe('960px');
    expect(media.style.width).toBe('1080px');
    expect(media.style.transform).toBe(
      'translate(-50%, -50%) rotate(0deg) scale(1.2)'
    );
  });

  it('paints a plain colour behind the media when one is chosen', () => {
    const { container } = render(
      <RevStage
        media={photo}
        frame={{ ...blurFrame, background: '#7856ff' }}
        layers={[]}
      />
    );
    const plane = container.querySelector('[data-rev-stage]') as HTMLElement;
    expect(plane.style.backgroundColor).toBe('rgb(120, 86, 255)');
    expect(container.querySelectorAll('img')).toHaveLength(1);
  });

  it('writes captions at their place, size, and style', () => {
    render(<RevStage media={photo} frame={blurFrame} layers={[caption()]} />);
    const text = screen.getByText(/Good morning/);
    expect(text.textContent).toBe('Good morning\nQortal');
    expect(text.style.backgroundColor).toBe('rgb(255, 255, 255)');
    const block = text.parentElement!;
    expect(block.style.fontSize).toBe('90px');
    expect(block.style.textAlign).toBe('left');
    expect(block.style.textTransform).toBe('uppercase');
    const box = block.parentElement!;
    expect(box).toHaveAttribute('data-rev-layer', 'caption');
    expect(box.style.left).toBe('300px');
    expect(box.style.transform).toBe(
      'translate(-50%, -50%) rotate(10deg) scale(1.5)'
    );
  });

  it('plays a video with the attributes it is given', () => {
    const { container } = render(
      <RevStage
        media={{ ...photo, type: 'video', src: 'blob:clip' }}
        frame={blurFrame}
        layers={[]}
        backdropSrc="blob:still"
        videoProps={{ muted: true, loop: true }}
      />
    );
    const video = container.querySelector('video')!;
    expect(video).toHaveAttribute('src', 'blob:clip');
    expect(video).toHaveAttribute('loop');
    expect(video.muted).toBe(true);
    expect(container.querySelector('img')).toHaveAttribute('src', 'blob:still');
  });

  it('shows nothing for media that has not arrived yet', () => {
    const { container } = render(
      <RevStage
        media={{ ...photo, type: 'video', src: null }}
        frame={blurFrame}
        layers={[]}
      />
    );
    expect(container.querySelector('video')).toBeNull();
  });

  it('lets the editor handle a layer', () => {
    const onClick = vi.fn();
    render(
      <RevStage
        media={photo}
        frame={blurFrame}
        layers={[caption()]}
        layerProps={() => ({ onClick, role: 'button', 'aria-label': 'Edit' })}
      />
    );
    const layer = screen.getByRole('button', { name: 'Edit' });
    expect(layer).toHaveAttribute('data-interactive', 'true');
    fireEvent.click(layer);
    expect(onClick).toHaveBeenCalled();
  });
});

describe('RevStage stickers', () => {
  const place = { z: 1, x: 540, y: 960, scale: 1, rotation: 0 };
  const stickers: RevLayer[] = [
    { ...place, id: 'm', type: 'mention', name: 'bob', variant: 0 },
    {
      ...place,
      id: 'l',
      type: 'link',
      url: 'qortal://APP/Q-Share',
      variant: 1,
    },
    { ...place, id: 'e', type: 'emoji', emoji: '🔥' },
    {
      ...place,
      id: 'p',
      type: 'poll',
      question: 'Coffee or tea?',
      options: [
        { id: 'a', text: 'Coffee' },
        { id: 'b', text: 'Tea' },
      ],
      variant: 0,
    },
  ];

  it('draws mention, link, emoji, and poll stickers', () => {
    render(<RevStage media={photo} frame={blurFrame} layers={stickers} />);
    expect(screen.getByText('@bob')).toBeInTheDocument();
    expect(screen.getByText('qortal://APP/Q-Share')).toBeInTheDocument();
    expect(screen.getByText('🔥')).toBeInTheDocument();
    expect(screen.getByText('Coffee or tea?')).toBeInTheDocument();
    // Not in the viewer: nothing to tap, and no results.
    expect(screen.queryByRole('button', { name: 'Vote Coffee' })).toBeNull();
    expect(screen.queryByText('75%')).toBeNull();
  });

  it('makes stickers and caption mentions tappable in the viewer', () => {
    const onMention = vi.fn();
    const onLink = vi.fn();
    const onTag = vi.fn();
    render(
      <RevStage
        media={photo}
        frame={blurFrame}
        layers={[
          ...stickers,
          caption({ id: 'c', text: 'hi @ann #qortal', background: 'none' }),
        ]}
        actions={{
          interactive: true,
          revIdentifier: 'rev-1',
          onMention,
          onLink,
          onTag,
        }}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: "Open bob's profile" }));
    expect(onMention).toHaveBeenCalledWith('bob');
    fireEvent.click(
      screen.getByRole('button', { name: 'Open qortal://APP/Q-Share' })
    );
    expect(onLink).toHaveBeenCalledWith('qortal://APP/Q-Share');
    fireEvent.click(screen.getByRole('button', { name: '@ann' }));
    expect(onMention).toHaveBeenCalledWith('ann');
    fireEvent.click(screen.getByRole('button', { name: '#qortal' }));
    expect(onTag).toHaveBeenCalledWith('qortal');
    fireEvent.click(screen.getByRole('button', { name: 'Vote Tea' }));
    expect(pollVote).toHaveBeenCalledWith('b');
  });

  it('writes a name with spaces as posts do, on a still Rev and in the viewer', () => {
    const layers = [
      caption({
        id: 'c',
        text: '@{Biohackers Corner}\n#BESTSELLER',
        background: 'none',
      }),
    ];
    const { container, unmount } = render(
      <RevStage media={photo} frame={blurFrame} layers={layers} />
    );
    expect(container.textContent).toContain('@Biohackers Corner');
    expect(container.textContent).not.toContain('{');
    unmount();

    const onMention = vi.fn();
    const onTag = vi.fn();
    render(
      <RevStage
        media={photo}
        frame={blurFrame}
        layers={layers}
        actions={{ interactive: true, onMention, onTag }}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '@Biohackers Corner' }));
    expect(onMention).toHaveBeenCalledWith('Biohackers Corner');
    fireEvent.click(screen.getByRole('button', { name: '#BESTSELLER' }));
    expect(onTag).toHaveBeenCalledWith('BESTSELLER');
  });

  it('draws a posted drawing over the media', () => {
    const { container } = render(
      <RevStage
        media={photo}
        frame={{ ...blurFrame, background: '#000000' }}
        layers={[]}
        drawingSrc="blob:drawing"
      />
    );
    expect(
      container.querySelector('img[src="blob:drawing"]')
    ).toBeInTheDocument();
  });

  describe('photo layers', () => {
    function photoLayer(
      id: string,
      overrides: Partial<RevImageLayer> = {}
    ): RevImageLayer {
      return {
        id,
        type: 'image',
        identifier: `rev_${id}`,
        width: 2000,
        height: 1000,
        z: 1,
        x: 300,
        y: 500,
        scale: 0.5,
        rotation: 15,
        ...overrides,
      };
    }

    /** What the stage draws, in order, by what each thing is. */
    const paintOrder = (container: HTMLElement) =>
      Array.from(
        container.querySelectorAll('[data-rev-stage] > *'),
        (node) =>
          (node as HTMLElement).dataset.revLayer ??
          ((node as HTMLElement).dataset.revMedia !== undefined
            ? 'media'
            : node.tagName.toLowerCase())
      );

    it('draws a photo from where its picture is, in its own shape', () => {
      const { container } = render(
        <RevStage
          media={photo}
          frame={{ ...blurFrame, background: '#000000' }}
          layers={[photoLayer('p')]}
          photoSrc={(layer) => `/arbitrary/IMAGE/ann/${layer.identifier}`}
        />
      );
      const frame = container.querySelector<HTMLElement>('[data-rev-photo]')!;
      // Fitted in a 900 square at scale 1; the layer's box scales it.
      expect(frame.style.width).toBe('900px');
      expect(frame.style.height).toBe('450px');
      expect(frame.querySelector('img')).toHaveAttribute(
        'src',
        '/arbitrary/IMAGE/ann/rev_p'
      );
      const box = frame.parentElement!;
      expect(box.style.left).toBe('300px');
      expect(box.style.transform).toBe(
        'translate(-50%, -50%) rotate(15deg) scale(0.5)'
      );
    });

    it('shows a soft tile until its picture is known', () => {
      const { container } = render(
        <RevStage media={photo} frame={blurFrame} layers={[photoLayer('p')]} />
      );
      const frame = container.querySelector('[data-rev-photo]')!;
      expect(frame.querySelector('img')).toBeNull();
    });

    it('draws a photo put behind under the media, and the rest over it', () => {
      const { container } = render(
        <RevStage
          media={photo}
          frame={{ ...blurFrame, background: '#000000' }}
          layers={[
            photoLayer('under', { behind: true }),
            caption(),
            photoLayer('over'),
          ]}
          photoSrc={() => 'blob:p'}
        />
      );
      expect(paintOrder(container)).toEqual([
        'under',
        'media',
        'caption',
        'over',
      ]);
    });

    it('lets the main photo take a drag in the editor where it covers a photo', () => {
      const behind = [photoLayer('under', { behind: true })];
      const { container, rerender } = render(
        <RevStage
          media={photo}
          frame={blurFrame}
          layers={behind}
          layerProps={() => ({})}
        />
      );
      const media = () =>
        container.querySelector<HTMLElement>('[data-rev-media]')!;
      expect(media().style.pointerEvents).toBe('auto');
      // Nothing behind it, or in the viewer: it stays out of the way.
      rerender(
        <RevStage
          media={photo}
          frame={blurFrame}
          layers={[photoLayer('over')]}
          layerProps={() => ({})}
        />
      );
      expect(media().style.pointerEvents).toBe('');
      rerender(<RevStage media={photo} frame={blurFrame} layers={behind} />);
      expect(media().style.pointerEvents).toBe('');
    });
  });
});
