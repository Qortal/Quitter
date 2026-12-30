import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { QortalAvatar } from '../QortalAvatar';
import { RevColorPicker } from './RevColorPicker';
import { RevText } from './RevStage';
import { useFollowedNamesDB } from '../../hooks/useFollowingListDB';
import { useMentionSearch } from '../../hooks/useMentionSearch';
import {
  afterPickedMention,
  extractMentionQuery,
  mentionWordAfterCaret,
  suggestionForEnter,
} from '../../utils/mentionSearch';
import { ButtonBase, IconButton, Slider } from '@mui/material';
import { keyframes, styled } from '@mui/system';
import FormatAlignCenterIcon from '@mui/icons-material/FormatAlignCenter';
import FormatAlignLeftIcon from '@mui/icons-material/FormatAlignLeft';
import FormatAlignRightIcon from '@mui/icons-material/FormatAlignRight';
import BlockIcon from '@mui/icons-material/Block';
import ColorizeIcon from '@mui/icons-material/Colorize';
import FormatColorFillIcon from '@mui/icons-material/FormatColorFill';
import TextFieldsIcon from '@mui/icons-material/TextFields';
import { REV_LAYER_MAX_WIDTH, REV_MAX_TEXT_CHARS } from '../../constants/revs';
import {
  REV_TEXT_ALIGNS,
  REV_TEXT_BACKGROUNDS,
  REV_TEXT_MAX_SIZE,
  REV_TEXT_MIN_SIZE,
  REV_TEXT_STYLES,
  type RevTextAlign,
  type RevTextLayer,
} from '../../utils/revLayers';
import {
  REV_TEXT_COLORS,
  REV_TEXT_FONTS,
  REV_TEXT_STYLE_LABELS,
  explicitTextColors,
  mentionToken,
  revTextPaint,
  withTextBackground,
} from '../../utils/revText';
import { REV_EASE_OUT, REV_SPRING } from '../../utils/revMotion';

export type RevTextDraft = Pick<
  RevTextLayer,
  | 'text'
  | 'style'
  | 'color'
  | 'background'
  | 'backgroundColor'
  | 'align'
  | 'size'
>;

/** What the colour swatches paint: the words, or the highlight behind them. */
type ColorTarget = 'text' | 'background';

interface RevTextToolProps {
  initial: RevTextDraft;
  /** Stage pixels to screen pixels, so the draft shows at its real size. */
  stageScale: number;
  onDone: (draft: RevTextDraft) => void;
  /** Holds the stage, for picking a colour off the photo. */
  stageAreaRef?: RefObject<HTMLElement | null>;
  /**
   * The photo drawn as framed, for the colour picker. Without it there is
   * no picker.
   */
  loadComposite?: () => Promise<HTMLCanvasElement | null>;
  /** Picking started (true) or ended (false), to hold a video still. */
  onPicking?: (picking: boolean) => void;
}

const fadeIn = keyframes({
  from: { opacity: 0 },
  to: { opacity: 1 },
});

const riseIn = keyframes({
  from: { opacity: 0, transform: 'translateY(16px)' },
  to: { opacity: 1, transform: 'none' },
});

// The shade fades in while the field and its controls rise into place.
const Overlay = styled('div')({
  position: 'absolute',
  inset: 0,
  zIndex: 5,
  display: 'flex',
  flexDirection: 'column',
  backgroundColor: 'rgba(0, 0, 0, 0.62)',
  backdropFilter: 'blur(2px)',
  color: '#fff',
  animation: `${fadeIn} 0.22s ${REV_EASE_OUT}`,
  '& > *': { animation: `${riseIn} 0.22s ${REV_EASE_OUT}` },
  '@media (prefers-reduced-motion: reduce)': {
    animation: 'none',
    '& > *': { animation: 'none' },
  },
  // While a colour is picked off the photo, only the picker shows.
  '&[data-picking="true"]': {
    backgroundColor: 'transparent',
    backdropFilter: 'none',
    '& > :not([data-testid="rev-color-picker"])': { visibility: 'hidden' },
  },
});

// Buttons shrink a little under the finger.
const pressable = {
  transition: 'scale 0.14s ease',
  '&:active': { scale: '0.92' },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
    '&:active': { scale: 'none' },
  },
};

const TopRow = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  padding: '10px 12px',
  '& .MuiIconButton-root': {
    color: '#fff',
    ...pressable,
    transition: 'background-color 150ms ease, scale 0.14s ease',
  },
});

const DoneButton = styled(ButtonBase)({
  marginLeft: 'auto',
  padding: '8px 18px',
  borderRadius: 999,
  fontSize: 16,
  fontWeight: 750,
  color: '#fff',
  ...pressable,
});

const Body = styled('div')({
  position: 'relative',
  flex: '1 1 auto',
  minHeight: 0,
  display: 'flex',
});

const SizeRail = styled('div')({
  position: 'absolute',
  zIndex: 1,
  left: 10,
  top: 12,
  height: 'min(220px, calc(100% - 24px))',
  '& .MuiSlider-root': { color: '#fff' },
});

// Long captions scroll here instead of being cut off under the controls.
const FieldArea = styled('div')({
  flex: 1,
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  padding: '10px 12px 10px 48px',
  scrollbarWidth: 'none',
  '&::-webkit-scrollbar': { display: 'none' },
});

// What the scaled caption takes up; centred while it fits.
const FieldFrame = styled('div')({
  position: 'relative',
  flexShrink: 0,
  margin: 'auto',
});

// The caption at the stage's own size, so it wraps exactly where it will on
// the Rev, then scaled to fit the screen.
const FieldStage = styled('div')({
  position: 'absolute',
  top: 0,
  left: 0,
  width: REV_LAYER_MAX_WIDTH,
  transformOrigin: 'top left',
});

// Typing happens in an invisible box over the drawn caption.
const Field = styled('textarea')({
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  margin: 0,
  border: 'none',
  outline: 'none',
  resize: 'none',
  background: 'transparent',
  overflow: 'hidden',
  color: 'transparent',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  '&::placeholder': { color: 'rgba(255, 255, 255, 0.6)' },
  '&::selection': { backgroundColor: 'rgba(255, 255, 255, 0.3)' },
});

const Controls = styled('div')({
  flexShrink: 0,
  paddingBottom: 'max(6px, env(safe-area-inset-bottom))',
});

// A row that scrolls sideways on narrow phones, centred when it all fits.
const Scroller = styled('div')({
  overflowX: 'auto',
  scrollbarWidth: 'none',
  '&::-webkit-scrollbar': { display: 'none' },
});

const Track = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 7,
  width: 'max-content',
  margin: '0 auto',
  padding: '5px 12px',
});

const TargetGroup = styled('div')({
  flexShrink: 0,
  display: 'flex',
  gap: 2,
  padding: 2,
  borderRadius: 999,
  backgroundColor: 'rgba(255, 255, 255, 0.16)',
});

const TargetButton = styled(ButtonBase)({
  width: 32,
  height: 28,
  borderRadius: 999,
  color: 'rgba(255, 255, 255, 0.85)',
  transition: 'background-color 0.2s ease, color 0.2s ease, scale 0.14s ease',
  '& svg': { fontSize: 18 },
  '&[aria-pressed="true"]': { backgroundColor: '#fff', color: '#111' },
  '&:active': { scale: '0.92' },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
    '&:active': { scale: 'none' },
  },
});

const StyleChip = styled(ButtonBase)({
  flexShrink: 0,
  padding: '5px 12px',
  borderRadius: 999,
  fontSize: 13.5,
  color: '#fff',
  border: '1.5px solid rgba(255, 255, 255, 0.55)',
  '&[aria-pressed="true"]': {
    backgroundColor: '#fff',
    color: '#111',
    borderColor: '#fff',
  },
  ...pressable,
});

// The chosen colour grows with a little spring.
const Swatch = styled(ButtonBase)({
  flexShrink: 0,
  width: 26,
  height: 26,
  borderRadius: '50%',
  border: '2.5px solid #fff',
  boxShadow: '0 1px 4px rgba(0, 0, 0, 0.35)',
  '&[aria-pressed="true"]': {
    transform: 'scale(1.18)',
    boxShadow: '0 0 0 2px rgba(0, 0, 0, 0.6), 0 0 0 4px #fff',
  },
  ...pressable,
  transition: `transform 0.24s ${REV_SPRING}, scale 0.14s ease`,
});

// Pick a colour off the photo.
const PickSwatch = styled(Swatch)({
  display: 'grid',
  placeItems: 'center',
  color: '#fff',
  background:
    'conic-gradient(from 210deg, #f91880, #ffb800, #5eb049, #1d9bf0, #7856ff, #f91880)',
  '& svg': {
    fontSize: 16,
    filter: 'drop-shadow(0 1px 1px rgba(0, 0, 0, 0.6))',
  },
});

const NoneSwatch = styled(Swatch)({
  display: 'grid',
  placeItems: 'center',
  color: '#ff5a5a',
  backgroundColor: 'rgba(0, 0, 0, 0.35)',
  '& svg': { fontSize: 18 },
});

const Divider = styled('span')({
  flexShrink: 0,
  width: 1.5,
  height: 22,
  margin: '0 3px',
  borderRadius: 1,
  backgroundColor: 'rgba(255, 255, 255, 0.35)',
});

const Suggestions = styled('div')({
  display: 'flex',
  gap: 8,
  overflowX: 'auto',
  padding: '4px 16px 8px',
  scrollbarWidth: 'none',
  '&::-webkit-scrollbar': { display: 'none' },
});

const Suggestion = styled(ButtonBase)({
  flexShrink: 0,
  gap: 8,
  padding: '5px 14px 5px 5px',
  borderRadius: 999,
  fontSize: 14,
  fontWeight: 650,
  color: '#111',
  backgroundColor: '#fff',
  // The one Enter takes.
  '&[aria-selected="true"]': { boxShadow: 'inset 0 0 0 2.5px #1d9bf0' },
});

const ALIGN_ICONS: Record<RevTextAlign, typeof FormatAlignCenterIcon> = {
  left: FormatAlignLeftIcon,
  center: FormatAlignCenterIcon,
  right: FormatAlignRightIcon,
};

// Where the preview caption "sits": only its look matters here.
const PREVIEW_PLACE = {
  id: 'draft',
  type: 'text' as const,
  z: 0,
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
};

function next<T>(values: readonly T[], current: T): T {
  return values[(values.indexOf(current) + 1) % values.length];
}

/** Write or change one caption: style, colour, highlight, alignment, size. */
export function RevTextTool({
  initial,
  stageScale,
  onDone,
  stageAreaRef,
  loadComposite,
  onPicking,
}: RevTextToolProps) {
  const [draft, setDraft] = useState<RevTextDraft>(() =>
    explicitTextColors(initial)
  );
  const [target, setTarget] = useState<ColorTarget>('text');
  // The framed photo, while a colour is being picked off it.
  const [composite, setComposite] = useState<HTMLCanvasElement | null>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const fetchFollowed = useFollowedNamesDB();
  const [followed, setFollowed] = useState<string[]>([]);
  const { suggestions, search, reset } = useMentionSearch(followed);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const offered = suggestions.slice(0, 6);
  // "meet @ home" and then Enter is a new line, not a name.
  const enterPick =
    mentionQuery === null || /^\s/.test(mentionQuery)
      ? null
      : suggestionForEnter(offered, mentionQuery);
  // Names put in from the list. Followed by a space, one is finished, so
  // the words typed after it aren't looked up as part of a name.
  const pickedRef = useRef(new Set<string>());

  useEffect(() => {
    void fetchFollowed().then(setFollowed, () => setFollowed([]));
  }, [fetchFollowed]);

  // Typing @ looks up names, the people you follow first.
  const readMention = () => {
    const field = fieldRef.current;
    if (!field) return;
    const caret = field.selectionStart ?? field.value.length;
    const before = field.value.slice(0, caret);
    const typed = afterPickedMention(before, pickedRef.current)
      ? null
      : extractMentionQuery(before);
    // "@" put in front of a word already written looks up the whole word.
    const query =
      typed === null
        ? null
        : typed + mentionWordAfterCaret(typed, field.value.slice(caret));
    setMentionQuery(query);
    if (query === null) reset();
    else search(query);
  };

  const insertMention = (name: string) => {
    const field = fieldRef.current;
    if (!field) return;
    const caret = field.selectionStart ?? field.value.length;
    const before = field.value.slice(0, caret);
    const at = before.lastIndexOf('@');
    if (at < 0) return;
    pickedRef.current.add(mentionToken(name));
    const token = `${mentionToken(name)} `;
    // The rest of a word "@" was put in front of goes with the pick.
    const tail = mentionWordAfterCaret(
      before.slice(at + 1),
      field.value.slice(caret)
    );
    const rest = field.value.slice(caret + tail.length).replace(/^ /, '');
    const text = `${before.slice(0, at)}${token}${rest}`;
    setDraft((current) => ({ ...current, text }));
    setMentionQuery(null);
    reset();
    window.requestAnimationFrame(() => {
      const position = at + token.length;
      field.focus();
      field.setSelectionRange(position, position);
    });
  };
  const paint = revTextPaint(draft);
  const highlighted = Boolean(paint.backgroundColor);
  const AlignIcon = ALIGN_ICONS[draft.align];
  const lineHeight = highlighted ? 1.42 : 1.18;

  // The caption is drawn at its size on the Rev, or smaller if the screen
  // is narrower, so it wraps exactly as it will once placed.
  const areaRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [areaWidth, setAreaWidth] = useState(0);
  const [stageHeight, setStageHeight] = useState(0);
  const fit =
    areaWidth > 0
      ? Math.min(stageScale, areaWidth / REV_LAYER_MAX_WIDTH)
      : stageScale;

  useLayoutEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    const measure = () => {
      const style = getComputedStyle(area);
      setAreaWidth(
        area.clientWidth -
          parseFloat(style.paddingLeft || '0') -
          parseFloat(style.paddingRight || '0')
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    setStageHeight(stageRef.current?.offsetHeight ?? 0);
  }, [draft, fit]);

  useEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.focus({ preventScroll: true });
    const end = field.value.length;
    field.setSelectionRange(end, end);
  }, []);

  const update = (patch: Partial<RevTextDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));

  // Off, a solid highlight, a see-through one, then off again. Turning it on
  // brings back the last highlight colour, or starts from the text colour,
  // and the swatches then colour the highlight.
  const cycleHighlight = () => {
    setDraft((current) => {
      const background = next(REV_TEXT_BACKGROUNDS, current.background);
      if (current.background !== 'none') return { ...current, background };
      return withTextBackground(
        { ...current, background },
        current.backgroundColor ?? current.color
      );
    });
    setTarget(draft.background === 'soft' ? 'text' : 'background');
  };

  const paintWith = (color: string) => {
    if (target === 'text') update({ color });
    else setDraft((current) => withTextBackground(current, color));
  };

  const startPicking = async () => {
    if (!loadComposite) return;
    fieldRef.current?.blur();
    onPicking?.(true);
    const canvas = await loadComposite().catch(() => null);
    if (canvas) {
      setComposite(canvas);
    } else {
      onPicking?.(false);
    }
  };

  const stopPicking = (color?: string) => {
    setComposite(null);
    onPicking?.(false);
    if (color) paintWith(color);
    window.requestAnimationFrame(() =>
      fieldRef.current?.focus({ preventScroll: true })
    );
  };

  const current = target === 'text' ? draft.color : draft.backgroundColor;
  const showsHighlight = target === 'background' && draft.background !== 'none';
  // A colour picked off the photo gets its own swatch.
  const custom =
    current &&
    (target === 'text' || showsHighlight) &&
    !REV_TEXT_COLORS.some((color) => color === current)
      ? current
      : null;

  return (
    <Overlay
      data-testid="rev-text-tool"
      data-picking={composite ? 'true' : undefined}
      onPointerDown={(event) => event.stopPropagation()}
      // Escape steps back one thing at a time: a colour being picked, then
      // the name suggestions, then the caption, kept as Done keeps it. The
      // editor's own Escape would ask to throw the whole Rev away.
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        if (composite) stopPicking();
        else if (mentionQuery !== null && suggestions.length) {
          setMentionQuery(null);
          reset();
        } else onDone(draft);
      }}
    >
      <TopRow>
        <IconButton
          aria-label={`Align text ${next(REV_TEXT_ALIGNS, draft.align)}`}
          onClick={() => update({ align: next(REV_TEXT_ALIGNS, draft.align) })}
        >
          <AlignIcon />
        </IconButton>
        <IconButton
          aria-label="Change text highlight"
          aria-pressed={draft.background !== 'none'}
          onClick={cycleHighlight}
        >
          <FormatColorFillIcon />
        </IconButton>
        <DoneButton onClick={() => onDone(draft)}>Done</DoneButton>
      </TopRow>

      <Body>
        <SizeRail>
          <Slider
            orientation="vertical"
            aria-label="Text size"
            min={REV_TEXT_MIN_SIZE}
            max={REV_TEXT_MAX_SIZE}
            value={draft.size}
            onChange={(_, value) => update({ size: value as number })}
          />
        </SizeRail>
        <FieldArea ref={areaRef}>
          <FieldFrame
            style={{
              width: REV_LAYER_MAX_WIDTH * fit,
              height: stageHeight * fit,
            }}
          >
            <FieldStage
              ref={stageRef}
              style={{
                transform: `scale(${fit})`,
                minHeight: draft.size * lineHeight,
              }}
            >
              {draft.text && (
                <RevText
                  raw
                  layer={{
                    ...PREVIEW_PLACE,
                    ...draft,
                    // Keeps a last empty line as tall as the box's.
                    text: `${draft.text}\u200b`,
                  }}
                />
              )}
              <Field
                ref={fieldRef}
                value={draft.text}
                maxLength={REV_MAX_TEXT_CHARS}
                placeholder="Type something"
                aria-label="Rev text"
                onChange={(event) => {
                  update({ text: event.target.value });
                  readMention();
                }}
                onSelect={readMention}
                // Enter and Tab take the marked name, as in Torq's other
                // boxes; with no name on offer they do what they always did.
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== 'Tab') return;
                  if (event.shiftKey || event.nativeEvent.isComposing) return;
                  if (enterPick === null) return;
                  event.preventDefault();
                  insertMention(enterPick);
                }}
                style={{
                  ...REV_TEXT_FONTS[draft.style],
                  fontSize: draft.size,
                  lineHeight,
                  textAlign: draft.align,
                  // A highlight pads each line; the words start after it.
                  padding: highlighted ? '0 0.36em' : 0,
                  caretColor: paint.color ?? '#ffffff',
                }}
              />
            </FieldStage>
          </FieldFrame>
        </FieldArea>
      </Body>

      {mentionQuery !== null && suggestions.length > 0 && (
        <Suggestions role="listbox" aria-label="Mention suggestions">
          {offered.map((name) => (
            <Suggestion
              key={name}
              role="option"
              aria-selected={name === enterPick}
              onClick={() => insertMention(name)}
            >
              <QortalAvatar
                name={name}
                alt=""
                revRing={false}
                sx={{ width: 26, height: 26 }}
              >
                {name[0]?.toUpperCase()}
              </QortalAvatar>
              @{name}
            </Suggestion>
          ))}
        </Suggestions>
      )}

      <Controls>
        <Scroller>
          <Track role="group" aria-label="Text style">
            {REV_TEXT_STYLES.map((style) => (
              <StyleChip
                key={style}
                aria-pressed={draft.style === style}
                onClick={() => update({ style })}
                style={REV_TEXT_FONTS[style]}
              >
                {REV_TEXT_STYLE_LABELS[style]}
              </StyleChip>
            ))}
          </Track>
        </Scroller>
        <Scroller>
          <Track>
            <TargetGroup role="group" aria-label="Colour for">
              <TargetButton
                aria-label="Text"
                title="Text colour"
                aria-pressed={target === 'text'}
                onClick={() => setTarget('text')}
              >
                <TextFieldsIcon aria-hidden />
              </TargetButton>
              <TargetButton
                aria-label="Background"
                title="Background colour"
                aria-pressed={target === 'background'}
                onClick={() => setTarget('background')}
              >
                <FormatColorFillIcon aria-hidden />
              </TargetButton>
            </TargetGroup>
            <Divider aria-hidden />
            <Track
              role="group"
              aria-label={
                target === 'text' ? 'Text colour' : 'Background colour'
              }
              sx={{ p: 0, m: 0 }}
            >
              {loadComposite && stageAreaRef && (
                <PickSwatch
                  aria-label="Pick a colour from the photo"
                  title="Pick a colour from the photo"
                  onClick={() => void startPicking()}
                >
                  <ColorizeIcon />
                </PickSwatch>
              )}
              {target === 'background' && (
                <NoneSwatch
                  aria-label="No background"
                  title="No background"
                  aria-pressed={draft.background === 'none'}
                  onClick={() => update({ background: 'none' })}
                >
                  <BlockIcon />
                </NoneSwatch>
              )}
              {custom && (
                <Swatch
                  aria-label={`Picked colour ${custom}`}
                  aria-pressed
                  onClick={() => paintWith(custom)}
                  style={{ backgroundColor: custom }}
                />
              )}
              {REV_TEXT_COLORS.map((color) => (
                <Swatch
                  key={color}
                  aria-label={
                    target === 'text'
                      ? `Colour ${color}`
                      : `Background ${color}`
                  }
                  aria-pressed={
                    target === 'text'
                      ? draft.color === color
                      : showsHighlight && draft.backgroundColor === color
                  }
                  onClick={() => paintWith(color)}
                  style={{ backgroundColor: color }}
                />
              ))}
            </Track>
          </Track>
        </Scroller>
      </Controls>

      {composite && stageAreaRef && (
        <RevColorPicker
          stageAreaRef={stageAreaRef}
          composite={composite}
          onPick={(color) => stopPicking(color)}
          onCancel={() => stopPicking()}
        />
      )}
    </Overlay>
  );
}
