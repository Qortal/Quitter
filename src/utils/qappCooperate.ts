import { cached, rawJson, searchCore, textField } from './qappData';

/**
 * Cooperate (Mugician's community-projects Q-App, checked against the build
 * published 2026-12-08). It routes in the hash, so Hub links to a project
 * read `qortal://APP/Cooperate/#/project/<author>/<id>`. A project is
 * DOCUMENT `coop_project_<id>` under its author, with an optional cover,
 * IMAGE `coop_cover_<id>`.
 */

export type CooperateLink = {
  kind: 'cooperate-project';
  url: string;
  author: string;
  projectId: string;
};

function decoded(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** `rest` is the link after `qortal://APP/Cooperate`. */
export function parseCooperateLink(
  url: string,
  rest: string
): CooperateLink | null {
  // Hub adds its `?theme=…` inside the hash, so a project id stops at `?`.
  const match = /#\/project\/([^/?#&\s]+)\/([^/?#&\s]+)/.exec(rest);
  if (!match) return null;
  const author = decoded(match[1]).trim();
  const projectId = decoded(match[2]).trim();
  if (!author || !/^[A-Za-z0-9_-]{1,64}$/.test(projectId)) return null;
  return { kind: 'cooperate-project', url, author, projectId };
}

export const COOPERATE_CATEGORIES: Record<
  string,
  { label: string; color: string }
> = {
  construction: { label: 'Construction', color: '#f59e0b' },
  garden: { label: 'Garden', color: '#22c55e' },
  it: { label: 'IT', color: '#38bdf8' },
  event: { label: 'Event', color: '#a855f7' },
  moving: { label: 'Moving', color: '#f97316' },
  community: { label: 'Community', color: '#14b8a6' },
  education: { label: 'Education', color: '#6366f1' },
  design: { label: 'Design', color: '#ec4899' },
  other: { label: 'Other', color: '#64748b' },
};

const STATUSES: Record<string, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

export interface CooperateProject {
  title: string;
  description: string;
  category: { label: string; color: string };
  /** Open, In progress, Completed or Cancelled. */
  status: string;
  /** "2 QORT", or what a non-coin reward is. */
  reward: string;
  /** "Remote", or the place it names. */
  location: string;
  helpers: number;
  maxHelpers: number | null;
  milestonesDone: number;
  milestones: number;
  /** YYYY-MM-DD, or empty. */
  deadline: string;
  cover?: string;
}

function rewardText(raw: unknown): string {
  const reward = (raw && typeof raw === 'object' ? raw : {}) as Record<
    string,
    unknown
  >;
  const type = textField(reward.type, 20).toUpperCase();
  const amount = Number(reward.amount);
  if (/^[A-Z]{2,6}$/.test(type) && type !== 'NON_COIN' && amount > 0) {
    return `${amount.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${type}`;
  }
  return textField(reward.description, 80);
}

function locationText(raw: unknown): string {
  const location = (raw && typeof raw === 'object' ? raw : {}) as Record<
    string,
    unknown
  >;
  if (location.type === 'remote') return 'Remote';
  return textField(location.label, 60);
}

/**
 * A public project as the app shows it to anyone: not a private one, not a
 * draft, and one whose JSON is the project the link names.
 */
export function parseCooperateProject(
  data: unknown,
  projectId: string,
  cover?: string
): CooperateProject | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const project = data as Record<string, unknown>;
  const status = textField(project.status, 20).toUpperCase();
  if (
    project.id !== projectId ||
    project.visibility === 'private' ||
    !STATUSES[status]
  ) {
    return null;
  }
  const milestones = Array.isArray(project.milestones)
    ? project.milestones.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === 'object'
      )
    : [];
  const maxHelpers = Number(project.maxHelpers);
  const deadline = textField(project.deadline, 10);
  return {
    title: textField(project.title, 120) || 'Project',
    description: textField(project.description, 600),
    category:
      COOPERATE_CATEGORIES[textField(project.category, 20)] ||
      COOPERATE_CATEGORIES.other,
    status: STATUSES[status],
    reward: rewardText(project.reward),
    location: locationText(project.location),
    helpers: Array.isArray(project.acceptedHelpers)
      ? project.acceptedHelpers.length
      : 0,
    maxHelpers: maxHelpers > 0 ? maxHelpers : null,
    milestonesDone: milestones.filter((item) =>
      ['CONFIRMED', 'PAID', 'DONE'].includes(String(item.status))
    ).length,
    milestones: milestones.length,
    deadline: /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : '',
    ...(cover ? { cover } : {}),
  };
}

export function loadCooperateProject(
  author: string,
  projectId: string
): Promise<CooperateProject | null> {
  return cached(`cooperate:${author.toLowerCase()}:${projectId}`, async () => {
    const coverId = `coop_cover_${projectId}`;
    const [data, covers] = await Promise.all([
      rawJson('DOCUMENT', author, `coop_project_${projectId}`),
      // Only a cover that exists is fetched: most projects have none.
      searchCore({
        service: 'IMAGE',
        identifier: coverId,
        name: author,
        exactmatchnames: 'true',
        limit: '1',
      }).catch(() => []),
    ]);
    const cover = covers.some((row) => row.identifier === coverId)
      ? `/arbitrary/IMAGE/${encodeURIComponent(author)}/${encodeURIComponent(coverId)}`
      : undefined;
    return parseCooperateProject(data, projectId, cover);
  });
}
