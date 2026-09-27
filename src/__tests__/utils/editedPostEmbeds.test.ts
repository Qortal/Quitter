import { describe, expect, it } from 'vitest';
import { stripRemovedPostEmbeds } from '../../utils/editedPostEmbeds';

const notes = {
  name: 'alice',
  service: 'FILE',
  identifier: 'file-1',
  filename: 'notes.pdf',
  mimeType: 'application/pdf',
};
const photo = {
  name: 'alice',
  service: 'FILE',
  identifier: 'file-2',
  filename: 'photo.pdf',
  mimeType: 'application/pdf',
};
const notesUrl =
  'qortal://use-embed/ATTACHMENT?name=alice&service=FILE&identifier=file-1&mimeType=application%2Fpdf&fileName=notes.pdf';

describe('stripRemovedPostEmbeds', () => {
  it('removes a file link the author dropped and keeps one that is still attached', () => {
    const photoUrl =
      'qortal://use-embed/ATTACHMENT?name=alice&service=FILE&identifier=file-2&mimeType=application%2Fpdf&fileName=photo.pdf';
    const text = stripRemovedPostEmbeds(`Hello\n\n${notesUrl}\n\n${photoUrl}`, {
      originalAttachments: [notes, photo],
      keptAttachments: [photo],
    });

    expect(text).not.toContain('file-1');
    expect(text).toContain('file-2');
    expect(text.startsWith('Hello')).toBe(true);
  });
});
