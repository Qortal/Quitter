import { Fragment, useMemo, type ReactNode } from 'react';
import { Box, Divider, IconButton, Tooltip, Typography } from '@mui/material';
import { alpha, styled, type Theme } from '@mui/material/styles';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import CheckBoxOutlineBlankRoundedIcon from '@mui/icons-material/CheckBoxOutlineBlankRounded';
import CheckBoxRoundedIcon from '@mui/icons-material/CheckBoxRounded';
import { showSuccess } from 'qapp-core';
import { copyToClipboard } from '../../utils/clipboard';
import { showFailure } from '../../utils/showFailure';
import {
  parseInline,
  parseMarkdown,
  type MdBlock,
  type MdInline,
} from '../../utils/miniMarkdown';

const MONO =
  'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';

const Page = styled('article')(({ theme }) => ({
  color: theme.palette.text.primary,
  fontSize: 15,
  lineHeight: 1.6,
  // Long code breaks only where it would overflow; in a table it keeps the
  // column wide, and the table scrolls sideways instead.
  overflowWrap: 'break-word',
  '& > :first-of-type': { marginTop: 0 },
}));

const InlineCode = styled('code')(({ theme }) => ({
  backgroundColor: alpha(
    theme.palette.text.primary,
    theme.palette.mode === 'dark' ? 0.1 : 0.06
  ),
  borderRadius: 5,
  fontFamily: MONO,
  fontSize: '0.86em',
  padding: '1px 5px',
}));

const CodeBox = styled('div')(({ theme }) => ({
  backgroundColor:
    theme.palette.mode === 'dark'
      ? alpha(theme.palette.common.black, 0.35)
      : alpha(theme.palette.common.black, 0.035),
  border: `1px solid ${theme.palette.divider}`,
  borderRadius: 10,
  margin: theme.spacing(1.5, 0),
  position: 'relative',
  '& pre': {
    fontFamily: MONO,
    fontSize: 12.5,
    lineHeight: 1.55,
    margin: 0,
    overflowX: 'auto',
    padding: theme.spacing(1.5, 6, 1.5, 1.75),
    // A sideways swipe scrolls the code, not the window.
    touchAction: 'pan-x pan-y',
    whiteSpace: 'pre',
  },
}));

const TableWrap = styled('div')(({ theme }) => ({
  border: `1px solid ${theme.palette.divider}`,
  borderRadius: 10,
  margin: theme.spacing(1.5, 0),
  overflowX: 'auto',
  '& table': {
    borderCollapse: 'collapse',
    fontSize: 14,
    lineHeight: 1.45,
    minWidth: '100%',
  },
  '& th, & td': {
    borderBottom: `1px solid ${theme.palette.divider}`,
    padding: theme.spacing(1, 1.25),
    textAlign: 'left',
    verticalAlign: 'top',
  },
  '& th': {
    backgroundColor: alpha(theme.palette.primary.main, 0.08),
    fontWeight: 700,
    whiteSpace: 'nowrap',
  },
  '& tr:last-of-type td': { borderBottom: 0 },
  '& td:first-of-type': { minWidth: 110 },
}));

const listStyles = ({ theme }: { theme: Theme }) => ({
  margin: theme.spacing(1, 0),
  paddingLeft: theme.spacing(3),
  '& > li + li': { marginTop: theme.spacing(0.75) },
  '& li > p:first-of-type': { marginTop: 0 },
  '& li > p:last-of-type': { marginBottom: 0 },
});
const BulletList = styled('ul')(listStyles);
const NumberList = styled('ol')(listStyles);

const Quote = styled('blockquote')(({ theme }) => ({
  borderLeft: `3px solid ${theme.palette.primary.main}`,
  color: theme.palette.text.secondary,
  margin: theme.spacing(1.5, 0),
  paddingLeft: theme.spacing(1.5),
}));

const FileLink = styled('button')(({ theme }) => ({
  background: 'none',
  border: 0,
  color:
    theme.palette.mode === 'dark'
      ? theme.palette.primary.main
      : theme.palette.primary.dark,
  cursor: 'pointer',
  font: 'inherit',
  fontWeight: 600,
  padding: 0,
  '&:hover': { textDecoration: 'underline' },
  '&:focus-visible': {
    borderRadius: 4,
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 2,
  },
}));

export interface MarkdownDocProps {
  source: string;
  /** Opens another Torq Standard file a link names; other links stay text. */
  onOpenFile?: (file: string) => void;
  /** File names the links may open. */
  files?: string[];
}

interface Ctx {
  onOpenFile?: (file: string) => void;
  files: Set<string>;
}

export function CodeBlock({
  code,
  label = 'Copy code',
}: {
  code: string;
  label?: string;
}) {
  const copy = async () => {
    try {
      await copyToClipboard(code);
      showSuccess('Copied');
    } catch (error) {
      showFailure(error, "Couldn't copy it. Try again.", 'Copy');
    }
  };
  return (
    <CodeBox>
      <pre>
        <code>{code}</code>
      </pre>
      <Tooltip title={label}>
        <IconButton
          aria-label={label}
          size="small"
          onClick={() => void copy()}
          sx={{ position: 'absolute', right: 6, top: 6 }}
        >
          <ContentCopyRoundedIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    </CodeBox>
  );
}

function renderInline(nodes: MdInline[], ctx: Ctx): ReactNode {
  return nodes.map((node, index) => {
    switch (node.type) {
      case 'text':
        return <Fragment key={index}>{node.text}</Fragment>;
      case 'code':
        return <InlineCode key={index}>{node.text}</InlineCode>;
      case 'strong':
        return <strong key={index}>{renderInline(node.children, ctx)}</strong>;
      case 'link': {
        const file = node.href.split('#')[0];
        if (ctx.onOpenFile && ctx.files.has(file)) {
          const open = ctx.onOpenFile;
          return (
            <FileLink key={index} type="button" onClick={() => open(file)}>
              {renderInline(node.children, ctx)}
            </FileLink>
          );
        }
        return (
          <Fragment key={index}>{renderInline(node.children, ctx)}</Fragment>
        );
      }
      default:
        return null;
    }
  });
}

const HEADING_SX = {
  1: { fontSize: 24, fontWeight: 800, lineHeight: 1.25, mt: 0, mb: 1.5 },
  2: { fontSize: 19, fontWeight: 800, lineHeight: 1.3, mt: 3.5, mb: 1 },
  3: { fontSize: 16, fontWeight: 700, lineHeight: 1.35, mt: 2.5, mb: 0.75 },
} as const;

function renderBlocks(blocks: MdBlock[], ctx: Ctx): ReactNode {
  return blocks.map((block, index) => {
    switch (block.type) {
      case 'heading': {
        const level = Math.min(block.level, 3) as 1 | 2 | 3;
        return (
          <Typography
            key={index}
            component={`h${Math.min(block.level + 1, 6)}` as 'h2'}
            sx={HEADING_SX[level]}
          >
            {renderInline(parseInline(block.text), ctx)}
          </Typography>
        );
      }
      case 'paragraph':
        return (
          <Box component="p" key={index} sx={{ my: 1.25 }}>
            {renderInline(parseInline(block.text), ctx)}
          </Box>
        );
      case 'code':
        return <CodeBlock key={index} code={block.text} />;
      case 'list': {
        const boxes = block.items.some((item) => item.checked !== null);
        const items = block.items.map((item, itemIndex) => (
          <li key={itemIndex}>
            {item.checked === null ? (
              renderBlocks(item.blocks, ctx)
            ) : (
              <Box sx={{ display: 'flex', gap: 1 }}>
                {item.checked ? (
                  <CheckBoxRoundedIcon
                    aria-label="Done"
                    fontSize="small"
                    sx={{ color: 'primary.main', mt: '3px' }}
                  />
                ) : (
                  <CheckBoxOutlineBlankRoundedIcon
                    aria-hidden
                    fontSize="small"
                    sx={{ color: 'text.secondary', mt: '3px' }}
                  />
                )}
                <Box sx={{ minWidth: 0 }}>{renderBlocks(item.blocks, ctx)}</Box>
              </Box>
            )}
          </li>
        ));
        return block.ordered ? (
          <NumberList
            key={index}
            start={block.start !== 1 ? block.start : undefined}
          >
            {items}
          </NumberList>
        ) : (
          <BulletList
            key={index}
            sx={boxes ? { listStyle: 'none', pl: 0.5 } : undefined}
          >
            {items}
          </BulletList>
        );
      }
      case 'table':
        return (
          <TableWrap key={index}>
            <table>
              <thead>
                <tr>
                  {block.header.map((cell, cellIndex) => (
                    <th key={cellIndex}>
                      {renderInline(parseInline(cell), ctx)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {row.map((cell, cellIndex) => (
                      <td key={cellIndex}>
                        {renderInline(parseInline(cell), ctx)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        );
      case 'quote':
        return <Quote key={index}>{renderBlocks(block.blocks, ctx)}</Quote>;
      case 'rule':
        return <Divider key={index} sx={{ my: 2.5 }} />;
      default:
        return null;
    }
  });
}

/** One Torq Standard page, drawn from its Markdown. */
export function MarkdownDoc({
  source,
  onOpenFile,
  files = [],
}: MarkdownDocProps) {
  const blocks = useMemo(() => parseMarkdown(source), [source]);
  const fileKey = files.join('\n');
  const ctx = useMemo(
    () => ({ onOpenFile, files: new Set(fileKey.split('\n')) }),
    [fileKey, onOpenFile]
  );
  return <Page>{renderBlocks(blocks, ctx)}</Page>;
}
