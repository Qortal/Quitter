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
