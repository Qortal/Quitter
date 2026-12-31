import { useMemo } from 'react';
import { ButtonBase } from '@mui/material';
import { styled } from '@mui/system';
import { QortalAvatar } from '../QortalAvatar';
import { useSuperLikeMessages } from '../../hooks/useSuperLikes';
import { formatSuperLikeQort, type SuperLiker } from '../../utils/superLikes';
import { SUPER_GOLD } from '../superlikes/superLikeStyle';

const Row = styled('div')({
  display: 'flex',
  alignItems: 'flex-start',
  gap: 10,
  padding: '8px 14px',
  '&[data-pending="true"]': { opacity: 0.6 },
});

const Name = styled(ButtonBase)({
  minWidth: 0,
  maxWidth: '100%',
  fontSize: 14,
  fontWeight: 700,
  color: '#fff',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  justifyContent: 'flex-start',
  '&:hover': { textDecoration: 'underline' },
});

const Sent = styled('span')({
  flexShrink: 0,
  fontSize: 13,
  fontWeight: 750,
  color: '#e6c56f',
  fontVariantNumeric: 'tabular-nums',
});

const Message = styled('p')({
  margin: '2px 0 0',
  fontSize: 13.5,
  lineHeight: 1.35,
  color: 'rgba(255, 255, 255, 0.85)',
  overflowWrap: 'anywhere',
  display: '-webkit-box',
  WebkitLineClamp: 3,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
});

/**
 * Who SuperLiked a Rev, on the viewer's dark ground: one gold row per
 * person, with the emoji of their newest SuperLike, the QORT they sent in
 * all, and that SuperLike's message once it is read.
 */
export function RevSuperLikers({
  supporters,
  onOpenProfile,
}: {
  supporters: SuperLiker[];
  onOpenProfile: (name: string) => void;
}) {
  const newest = useMemo(
    () => supporters.flatMap((supporter) => supporter.superLikes.slice(0, 1)),
    [supporters]
  );
  const messageOf = useSuperLikeMessages(newest, supporters.length > 0);
  if (!supporters.length) return null;
  return (
    <div data-testid="rev-superlikers">
      {supporters.map((supporter) => {
        const message = supporter.superLikes[0]
          ? messageOf(supporter.superLikes[0])?.trim()
          : '';
        return (
          <Row
            key={supporter.name}
            data-pending={supporter.pending ? 'true' : undefined}
          >
            <QortalAvatar
              name={supporter.name}
              alt=""
              aria-hidden
              revRing={false}
              sx={{
                width: 32,
                height: 32,
                fontSize: 14,
                flexShrink: 0,
                boxShadow: `0 0 0 2px ${SUPER_GOLD}`,
              }}
            >
              {supporter.name[0]?.toUpperCase()}
            </QortalAvatar>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Name onClick={() => onOpenProfile(supporter.name)}>
                  {supporter.name}
                </Name>
                <span style={{ flex: 1 }} />
                <Sent
                  aria-label={`${supporter.emoji} ${formatSuperLikeQort(supporter.total)} QORT`}
                >
                  {supporter.emoji} {formatSuperLikeQort(supporter.total)} QORT
                </Sent>
              </div>
              {message ? <Message>{message}</Message> : null}
            </div>
          </Row>
        );
      })}
    </div>
  );
}
