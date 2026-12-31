import { appLinksAsNames } from './appMentions';

/**
 * Text as it reads in a post, for places that show it plain: a Q-App,
 * website or widget link reads as its name, and `@{Simon James}` as
 * `@Simon James`.
 */
export function plainMentionText(text: string): string {
  return appLinksAsNames(text).replace(/@\{([^}]+)\}/g, '@$1');
}
