import {
  ActionEvidence,
  ActionPlacement,
  ActionRule,
  CoveragePreviewRequest,
  DraftActionPreview,
  DraftPreviewedAction,
  MetadataField,
} from '@asobeast/shared';
import { ListingDraftTexts } from '../metadata/draft-coverage';
import { ExistingAction, nextLifecycle } from './action-lifecycle';
import { ActionPreview, PreviewedAction } from './action-preview';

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
      return outcome.status === 'OPEN';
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
  });
  return {
    resolves: preview.resolves.map(named),
    opens: preview.opens
      .filter((action) => opensWhenFired(actions.get(action.fingerprint), now))
      .map(named),
    held: preview.held.map(named),
  };
}
