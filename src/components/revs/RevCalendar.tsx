import {
  memo,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { ButtonBase } from '@mui/material';
import { alpha, type Theme } from '@mui/material/styles';
import { keyframes, styled, type CSSObject } from '@mui/system';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import TodayRoundedIcon from '@mui/icons-material/TodayRounded';
import { appGlow } from '../../styles/theme/theme';
import {
  buildMonthGrid,
  localeWeekStart,
  monthIndex,
  monthOf,
  monthTitle,
  revMonthSummary,
  sameMonth,
  weekdayLabels,
  type CalendarDay,
  type CalendarMonth,
} from '../../utils/revCalendar';
import { useQdnImageSrc } from '../../hooks/useQdnImageSrc';
import { REV_GOLD, REV_GOLD_DARK, REV_GOLD_LIGHT } from '../../styles/revRing';
import { lastInPlayOrder } from '../../utils/revOrder';
import { revPosterIdentifier, type RevRow } from '../../utils/revQdn';

/** A sideways swipe at least this long changes the month. */
const SWIPE_PX = 50;

const slideFromRight = keyframes({
  from: { opacity: 0, transform: 'translateX(36px)' },
  to: { opacity: 1, transform: 'translateX(0)' },
});

const slideFromLeft = keyframes({
  from: { opacity: 0, transform: 'translateX(-36px)' },
  to: { opacity: 1, transform: 'translateX(0)' },
});

const riseIn = keyframes({
  from: { opacity: 0, transform: 'translateY(5px)' },
  to: { opacity: 1, transform: 'translateY(0)' },
});

// The card follows each Torq theme: Hub and Quitter get their soft glow and
// a shadow; X and White stay flat, with a border, as their cards are. Its
// own width sizes what's in it, so it fits beside a featured Rev on a phone.
const Card = styled('section')(({ theme }) => {
  const dark = theme.palette.mode === 'dark';
  const themeId = (theme as Theme).torq?.id;
  const flat = themeId === 'x' || themeId === 'white';
  const glow = appGlow(theme as Theme);
  const wash = alpha(theme.palette.primary.main, dark ? 0.12 : 0.07);
  const layers = [`linear-gradient(180deg, ${wash} 0%, transparent 150px)`];
  if (!flat && glow && glow !== 'none') layers.push(glow);
  return {
    position: 'relative',
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    containerType: 'inline-size',
    padding: theme.spacing(2, 2, 1.75),
    borderRadius: Math.min(24, Number(theme.shape.borderRadius) + 6),
    border: `1px solid ${theme.palette.divider}`,
    backgroundColor: theme.palette.background.paper,
    backgroundImage: layers.join(', '),
    boxShadow: flat
      ? 'none'
      : dark
        ? '0 18px 40px -28px rgba(0, 0, 0, 0.9)'
        : '0 18px 40px -30px rgba(31, 41, 55, 0.45)',
    overflow: 'hidden',
    // Sideways swipes change the month; the page still scrolls up and down.
    touchAction: 'pan-y pinch-zoom',
    [theme.breakpoints.down('sm')]: {
      padding: theme.spacing(1.75, 1.5, 1.5),
    },
  };
});

/** Narrow enough to tighten everything: beside a featured Rev on a phone. */
const NARROW = '@container (max-width: 299px)';
/** A little room to spare. */
const SNUG = '@container (max-width: 380px)';

const Header = styled('div')({
  display: 'flex',
  alignItems: 'flex-start',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: 12,
  [NARROW]: { gap: 8, alignItems: 'center' },
});

const Heading = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 8,
  minWidth: 0,
});

const Title = styled('h2')(({ theme }) => ({
  margin: 0,
  fontFamily: 'inherit',
  fontSize: 20,
  fontWeight: 750,
  lineHeight: 1.2,
  letterSpacing: '-0.01em',
  color: theme.palette.text.primary,
  '& > span': {
    display: 'inline-block',
    animation: `${riseIn} 220ms ease-out`,
  },
  '& .year': { color: theme.palette.primary.main },
  '& .short': { display: 'none' },
  '@media (prefers-reduced-motion: reduce)': {
    '& > span': { animation: 'none' },
  },
  [SNUG]: { fontSize: 18 },
  [NARROW]: {
    fontSize: 15,
    '& .short': { display: 'inline' },
    '& .long': { display: 'none' },
  },
}));

const Summary = styled('span')(({ theme }) => {
  const dark = theme.palette.mode === 'dark';
  const gold = REV_GOLD;
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 7,
    height: 24,
    padding: '0 10px',
    borderRadius: 999,
    fontSize: 12.5,
    fontWeight: 650,
    lineHeight: 1,
    whiteSpace: 'nowrap',
    color: dark ? REV_GOLD_LIGHT : REV_GOLD_DARK,
    backgroundColor: alpha(gold, dark ? 0.16 : 0.12),
    '&::before': {
      content: '""',
      flexShrink: 0,
      width: 6,
      height: 6,
      borderRadius: '50%',
      backgroundColor: gold,
      boxShadow: `0 0 0 3px ${alpha(gold, 0.2)}`,
    },
    '&[data-empty="true"]': {
      color: theme.palette.text.secondary,
      backgroundColor: alpha(theme.palette.text.primary, dark ? 0.08 : 0.05),
      '&::before': {
        backgroundColor: theme.palette.text.disabled,
        boxShadow: 'none',
      },
    },
    // Too little room: the month's days say it.
    [NARROW]: { display: 'none' },
  };
});

const Nav = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  marginLeft: 'auto',
  [NARROW]: { gap: 4 },
});

// The same pills as the poll length picker.
const Pill = styled(ButtonBase)(({ theme }) => ({
  height: 32,
  minWidth: 32,
  padding: '0 12px',
  borderRadius: 999,
  border: `1px solid ${theme.palette.divider}`,
  backgroundColor: 'transparent',
  color: theme.palette.text.primary,
  fontFamily: 'inherit',
  fontSize: 13,
  fontWeight: 650,
  transition:
    'background-color 160ms ease, border-color 160ms ease, opacity 160ms ease',
  '& svg': { fontSize: 20 },
  '&[data-icon="true"]': { width: 32, padding: 0 },
  '&[aria-pressed="true"]': {
    borderColor: theme.palette.primary.main,
    backgroundColor: alpha(theme.palette.primary.main, 0.14),
    color: theme.palette.primary.main,
  },
  '&.Mui-disabled': { opacity: 0.38 },
  '&.Mui-focusVisible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 2,
  },
  '@media (hover: hover)': {
    '&:not(.Mui-disabled):not([aria-pressed="true"]):hover': {
      backgroundColor: alpha(theme.palette.text.primary, 0.06),
    },
  },
  // Today shows as words, or as an icon where the words don't fit.
  '& .today-icon': { display: 'none' },
  [NARROW]: {
    height: 26,
    minWidth: 26,
    padding: '0 9px',
    fontSize: 12,
    '& svg': { fontSize: 18 },
    '&[data-icon="true"], &[data-today-pill="true"]': {
      width: 26,
      padding: 0,
    },
    '& .today-words': { display: 'none' },
    '& .today-icon': { display: 'block' },
  },
}));

const Weekdays = styled('div')(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
  margin: theme.spacing(2.25, 0, 1),
  '& > span': {
    overflow: 'hidden',
    textAlign: 'center',
    whiteSpace: 'nowrap',
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: theme.palette.text.secondary,
  },
  '& .narrow': { display: 'none' },
  [SNUG]: {
    '& .short': { display: 'none' },
    '& .narrow': { display: 'inline' },
  },
  [NARROW]: {
    margin: theme.spacing(1.25, 0, 0.5),
    '& > span': { fontSize: 10, letterSpacing: '0.02em' },
  },
}));

// Room around the days for the rings and counts, which sit outside the
// circles, while the sliding month stays clipped to the card. Beside a
// taller featured Rev it grows, and the weeks spread out.
const Viewport = styled('div')({
  flex: '1 1 auto',
  display: 'flex',
  flexDirection: 'column',
  margin: '0 -6px',
  padding: '6px 6px 4px',
  overflow: 'hidden',
});

const Days = styled('div')(({ theme }) => ({
  flex: '1 1 auto',
  display: 'grid',
  gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
  rowGap: 10,
  alignContent: 'space-evenly',
  justifyItems: 'center',
  alignItems: 'center',
  '&[data-slide="next"]': {
    animation: `${slideFromRight} 300ms cubic-bezier(0.2, 0.8, 0.2, 1)`,
  },
  '&[data-slide="prev"]': {
    animation: `${slideFromLeft} 300ms cubic-bezier(0.2, 0.8, 0.2, 1)`,
  },
  '@media (prefers-reduced-motion: reduce)': {
    '&[data-slide]': { animation: 'none' },
  },
  [theme.breakpoints.down('sm')]: { rowGap: 8 },
  [NARROW]: { rowGap: 5 },
}));

// About 40px, smaller when seven columns don't leave room for the rings
// (4px each side) and a sliver between neighbours.
function dayShape(theme: Theme): CSSObject {
  return {
    position: 'relative',
    boxSizing: 'border-box',
    width: 'min(40px, calc(100% - 10px))',
    aspectRatio: '1 / 1',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 13.5,
    fontWeight: 600,
    lineHeight: 1,
    fontVariantNumeric: 'tabular-nums',
    color: theme.palette.text.secondary,
    [theme.breakpoints.up('sm')]: {
      width: 'min(46px, calc(100% - 10px))',
      fontSize: 14,
    },
    [NARROW]: {
      width: 'min(40px, calc(100% - 6px))',
      fontSize: 11,
    },
  };
}

const PlainDay = styled('span')(({ theme }) => ({
  ...dayShape(theme as Theme),
  '&[data-today="true"]': {
    color: theme.palette.text.primary,
    fontWeight: 800,
    boxShadow: `inset 0 0 0 2px ${theme.palette.primary.main}`,
  },
  '&[data-future="true"]': { opacity: 0.35 },
}));

const RevDay = styled('button')(({ theme }) => {
  const gold = REV_GOLD;
  const shape = dayShape(theme as Theme);
  const paper = theme.palette.background.paper;
  const dark = theme.palette.mode === 'dark';
  // A day whose Revs have all been watched: grey, so the gold days are new.
  const watched = dark ? theme.palette.grey[600] : theme.palette.grey[400];
  const watchedCount = dark ? theme.palette.grey[700] : theme.palette.grey[600];
  return {
    ...shape,
    margin: 0,
    padding: 0,
    border: 0,
    cursor: 'pointer',
    fontFamily: 'inherit',
    fontWeight: 800,
    color: '#fff',
    // Shows while the poster loads, and if it never does.
    background: `linear-gradient(135deg, ${gold}, ${alpha(gold, 0.62)})`,
    // The ring sits outside the poster, with a gap in the card's colour.
    boxShadow: `0 0 0 2px ${paper}, 0 0 0 4px ${gold}`,
    transition: 'transform 160ms ease',
    WebkitTapHighlightColor: 'transparent',
    '& > img': {
      position: 'absolute',
      inset: 0,
      width: '100%',
      height: '100%',
      borderRadius: '50%',
      objectFit: 'cover',
    },
    // Keeps the day's number readable on any poster.
    '&::after': {
      content: '""',
      position: 'absolute',
      inset: 0,
      borderRadius: '50%',
      background:
        'radial-gradient(circle, rgba(0, 0, 0, 0.42) 0%, rgba(0, 0, 0, 0.16) 72%)',
      pointerEvents: 'none',
    },
    '& .number': {
      position: 'relative',
      zIndex: 1,
      textShadow: '0 1px 2px rgba(0, 0, 0, 0.55)',
    },
    '&[data-today="true"] .number': {
      padding: '3px 6px',
      borderRadius: 999,
      backgroundColor: theme.palette.primary.main,
      color: theme.palette.primary.contrastText,
      textShadow: 'none',
    },
    '&[data-watched="true"]': {
      boxShadow: `0 0 0 2px ${paper}, 0 0 0 4px ${watched}`,
      '& [data-count]': { backgroundColor: watchedCount, color: '#fff' },
    },
    // The day shown under the calendar.
    '&[data-selected="true"]': {
      boxShadow: `0 0 0 2px ${paper}, 0 0 0 4px ${theme.palette.primary.main}`,
    },
    [NARROW]: {
      // This key replaces the shape's own, so its small sizes come along.
      ...(shape[NARROW] as CSSObject),
      // Thinner rings, so the rings of days side by side don't overlap.
      boxShadow: `0 0 0 1.5px ${paper}, 0 0 0 3px ${gold}`,
      '&[data-watched="true"]': {
        boxShadow: `0 0 0 1.5px ${paper}, 0 0 0 3px ${watched}`,
      },
      '&[data-today="true"] .number': { padding: '2px 4px' },
      '&[data-selected="true"]': {
        boxShadow: `0 0 0 1.5px ${paper}, 0 0 0 3px ${theme.palette.primary.main}`,
      },
    },
    '&:focus-visible': {
      outline: `2px solid ${theme.palette.primary.main}`,
      outlineOffset: 5,
    },
    '&:active': { transform: 'scale(0.94)' },
    '@media (hover: hover)': {
      '&:hover': { transform: 'scale(1.08)' },
    },
    '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
  };
});

const Count = styled('span')(({ theme }) => ({
  position: 'absolute',
  zIndex: 2,
  top: -5,
  right: -7,
  boxSizing: 'border-box',
  minWidth: 18,
  height: 18,
  padding: '0 4px',
  borderRadius: 999,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  border: `2px solid ${theme.palette.background.paper}`,
  backgroundColor: REV_GOLD,
  color: '#1f1606',
  fontSize: 10,
  fontWeight: 800,
  lineHeight: 1,
  // It would cover the day's number; the ring still marks the day.
  [NARROW]: { display: 'none' },
}));

let dayLabelFormat: Intl.DateTimeFormat | null = null;

function dayLabel(date: Date, revs: number, watched: boolean): string {
  if (!dayLabelFormat) {
    dayLabelFormat = new Intl.DateTimeFormat(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });
  }
  const count = `${revs} ${revs === 1 ? 'Rev' : 'Revs'}`;
  const seen = watched ? ', watched' : '';
  return `${dayLabelFormat.format(date)}: ${count}${seen}`;
}

/** A day's last poster, fetched again if this node didn't have it yet. */
function DayCover({ row }: { row: RevRow }) {
  const poster = useQdnImageSrc(
    row.name,
    'IMAGE',
    revPosterIdentifier(row.identifier)
  );
  return (
    <img
      src={poster.src}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={poster.onError}
      style={poster.failed ? { display: 'none' } : undefined}
    />
  );
}

function Day({
  day,
  revs,
  selected,
  watched,
  onOpen,
}: {
  day: CalendarDay;
  revs: RevRow[] | undefined;
  selected: boolean;
  watched: boolean;
  onOpen: (revs: RevRow[], from: HTMLElement) => void;
}) {
  if (!day.inMonth) return <span aria-hidden />;
  const number = day.date.getDate();
  const today = day.isToday ? 'true' : undefined;

  if (!revs?.length) {
    return (
      <PlainDay
        data-day={day.key}
        data-today={today}
        data-future={day.isFuture ? 'true' : undefined}
      >
        {number}
      </PlainDay>
    );
  }

  // The Rev that plays last, as a set shared together is ordered.
  const cover = lastInPlayOrder(revs)!;
  return (
    <RevDay
      type="button"
      data-day={day.key}
      // Where a viewer that played on to this day shrinks back to.
      data-rev-day={day.key}
      data-revs={revs.length}
      data-today={today}
      data-selected={selected ? 'true' : undefined}
      data-watched={watched ? 'true' : undefined}
      aria-label={dayLabel(day.date, revs.length, watched)}
      onClick={(event) => onOpen(revs, event.currentTarget)}
    >
      <DayCover row={cover} />
      <span className="number">{number}</span>
      {revs.length > 1 ? (
        <Count aria-hidden data-count="">
          {revs.length > 99 ? '99+' : revs.length}
        </Count>
      ) : null}
    </RevDay>
  );
}

interface RevCalendarProps {
  month: CalendarMonth;
  /** The person's Revs by local day (see groupRevsByDay). */
  revsByDay: Map<string, RevRow[]>;
  canGoBack: boolean;
  canGoForward: boolean;
  /** -1 for the month before, 1 for the month after. */
  onChangeMonth: (step: number) => void;
  onToday: () => void;
  /** `from` is the day tapped, for the viewer to grow out of. */
  onOpenDay: (revs: RevRow[], from: HTMLElement) => void;
  /** The day shown under the calendar (a dayKey), marked. */
  selectedDay?: string | null;
  /** Days (dayKeys) whose Revs have all been watched: their rings go grey. */
  watchedDays?: ReadonlySet<string>;
}

/**
 * A month of Revs: each day someone posted shows that day's newest poster in
 * a gold ring, grey once watched. Chevrons or a sideways swipe change the
 * month.
 */
export const RevCalendar = memo(function RevCalendar({
  month,
  revsByDay,
  canGoBack,
  canGoForward,
  onChangeMonth,
  onToday,
  onOpenDay,
  selectedDay = null,
  watchedDays,
}: RevCalendarProps) {
  const { year, month: monthNumber } = month;
  const weekStart = useMemo(() => localeWeekStart(), []);
  const labels = useMemo(
    () => ({
      short: weekdayLabels(weekStart, 'short'),
      narrow: weekdayLabels(weekStart, 'narrow'),
    }),
    [weekStart]
  );
  const days = useMemo(
    () => buildMonthGrid(year, monthNumber, weekStart).flat(),
    [year, monthNumber, weekStart]
  );
  const title = useMemo(
    () => monthTitle(year, monthNumber),
    [year, monthNumber]
  );
  const summary = useMemo(() => {
    let revs = 0;
    let active = 0;
    for (const day of days) {
      const list = day.inMonth ? revsByDay.get(day.key) : undefined;
      if (!list?.length) continue;
      revs += list.length;
      active += 1;
    }
    return { revs, active };
  }, [days, revsByDay]);

  // The new month slides in from the side it came from.
  const index = monthIndex(month);
  const [slide, setSlide] = useState({ index, direction: 0 });
  if (slide.index !== index) {
    setSlide({ index, direction: index > slide.index ? 1 : -1 });
  }

  const swipe = useRef<{ id: number; x: number; y: number } | null>(null);
  const swiped = useRef(false);

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    swiped.current = false;
    if (event.pointerType === 'mouse') return;
    swipe.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    };
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    const start = swipe.current;
    swipe.current = null;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    // The finger lifting after a swipe must not also open a day.
    swiped.current = true;
    if (dx < 0 && canGoForward) onChangeMonth(1);
    else if (dx > 0 && canGoBack) onChangeMonth(-1);
  };

  const onClickCapture = (event: ReactMouseEvent<HTMLElement>) => {
    if (!swiped.current) return;
    swiped.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  const current = sameMonth(month, monthOf(Date.now()));

  return (
    <Card
      aria-label="Revs calendar"
      data-testid="rev-calendar"
      data-no-tab-swipe=""
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        swipe.current = null;
      }}
      onClickCapture={onClickCapture}
    >
      <Header>
        <Heading>
          <Title aria-live="polite" data-testid="rev-calendar-title">
            <span key={index}>
              <span className="short">{title.short}</span>
              <span className="long">{title.month}</span>{' '}
              <span className="year">{title.year}</span>
            </span>
          </Title>
          <Summary
            data-empty={summary.revs ? undefined : 'true'}
            data-testid="rev-calendar-summary"
          >
            {revMonthSummary(summary.revs, summary.active)}
          </Summary>
        </Heading>
        <Nav>
          <Pill
            data-icon="true"
            aria-label="Previous month"
            title="Previous month"
            disabled={!canGoBack}
            onClick={() => onChangeMonth(-1)}
            data-testid="rev-calendar-prev"
          >
            <ChevronLeftRoundedIcon />
          </Pill>
          <Pill
            aria-label="Today"
            aria-pressed={current}
            onClick={onToday}
            data-today-pill="true"
            data-testid="rev-calendar-today"
          >
            <span className="today-words">Today</span>
            <TodayRoundedIcon className="today-icon" />
          </Pill>
          <Pill
            data-icon="true"
            aria-label="Next month"
            title="Next month"
            disabled={!canGoForward}
            onClick={() => onChangeMonth(1)}
            data-testid="rev-calendar-next"
          >
            <ChevronRightRoundedIcon />
          </Pill>
        </Nav>
      </Header>

      <Weekdays aria-hidden>
        {labels.short.map((label, column) => (
          <span key={column}>
            <span className="short">{label}</span>
            <span className="narrow">{labels.narrow[column]}</span>
          </span>
        ))}
      </Weekdays>

      <Viewport>
        <Days
          key={index}
          role="group"
          aria-label={`${title.month} ${title.year}`}
          data-slide={
            slide.direction > 0
              ? 'next'
              : slide.direction < 0
                ? 'prev'
                : undefined
          }
          data-testid="rev-calendar-days"
        >
          {days.map((day) => (
            <Day
              key={day.key}
              day={day}
              revs={day.inMonth ? revsByDay.get(day.key) : undefined}
              selected={day.inMonth && day.key === selectedDay}
              watched={Boolean(watchedDays?.has(day.key))}
              onOpen={onOpenDay}
            />
          ))}
        </Days>
      </Viewport>
    </Card>
  );
});
