import { Typography, useTheme } from '@mui/material';
import { InviteCard } from '../GroupInviteEmbed';
import type { ChainEmbed, ChainTx, GroupAction } from '../../utils/chainTx';
import {
  CardBody,
  CardFooter,
  CardHeader,
  CardShell,
  NestedCard,
  Person,
  Row,
} from './cardParts';
import type { CardActions } from './cardHelpers';

const LABELS: Record<GroupAction, string> = {
  create: 'Group created',
  update: 'Group updated',
  join: 'Joined a group',
  leave: 'Left a group',
  invite: 'Invited to a group',
  'admin-add': 'Group admin added',
  'admin-remove': 'Group admin removed',
};

/** Who did it, as the row names them. */
const ACTOR_ROWS: Record<GroupAction, string> = {
  create: 'Creator',
  update: 'Owner',
  join: 'Member',
  leave: 'Member',
  invite: 'From',
  'admin-add': 'By',
  'admin-remove': 'By',
};

/** Who it was done to. */
const SUBJECT_ROWS: Partial<Record<GroupAction, string>> = {
  invite: 'Invited',
  'admin-add': 'Admin',
  'admin-remove': 'Admin',
};

/** A group's transaction, with the group's own card and its Join button. */
export function GroupChainCard({
  embed,
  tx,
  actions,
}: {
  embed: Extract<ChainEmbed, { kind: 'group' }>;
  tx: ChainTx;
  actions: CardActions;
}) {
  const theme = useTheme();
  const subjectRow = SUBJECT_ROWS[embed.action];
  return (
    <CardShell
      kind="group"
      accent={theme.palette.primary.main}
      onOpen={actions.onOpen}
      onDismiss={actions.onDismiss}
    >
      <CardHeader
        label={LABELS[embed.action]}
        dismissible={Boolean(actions.onDismiss)}
      />
      <CardBody>
        <Row label={ACTOR_ROWS[embed.action]}>
          <Person address={embed.actor} actions={actions} />
        </Row>
        {subjectRow && embed.subject ? (
          <Row label={subjectRow}>
            <Person address={embed.subject} actions={actions} />
          </Row>
        ) : null}
        {embed.groupId ? (
          <NestedCard>
            <InviteCard groupId={embed.groupId} label="GROUP" />
          </NestedCard>
        ) : (
          <Typography sx={{ fontSize: 17, fontWeight: 700 }}>
            {embed.groupName}
          </Typography>
        )}
      </CardBody>
      <CardFooter tx={tx} copy={{ value: tx.signature, label: 'Signature' }} />
    </CardShell>
  );
}
