import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ isHEVC: () => false }),
}));

vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));

vi.mock('../../utils/webBuilderFolders', async () => {
  const actual = await vi.importActual<
    typeof import('../../utils/webBuilderFolders')
  >('../../utils/webBuilderFolders');
  const folderFile = {
    id: 'xkupgimgamp61z8rx',
    title: 'Pyramids',
    filename: 'pyramids.pdf',
    mimeType: 'application/pdf',
    size: 1200,
    folderPath: ['Documents'],
    publisher: 'Simon James',
    service: 'FILE',
    identifier: 'qshare_file_aaa_bin',
    thumbnailHref: 'qortal://IMAGE/Simon%20James/cover',
    sitePublisher: 'Simon James',
  };
  return {
    ...actual,
    listWebBuilderFolderFiles: vi.fn(async () => [folderFile]),
    resolveWebBuilderFolderFiles: vi.fn(async () => [folderFile]),
  };
});

vi.mock('../../utils/qdnAttachments', async () => {
  const actual = await vi.importActual<
    typeof import('../../utils/qdnAttachments')
  >('../../utils/qdnAttachments');
  return {
    ...actual,
    resolveAttachmentInput: vi.fn(async () => [
      {
        name: 'PixelMage',
        service: 'FILE',
        identifier: 'qshare_file_book_7gJUg3',
        filename: 'book.pdf',
        mimeType: 'application/pdf',
        source: 'qshare',
        shareIdentifier: 'qshare_file_book_cvf4xO_metadata',
      },
    ]),
  };
});

import { NewPostInput } from '../../components/NewPostInput';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

function renderComposer(onPost: (content: unknown) => void = vi.fn()) {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="alice" onPost={onPost} />
      </ThemeProvider>
    </Wrapper>
  );
}

describe('NewPostInput attachments', () => {
  beforeEach(() => {
    vi.spyOn(window, 'alert').mockImplementation(() => undefined);
    vi.spyOn(window, 'fetch').mockRejectedValue(new Error('offline'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('puts the attachment control to the right of video', () => {
    renderComposer();
    const video = screen.getByTitle('Add video');
    const attach = screen.getByLabelText('Add attachment');
    expect(video.compareDocumentPosition(attach)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
  });

  it('turns a pasted Q-Tube album link into its files, with no link card', async () => {
    renderComposer();
    const editor = document.querySelector(
      '[contenteditable="true"]'
    ) as HTMLElement;
    editor.textContent =
      'qortal://APP/NewPipe/music/album/Simon%20James/qshare_file_set_CYaycl_metadata/qshare_file_set_d9ldEA';
    fireEvent.input(editor);

    expect(
      await screen.findByLabelText('Edit attachment book.pdf')
    ).toBeInTheDocument();
    await waitFor(() => expect(editor.textContent).toBe(''));
    expect(document.body.textContent).not.toContain('NewPipe');
  });

  it('attaches a zip from Publish Files', async () => {
    renderComposer();
    fireEvent.click(screen.getByLabelText('Add attachment'));
    fireEvent.click(screen.getByText('Publish Files'));
    expect(
      await screen.findByRole('dialog', { name: 'Publish files' })
    ).toBeInTheDocument();

    const input = document.querySelector(
      'input#torq-publish-files'
    ) as HTMLInputElement;
    const file = new File([new Uint8Array(64)], 'bundle.zip', {
      type: 'application/x-zip-compressed',
    });
    fireEvent.change(input, { target: { files: [file] } });

    expect(
      await screen.findByLabelText('Edit attachment bundle.zip')
    ).toBeInTheDocument();
    expect(await screen.findByText('Edit attachment')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByText('Edit attachment')).not.toBeInTheDocument();
    });
  });

  it('attaches an uploaded file after the details dialog', async () => {
    const onPost = vi.fn();
    renderComposer(onPost);
    fireEvent.click(screen.getByLabelText('Add attachment'));
    fireEvent.click(screen.getByText('Publish Files'));
    expect(
      await screen.findByRole('dialog', { name: 'Publish files' })
    ).toBeInTheDocument();

    const input = document.querySelector(
      'input#torq-publish-files'
    ) as HTMLInputElement;
    const file = new File(['%PDF'], 'notes.pdf', { type: 'application/pdf' });
    fireEvent.change(input, { target: { files: [file] } });

    expect(
      await screen.findByLabelText('Edit attachment notes.pdf')
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByText('Edit attachment')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(onPost).toHaveBeenCalledWith(
      expect.objectContaining({
        media: [
          expect.objectContaining({
            type: 'file',
            attachmentTitle: 'notes',
          }),
        ],
      })
    );
  });

  it('renames a file before publish', async () => {
    const onPost = vi.fn();
    renderComposer(onPost);
    fireEvent.click(screen.getByLabelText('Add attachment'));
    fireEvent.click(screen.getByText('Publish Files'));
    expect(
      await screen.findByRole('dialog', { name: 'Publish files' })
    ).toBeInTheDocument();

    const input = document.querySelector(
      'input#torq-publish-files'
    ) as HTMLInputElement;
    fireEvent.change(input, {
      target: {
        files: [new File(['%PDF'], 'notes.pdf', { type: 'application/pdf' })],
      },
    });

    expect(await screen.findByLabelText('File name')).toHaveValue('notes.pdf');
    fireEvent.change(screen.getByLabelText('File name'), {
      target: { value: 'meeting-notes' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Edit attachment' })
      ).not.toBeInTheDocument();
    });
    expect(
      screen.getByLabelText('Edit attachment meeting-notes.pdf')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(onPost).toHaveBeenCalledWith(
      expect.objectContaining({
        media: [
          expect.objectContaining({
            type: 'file',
            attachmentTitle: 'notes',
            attachmentFilename: 'meeting-notes.pdf',
          }),
        ],
      })
    );
    expect(onPost.mock.calls[0][0].media[0].file.name).toBe('meeting-notes.pdf');
  });

  it('attaches a markdown file from Publish Files', async () => {
    renderComposer();
    fireEvent.click(screen.getByLabelText('Add attachment'));
    fireEvent.click(screen.getByText('Publish Files'));
    expect(
      await screen.findByRole('dialog', { name: 'Publish files' })
    ).toBeInTheDocument();

    const input = document.querySelector(
      'input#torq-publish-files'
    ) as HTMLInputElement;
    const file = new File(['# Hello'], 'notes.md', { type: '' });
    fireEvent.change(input, { target: { files: [file] } });

    expect(
      await screen.findByLabelText('Edit attachment notes.md')
    ).toBeInTheDocument();
  });

  it('attaches many files at once and edits a shared thumbnail', async () => {
    renderComposer();
    fireEvent.click(screen.getByLabelText('Add attachment'));
    fireEvent.click(screen.getByText('Publish Files'));
    expect(
      await screen.findByRole('dialog', { name: 'Publish files' })
    ).toBeInTheDocument();

    const input = document.querySelector(
      'input#torq-publish-files'
    ) as HTMLInputElement;
    fireEvent.change(input, {
      target: {
        files: [
          new File(['a'], 'one.pdf', { type: 'application/pdf' }),
          new File(['b'], 'two.pdf', { type: 'application/pdf' }),
        ],
      },
    });

    expect(await screen.findByLabelText('Edit attachment one.pdf')).toBeInTheDocument();
    expect(screen.getByLabelText('Edit attachment two.pdf')).toBeInTheDocument();
    expect(screen.getByLabelText('Add attachment')).toBeEnabled();

    fireEvent.click(screen.getByLabelText('Edit attachment one.pdf'));
    expect(await screen.findByText('Edit attachment')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All attachments' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'This file' })).toBeInTheDocument();
  });

  it('attaches a pasted Q-Share identifier', async () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    editor.textContent =
      'qshare_file_brighteon-books-835-pyramids-o_cvf4xO_metadata';
    fireEvent.input(editor);

    await waitFor(() => {
      expect(screen.getByText(/book\.pdf|File attached/i)).toBeInTheDocument();
    });
  });

  it('says so when a pasted file link cannot be attached, and keeps the link', async () => {
    const { resolveAttachmentInput } = await import(
      '../../utils/qdnAttachments'
    );
    const { showError } = await import('qapp-core');
    vi.mocked(resolveAttachmentInput).mockRejectedValueOnce(
      new Error('offline')
    );
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    const link = 'qortal://FILE/PixelMage/qshare_file_book_7gJUg3';
    editor.textContent = `Read this ${link}`;
    fireEvent.input(editor);

    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        "Couldn't attach the file from that link. The link stays in your post."
      )
    );
    expect(editor.textContent).toContain(link);
  });

  it('attaches a Web Builder folder link from the QDN dialog', async () => {
    renderComposer();
    fireEvent.click(screen.getByLabelText('Add attachment'));
    fireEvent.click(screen.getByText('Add from QDN'));

    expect(
      await screen.findByRole('dialog', { name: 'Add from QDN' })
    ).toBeInTheDocument();
    expect(screen.queryByText('Web Builder Folders')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Link or identifier'), {
      target: {
        value:
          'qortal://WEBSITE/Simon%20James/files#folder-xkupgimgamp61z8rx',
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(
      await screen.findByLabelText('Edit attachment pyramids.pdf')
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText('Change thumbnail').querySelector('img')
    ).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Edit attachment pyramids.pdf'));
    expect(await screen.findByText('Edit attachment')).toBeInTheDocument();
    expect(
      screen.getByLabelText('Add attachment thumbnail')
    ).toBeInTheDocument();
  });

  it('shows an attached audio file as the post player before publishing', async () => {
    renderComposer();
    fireEvent.click(screen.getByLabelText('Add attachment'));
    fireEvent.click(screen.getByText('Publish Files'));
    const input = (await waitFor(() =>
      document.querySelector('input#torq-publish-files')
    )) as HTMLInputElement;
    fireEvent.change(input, {
      target: {
        files: [new File([new Uint8Array(32)], 'night-drive.m4a', { type: 'audio/mp4' })],
      },
    });
    expect(await screen.findByText('Edit attachment')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    const cards = await screen.findByTestId('composer-attachments');
    expect(cards.querySelector('[data-audio-player]')).toBeTruthy();
    expect(screen.getByTestId('audio-title')).toHaveTextContent('Night Drive');
    expect(screen.getByLabelText('Play')).toBeInTheDocument();
    expect(screen.getByLabelText('Add thumbnail')).toBeInTheDocument();
    expect(
      screen.getByLabelText(/^Edit attachment .*\.m4a$/)
    ).toBeInTheDocument();
    // A local file plays from the device, never from QDN.
    expect(cards.querySelector('audio')?.getAttribute('src')).toMatch(/^blob:/);
  });

  it('adds a thumbnail straight from the attachment cover', async () => {
    const onPost = vi.fn();
    renderComposer(onPost);
    fireEvent.click(screen.getByLabelText('Add attachment'));
    fireEvent.click(screen.getByText('Publish Files'));
    const input = (await waitFor(() =>
      document.querySelector('input#torq-publish-files')
    )) as HTMLInputElement;
    fireEvent.change(input, {
      target: {
        files: [new File(['%PDF'], 'notes.pdf', { type: 'application/pdf' })],
      },
    });
    expect(await screen.findByText('Edit attachment')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByText('Edit attachment')).not.toBeInTheDocument();
    });

    const thumbInput = screen.getByTestId(
      'composer-attachment-thumb-input'
    ) as HTMLInputElement;
    const click = vi.spyOn(thumbInput, 'click').mockImplementation(() => undefined);
    fireEvent.click(screen.getByLabelText('Add thumbnail'));
    expect(click).toHaveBeenCalled();
    fireEvent.change(thumbInput, {
      target: { files: [new File(['img'], 'cover.png', { type: 'image/png' })] },
    });

    const cover = await screen.findByLabelText('Change thumbnail');
    await waitFor(() => expect(cover.querySelector('img')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(onPost.mock.calls[0][0].media[0].thumbnailFile).toBeInstanceOf(File);
  });
});
