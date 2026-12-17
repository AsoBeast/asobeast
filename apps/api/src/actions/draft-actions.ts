import {
  ActionEvidence,
  ActionPlacement,
  ActionRule,
  asksPossibleBrand,
  CoveragePreviewRequest,
  CoveragePreviewResult,
  DraftActionPreview,
  DraftPreviewedAction,
  MetadataField,
} from '@asobeast/shared';
import { ListingDraftTexts } from '../metadata/draft-coverage';
import { ExistingAction, nextLifecycle } from './action-lifecycle';
import { ActionPreview, PreviewedAction } from './action-preview';
import type { ListingDraftRequest } from './action-preview.service';
import { WAITING_STATUSES } from './action-writes';

export const DRAFT_PREVIEW_RULES: readonly ActionRule[] = [
  'keyword.add_uncovered',
  'keyword.push_to_top10',
  'metadata.fix_lint',
];

export interface StoredDraftAction extends ExistingAction {
  id: string;
}

export interface DraftActionNames {
  actions: ReadonlyMap<string, StoredDraftAction>;
  keywords: ReadonlyMap<string, string>;
}

function opensWhenFired(
  stored: ExistingAction | undefined,
  now: Date,
): boolean {
  const outcome = nextLifecycle(stored ?? null, true, now);
  switch (outcome.kind) {
    case 'create':
    case 'reopen':
      return true;
    case 'refresh':
      return stored?.status !== 'OPEN' && outcome.status === 'OPEN';
    default:
      return false;
  }
}

export const draftTexts = ({
  title,
  subtitle,
  shortDescription,
  keywordField,
  description,
}: CoveragePreviewRequest): ListingDraftTexts => ({
  title,
  subtitle,
  shortDescription,
  keywordField,
  description,
});

export const draftPreviewRequest = (
  request: CoveragePreviewRequest,
  coverage: CoveragePreviewResult,
): ListingDraftRequest => ({
  appId: coverage.appId,
  countries: coverage.markets,
  draft: {
    texts: draftTexts(request),
    localization: coverage.localization ?? null,
  },
});

const advisedPlacement = (
  placements: readonly ActionPlacement[] | undefined,
): ActionPlacement | undefined =>
  placements?.find((placement) => placement.room) ?? placements?.[0];

function fieldOf(evidence: ActionEvidence): MetadataField | null {
  switch (evidence.rule) {
    case 'metadata.fix_lint':
      return evidence.field;
    case 'keyword.add_uncovered':
    case 'keyword.push_to_top10':
      return advisedPlacement(evidence.placements)?.field ?? null;
    default:
      return null;
  }
}

export const listingActions = (preview: ActionPreview): ActionPreview => {
  const listed = (actions: PreviewedAction[]) =>
    actions.filter((action) => DRAFT_PREVIEW_RULES.includes(action.rule));
  return {
    resolves: listed(preview.resolves),
    opens: listed(preview.opens),
    held: listed(preview.held),
  };
};

const everyAction = (preview: ActionPreview): PreviewedAction[] => [
  ...preview.resolves,
  ...preview.opens,
  ...preview.held,
];

export const previewedFingerprints = (preview: ActionPreview): string[] => [
  ...new Set(everyAction(preview).map((action) => action.fingerprint)),
];

export const previewedKeywordIds = (preview: ActionPreview): string[] => [
  ...new Set(
    everyAction(preview).flatMap((action) =>
      action.keywordId ? [action.keywordId] : [],
    ),
  ),
];

const resolvesWhenMissed = (
  stored: ExistingAction | undefined,
  withheld: boolean,
  now: Date,
): boolean =>
  stored === undefined
    ? !withheld
    : nextLifecycle(stored, false, now).kind !== 'noop';

const waits = (stored: ExistingAction | undefined): boolean =>
  stored === undefined || WAITING_STATUSES.has(stored.status);

export function draftActionPreview(
  preview: ActionPreview,
  { actions, keywords }: DraftActionNames,
  now: Date,
): DraftActionPreview {
  const named = (action: PreviewedAction): DraftPreviewedAction => ({
    rule: action.rule,
    country: action.country,
    actionId: actions.get(action.fingerprint)?.id ?? null,
    keyword: action.keywordId ? (keywords.get(action.keywordId) ?? null) : null,
    field: fieldOf(action.evidence),
    ...(asksPossibleBrand(action.evidence) ? { possibleBrand: true } : {}),
  });
  const stored = (action: PreviewedAction) => actions.get(action.fingerprint);
  return {
    resolves: preview.resolves
      .filter((action) =>
        resolvesWhenMissed(stored(action), action.withheld, now),
      )
      .map(named),
    opens: preview.opens
      .filter((action) => opensWhenFired(stored(action), now))
      .map(named),
    held: preview.held.filter((action) => waits(stored(action))).map(named),
  };
}
