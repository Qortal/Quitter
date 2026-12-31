/**
 * The Rev viewer and editor are large, so they load on their own, the first
 * time they're needed. Torq starts loading them earlier, once idle and when
 * a finger lands on a Rev, so the first tap opens one at once.
 */

type RevViewerModule = typeof import('./RevViewer');
type RevEditorModule = typeof import('./RevEditor');

// Kept once loaded, however the load started, so opening needn't wait.
let viewerModule: RevViewerModule | undefined;
let editorModule: RevEditorModule | undefined;

export const loadRevViewer = () =>
  import('./RevViewer').then((module) => (viewerModule = module));
export const loadRevEditor = () =>
  import('./RevEditor').then((module) => (editorModule = module));

/** The viewer's file, if it has loaded already. */
export const loadedRevViewer = () => viewerModule;
/** The editor's file, if it has loaded already. */
export const loadedRevEditor = () => editorModule;

// A failed early load is not an error yet: opening the part tries again,
// and its boundary says what went wrong.
export function preloadRevViewer(): void {
  loadRevViewer().catch(() => {});
}

export function preloadRevEditor(): void {
  loadRevEditor().catch(() => {});
}
