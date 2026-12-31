import { isAnonymousPoll, type PostPoll } from './polls';

export function pollChoiceMap(
  poll: PostPoll | null | undefined,
  votes: Array<{ userName?: string; optionId?: string }>
): Record<string, string> {
  if (!poll || isAnonymousPoll(poll)) return {};
  const labels = new Map(
    poll.options.map((option) => [option.id, option.text.trim()])
  );
  const choices: Record<string, string> = {};
  for (const vote of votes) {
    const name = String(vote.userName || '').trim().toLowerCase();
    const text = labels.get(String(vote.optionId || ''));
    if (!name || !text) continue;
    choices[name] = text;
  }
  return choices;
}

export function pollChoiceFor(
  choices: Record<string, string> | null | undefined,
  userName?: string | null
): string | null {
  if (!choices || !userName) return null;
  return choices[userName.trim().toLowerCase()] || null;
}

export function samePollChoices(
  left?: Record<string, string>,
  right?: Record<string, string>
): boolean {
  if (left === right) return true;
  if (!left || !right) return false;
  const leftKeys = Object.keys(left);
  if (leftKeys.length !== Object.keys(right).length) return false;
  return leftKeys.every((key) => left[key] === right[key]);
}
