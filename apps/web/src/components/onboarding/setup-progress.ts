import {
  SETUP_KEYWORD_TARGET,
  SETUP_STEPS,
  type AppSetupSummary,
  type PortfolioApp,
  type SetupStep,
  type SetupStepProgress,
  type SetupStepState,
  type Store,
} from "@asobeast/shared";
import { formatCountry, formatList, pluralize } from "@/lib/format";
import { momentPart, type Phrase } from "@/lib/moment-phrase";

export const STEP_TITLES: Record<SetupStep, string> = {
  competitors: "Pick competitors",
  keywords: "Track keywords",
  countries: "Add countries",
};

const INDEXED_SURFACES: Record<Store, string> = {
  APP_STORE: "title and subtitle",
  GOOGLE_PLAY: "title and short description",
};

export const keywordsStepDescription = (store: Store): string =>
  `Track at least ${SETUP_KEYWORD_TARGET} keywords in your home storefront. The import already tracked the phrases of your ${INDEXED_SURFACES[store]}.`;

export const nextLabel = (step: SetupStep): string =>
  STEP_TITLES[step].toLowerCase();

export function progressSentence(
  name: string | null,
  progress: SetupStepProgress,
): string {
  const next =
    progress.next === null
      ? "ready to complete"
      : `next: ${nextLabel(progress.next)}`;
  return `Set up ${name ?? "this app"} · ${progress.done} of ${progress.total} · ${next}`;
}

export const progressPercent = ({ done, total }: SetupStepProgress): number =>
  total === 0 ? 0 : (done / total) * 100;

export const progressValueLabel = ({ done, total }: SetupStepProgress) =>
  `${done} of ${total} steps`;

const isUnsettled = (state: SetupStepState): boolean =>
  state === "open" || state === "loading";

export function completionHint(
  states: Record<SetupStep, SetupStepState>,
): string | null {
  const left = SETUP_STEPS.filter((step) => isUnsettled(states[step]));
  return left.length === 0
    ? null
    : `Finish or skip ${formatList(left.map(nextLabel))} first.`;
}

export function completedFacts({
  competitors,
  keywords,
  home,
  markets,
  completedAt,
}: {
  competitors: number | null;
  keywords: number | null;
  home: string;
  markets: number;
  completedAt: string | null;
}): Phrase[] {
  const facts: (Phrase | null)[] = [
    competitors === null ? null : [pluralize(competitors, "competitor")],
    keywords === null
      ? null
      : [`${pluralize(keywords, "keyword")} in ${formatCountry(home)}`],
    [pluralize(markets, "country", "countries")],
    completedAt === null
      ? null
      : ["completed ", momentPart(completedAt, "dayMonth")],
  ];
  return facts.filter((fact) => fact !== null);
}

export const activeKeywordCount = (
  keywords: readonly { active: boolean }[],
): number => keywords.filter((keyword) => keyword.active).length;

export type AppInSetup = PortfolioApp & { setup: AppSetupSummary };

const isInSetup = (app: PortfolioApp): app is AppInSetup =>
  app.setup?.status === "in_progress";

const touchedAt = (app: AppInSetup): number => {
  const time = Date.parse(app.setup.updatedAt ?? "");
  return Number.isNaN(time) ? 0 : time;
};

const byLastTouched = (left: AppInSetup, right: AppInSetup): number => {
  const [first, second] = [touchedAt(left), touchedAt(right)];
  if (first === second) return 0;
  return first > second ? -1 : 1;
};

export function bannerApps(
  apps: readonly PortfolioApp[],
): { app: AppInSetup; more: number } | null {
  const [app, ...rest] = apps.filter(isInSetup).sort(byLastTouched);
  return app ? { app, more: rest.length } : null;
}
