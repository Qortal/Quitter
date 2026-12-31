/**
 * PDF.js with its worker code (see pdfJsHub.ts). About 1.6 MB, so it is
 * loaded when a post first shows a PDF instead of with the app.
 */
import * as pdfjsLib from 'pdfjs-dist';

export { WorkerMessageHandler } from 'pdfjs-dist/build/pdf.worker.mjs';
export { pdfjsLib };
