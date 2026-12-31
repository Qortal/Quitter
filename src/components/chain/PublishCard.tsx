import { useEffect, useState } from 'react';
import { Box, Typography, useTheme } from '@mui/material';
import { useGlobal } from 'qapp-core';
import { QortalAppEmbeds } from '../QortalAppEmbed';
import { QuotedPostEmbeds } from '../QuotedPostEmbed';
import { RichQAppCard } from '../QAppRichCards';
import { useChainLookup } from '../../hooks/useChainLookup';
import { ENTITY_POST, ENTITY_REPLY, ENTITY_ROOT } from '../../constants/qdn';
import { loadQdnMetadata } from '../../utils/chainLookups';
import {
  formatBytes,
  publishedThing,
  readableDescription,
} from '../../utils/chainPublish';
import type { ChainEmbed, ChainTx } from '../../utils/chainTx';
import { qdnServiceLabel } from '../../utils/qdnServices';
import { cachedSearchPrefix } from '../../utils/qdnResourceSearch';
import { buildTorqPostLink } from '../../utils/quitterCompat';
import {
  CardBody,
  CardFooter,
  CardHeader,
  CardShell,
  NamedPerson,
  NestedCard,
  Row,
} from './cardParts';
import { useNavigateIfRouted, type CardActions } from './cardHelpers';

type PublishEmbed = Extract<ChainEmbed, { kind: 'publish' }>;

function headerLabel(embed: PublishEmbed): string {
  const updated = embed.method === 'PATCH';
  if (embed.service === 'APP') return updated ? 'App updated' : 'App published';
  if (embed.service === 'WEBSITE') {
    return updated ? 'Website updated' : 'Website published';
  }
  return updated ? 'Updated on QDN' : 'Published on QDN';
}

type IdentifierOperations = Parameters<typeof cachedSearchPrefix>[0];

/** Whether the publish is one of Torq's own posts or replies. */
function useIsTorqPost(embed: PublishEmbed): boolean {
  const { identifierOperations } = useGlobal() as {
    identifierOperations?: IdentifierOperations;
  };
  const [isPost, setIsPost] = useState(false);
  useEffect(() => {
    if (embed.service !== 'DOCUMENT' || !identifierOperations) return;
    let cancelled = false;
    void Promise.all([
      cachedSearchPrefix(identifierOperations, ENTITY_POST, ENTITY_ROOT),
      cachedSearchPrefix(identifierOperations, ENTITY_REPLY, ''),
    ])
      .then((prefixes) => {
        if (cancelled) return;
        setIsPost(
          prefixes.some(
            (prefix) => Boolean(prefix) && embed.identifier.startsWith(prefix!)
          )
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [embed.identifier, embed.service, identifierOperations]);
  return isPost;
}

/** The title and words the publisher gave it, when there are any. */
function PublishMetadata({ embed }: { embed: PublishEmbed }) {
  const lookup = useChainLookup(
    [embed.service, embed.name, embed.identifier].join('\n'),
    () => loadQdnMetadata(embed.service, embed.name, embed.identifier)
  );
  if (lookup.status !== 'ready' || !lookup.value) return null;
  const description = readableDescription(lookup.value.description);
  return (
    <Box sx={{ minWidth: 0 }}>
      {lookup.value.title ? (
        <Typography
          sx={{ fontSize: 15, fontWeight: 700, overflowWrap: 'anywhere' }}
        >
          {lookup.value.title}
        </Typography>
      ) : null}
      {description ? (
        <Typography
          sx={{
            WebkitBoxOrient: 'vertical',
            WebkitLineClamp: 3,
            color: 'text.secondary',
            display: '-webkit-box',
            fontSize: 13,
            overflow: 'hidden',
            overflowWrap: 'anywhere',
          }}
        >
          {description}
        </Typography>
      ) : null}
    </Box>
  );
}

/** Torq's own card for what was published, or its title and words. */
function PublishedContent({ embed }: { embed: PublishEmbed }) {
  const navigate = useNavigateIfRouted();
  const isPost = useIsTorqPost(embed);
  const thing = publishedThing(embed.service, embed.name, embed.identifier);
  if (isPost) {
    return (
      <NestedCard>
        <QuotedPostEmbeds
          source={buildTorqPostLink(embed.name, embed.identifier)}
          onOpen={(identifier, name) =>
            navigate?.(
              `/post/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`
            )
          }
        />
      </NestedCard>
    );
  }
  if (thing.kind === 'app') {
    return (
      <NestedCard>
        <QortalAppEmbeds source={thing.url} />
      </NestedCard>
    );
  }
  if (thing.kind === 'rich') {
    return (
      <NestedCard>
        <RichQAppCard link={thing.link} />
      </NestedCard>
    );
  }
  return <PublishMetadata embed={embed} />;
}

/** Something published on QDN: an app, a post, a video, a file. */
export function PublishCard({
  embed,
  tx,
  actions,
}: {
  embed: PublishEmbed;
  tx: ChainTx;
  actions: CardActions;
}) {
  const theme = useTheme();
  const kind = publishedThing(embed.service, embed.name, embed.identifier);
  const size = formatBytes(embed.size);
  return (
    <CardShell
      kind="publish"
      accent={theme.palette.primary.main}
      onOpen={actions.onOpen}
      onDismiss={actions.onDismiss}
    >
      <CardHeader
        label={headerLabel(embed)}
        dismissible={Boolean(actions.onDismiss)}
      />
      <CardBody>
        <Row label="By">
          <NamedPerson name={embed.name} actions={actions} />
        </Row>
        <Row label="Type">
          <Typography sx={{ fontSize: 13.5 }}>
            {kind.kind === 'qtube'
              ? 'Q-Tube video'
              : qdnServiceLabel(embed.service)}
            {size ? ` · ${size}` : ''}
          </Typography>
        </Row>
        <PublishedContent embed={embed} />
      </CardBody>
      <CardFooter tx={tx} copy={{ value: tx.signature, label: 'Signature' }} />
    </CardShell>
  );
}
