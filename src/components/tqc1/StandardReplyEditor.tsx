import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  CircularProgress,
  TextField,
  Typography,
} from '@mui/material';
import {
  loadStandardReplyText,
  saveStandardReplyText,
  standardReplyKind,
  standardReplyMaxLength,
} from '../../utils/editStandardReply';
import { hubErrorText, isHubDecline } from '../../utils/hubDecline';

/**
 * Edits the words of your own comment or SuperLike message in place, under
 * a post that lists it as a reply. Pictures, where it goes and a SuperLike's
 * payment stay as they are.
 */
export function StandardReplyEditor({
  name,
  identifier,
  superLike = false,
  onDone,
}: {
  name: string;
  identifier: string;
  superLike?: boolean;
  /** The words saved and the words it had, or null when cancelled. */
  onDone: (saved: { text: string; before: string } | null) => void;
}) {
  const [before, setBefore] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    loadStandardReplyText({ name, identifier })
      .then((text) => {
        if (!live) return;
        setBefore(text);
        setDraft(text);
      })
      .catch((reason) => {
        if (live)
          setError(hubErrorText(reason) || 'That reply could not be read.');
      });
    return () => {
      live = false;
    };
  }, [name, identifier]);

  const save = async () => {
    if (before === null) return;
    setSaving(true);
    setError('');
    try {
      const text = await saveStandardReplyText({
        myName: name,
        identifier,
        text: draft,
      });
      onDone({ text, before });
    } catch (reason) {
      if (!isHubDecline(reason)) {
        setError(hubErrorText(reason) || 'The edit was not saved. Try again.');
      }
    } finally {
      setSaving(false);
    }
  };

  const unchanged = before !== null && draft.trim() === before.trim();
  const maxLength = standardReplyMaxLength(standardReplyKind(identifier));
  return (
    <Box
      data-post-control=""
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      sx={{ display: 'grid', gap: 1, mb: 1 }}
    >
      {before === null && !error ? (
        <CircularProgress size={20} sx={{ justifySelf: 'center' }} />
      ) : (
        <TextField
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          multiline
          minRows={2}
          maxRows={10}
          autoFocus
          size="small"
          disabled={before === null || saving}
          placeholder={superLike ? 'Say something with your SuperLike' : ''}
          inputProps={{
            'aria-label': superLike ? 'Edit SuperLike message' : 'Edit reply',
            maxLength,
          }}
        />
      )}
      {error ? (
        <Typography variant="body2" color="error">
          {error}
        </Typography>
      ) : null}
      <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end' }}>
        <Button size="small" onClick={() => onDone(null)} disabled={saving}>
          Cancel
        </Button>
        <Button
          size="small"
          variant="contained"
          onClick={save}
          disabled={
            before === null ||
            saving ||
            unchanged ||
            (!superLike && !draft.trim())
          }
        >
          {saving ? 'Saving…' : 'Save'}
        </Button>
      </Box>
    </Box>
  );
}
