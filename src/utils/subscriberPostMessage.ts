function nameAlreadySaysPrivate(name: string): boolean {
  const plain = name.normalize('NFD').replace(/\p{M}/gu, '');
  return /priv/i.test(plain) || /\b(?:prv\w*|prvt\w*|pvt|pvte)\b/i.test(plain);
}

function nameAlreadyEndsWithGroup(name: string): boolean {
  return /\bgroups?$/i.test(name.trim());
}

export function privateGroupLabel(
  groupName: string | null | undefined
): string {
  const name = (groupName || '').trim();
  if (!name) return 'the Private Group';
  if (!nameAlreadySaysPrivate(name)) return `${name} Private Group`;
  if (nameAlreadyEndsWithGroup(name)) return name;
  return `${name} Group`;
}

export function subscriberOnlyMessage(
  accountName: string,
  groupName: string | null | undefined
): string {
  const account = accountName.trim() || 'this account';
  return `This post is for subscribers only. Subscribe to ${account} to be able to read this post and have access to ${privateGroupLabel(groupName)}.`;
}

/** A post to a private group, read by someone outside it. */
export function groupMembersOnlyMessage(
  groupName: string | null | undefined
): string {
  const name = (groupName || '').trim();
  return name
    ? `Only members of ${name} can read this post, its replies and its poll.`
    : 'Only members of its private group can read this post, its replies and its poll.';
}

/**
 * A member who can't open a group's post. Most often the group's key was
 * made before they joined, so an admin has to renew it.
 */
export function groupKeyPendingMessage(
  groupName: string | null | undefined
): string {
  const name = (groupName || '').trim() || 'this group';
  return `You're in ${name}. If you joined after its encryption key was made, a group admin needs to renew the key in Qortal Hub's group chat before you can read it.`;
}
