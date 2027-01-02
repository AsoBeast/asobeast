import { QUERY_BOUNDS } from '@asobeast/shared';
import type { ReadTool } from '@asobeast/mcp-tools';
import { chartKeys } from '../dataset/fill-charts';
import { type Persona, shapeOf } from '../dataset/sizes';
import { type BenchIds, shiftDay } from './bench-ids';

export type CasePersona = Persona | 'operator-token';

export interface RouteCase {
  key: string;
  template: string;
  persona: CasePersona;
  path(ids: BenchIds): string;
  query?(ids: BenchIds): Record<string, string>;
}

type IdsTo = (ids: BenchIds) => Record<string, string>;

interface CaseSpec {
  template: string;
  query?: IdsTo;
  params?: IdsTo;
  variant?: string;
  persona?: CasePersona;
}

const STORE_WORK =
  'spends store capacity; the job pass measures store work with a counting stub';

export const EXCLUDED_ROUTES: Record<string, string> = {
  '/store/search': STORE_WORK,
  '/apps/{id}/market-availability': STORE_WORK,
  '/apps/{id}/keywords/suggestions': STORE_WORK,
  '/apps/{id}/competitors/suggestions': STORE_WORK,
  '/admin/ai': 'session-only operator settings read of a single row',
  '/billing/catalog': 'reads Stripe; billing is off in the benchmark',
  '/metadata/assistant': 'calls the AI gateway',
  '/health': 'no database read worth a budget',
  '/account/export':
    'streams every row the workspace owns as a download; its time scales with the workspace, not with a plan, and sampling it would buffer hundreds of megabytes per request at M',
  '/apps/{id}/changes/{eventId}/text':
    'single primary-key lookup of two linked text rows; the benchmark seed leaves ChangeEvent text pointers null',
};

const MEASURED_TEMPLATES = [
  '/auth/me',
  '/auth/plan',
  '/auth/status',
  '/auth/tokens',
  '/workspace/team',
  '/ai/status',
  '/webhooks',
  '/email-alerts',
  '/alerts/config',
  '/alerts/delivery',
  '/alerts/deliveries',
  '/alerts/events',
  '/apps/{id}/first-run',
  '/apps/{id}/run-status',
  '/jobs/budget',
  '/jobs/run-status',
  '/jobs/daily-runs',
  '/jobs/store-health',
  '/admin/capacity',
  '/account/deletion',
  '/apps',
  '/apps/{id}',
  '/apps/{id}/listing-markets',
  '/app-folders',
  '/apps/{id}/setup',
  '/apps/{id}/market-suggestions',
  '/store-connections',
  '/apps/{id}/funnel',
  '/apps/{id}/funnel/spikes',
  '/apps/{id}/keywords',
  '/apps/{id}/keyword-countries',
  '/apps/{id}/keywords/compare',
  '/apps/{id}/keywords/{keywordId}/breakdown',
  '/apps/{id}/keywords/spider',
  '/apps/{id}/keyword-field',
  '/apps/{id}/keyword-fields',
  '/apps/{id}/localizations',
  '/apps/{id}/keyword-fields/market',
  '/apps/{id}/localizations/{localization}/targets',
  '/apps/{id}/keyword-discoveries',
  '/apps/{id}/rankings',
  '/apps/{id}/serp-movers',
  '/keywords/{keywordId}/serp',
  '/apps/{id}/changes',
  '/apps/{id}/changes/impact',
  '/changes/recent',
  '/apps/{id}/screenshots',
  '/apps/{id}/category-ranks',
  '/charts',
  '/charts/genres',
  '/charts/follows',
  '/keyword-inspections',
  '/keyword-inspections/{inspectionId}',
  '/apps/{id}/summary',
  '/apps/{id}/visibility-history',
  '/apps/{id}/rank-distribution-history',
  '/apps/{id}/rankings/compare',
  '/apps/{id}/peer-comparison',
  '/apps/{id}/ratings-history',
  '/portfolio',
  '/portfolio/insights',
  '/portfolio/history',
  '/apps/{id}/annotations',
  '/apps/{id}/reviews',
  '/apps/{id}/reviews/themes',
  '/apps/{id}/reviews/histogram',
  '/apps/{id}/reviews/reply-stats',
  '/apps/{id}/reviews/reply-guidelines',
  '/reviews',
  '/reviews/reply-stats',
  '/review-reply-templates',
  '/apps/{id}/audit',
  '/apps/{id}/audit/history',
  '/apps/{id}/metadata/audit',
  '/admin/proxy-pool',
  '/workspace/checklist',
  '/actions',
  '/actions/summary',
  '/actions/ai-status',
  '/actions/activity',
  '/actions/{id}',
  '/apps/{id}/actions',
  '/apps/{id}/competitors/analysis',
  '/apps/{id}/competitors/shelf-presence',
  '/apps/{id}/competitors/since-yesterday',
  '/apps/{id}/competitors/discovery',
  '/apps/{id}/competitors',
  '/admin/support/workspaces',
  '/admin/support/workspaces/{workspaceId}',
  '/admin/support/overview',
  '/admin/support/conversion',
  '/admin/support/departures',
  '/admin/support/users',
  '/admin/support/apps',
];

const TYPICAL_TEMPLATES = [
  '/apps',
  '/portfolio',
  '/actions',
  '/actions/summary',
  '/alerts/events',
  '/workspace/checklist',
  '/jobs/run-status',
  '/reviews',
  '/reviews/reply-stats',
];

function span(days: number): IdsTo {
  return (ids) => ({ from: shiftDay(ids.rangeTo, 1 - days), to: ids.rangeTo });
}

const BENCH_CHART = chartKeys(shapeOf('S'))[0];
const yearSpan = span(QUERY_BOUNDS.historyDays.max);

const QUERIES: Record<string, IdsTo> = {
  '/alerts/deliveries': (ids) => ({ webhookId: ids.webhook }),
  '/apps/{id}/rankings': yearSpan,
  '/apps/{id}/rankings/compare': yearSpan,
  '/apps/{id}/visibility-history': yearSpan,
  '/apps/{id}/rank-distribution-history': yearSpan,
  '/apps/{id}/ratings-history': span(QUERY_BOUNDS.snapshotHistoryDays.max),
  '/apps/{id}/peer-comparison': span(QUERY_BOUNDS.peerComparisonDays.max),
  '/apps/{id}/serp-movers': () => ({
    days: String(QUERY_BOUNDS.serpMoverDays.max),
  }),
  '/apps/{id}/keywords/spider': () => ({ term: 'bench' }),
  '/charts': () => ({
    store: BENCH_CHART.store,
    country: BENCH_CHART.country,
    collection: BENCH_CHART.collection,
    genre: BENCH_CHART.genre,
    device: BENCH_CHART.device,
  }),
  '/charts/genres': () => ({ store: BENCH_CHART.store }),
};

const PARAMS: Record<string, IdsTo> = {
  '/actions/{id}': (ids) => ({ id: ids.action }),
};

const onPlay: IdsTo = (ids) => ({ id: ids.operatorPlayApp });

function templateParams(ids: BenchIds): Record<string, string> {
  return {
    id: ids.operatorApp,
    keywordId: ids.keyword,
    inspectionId: ids.inspection,
    localization: ids.localization,
    workspaceId: ids.workspace,
  };
}

function routeCase(spec: CaseSpec): RouteCase {
  const persona = spec.persona ?? 'operator';
  const variant = spec.variant ? `?${spec.variant}` : '';
  const as = persona === 'operator' ? '' : ` as ${persona}`;
  const params = spec.params ?? PARAMS[spec.template];
  return {
    key: `GET ${spec.template}${variant}${as}`,
    template: spec.template,
    persona,
    path: (ids) => {
      const values = { ...templateParams(ids), ...params?.(ids) };
      return spec.template.replace(/\{(\w+)\}/g, (whole, name: string) =>
        name in values ? encodeURIComponent(values[name]) : whole,
      );
    },
    query: spec.query ?? QUERIES[spec.template],
  };
}

export const ROUTE_CASES: RouteCase[] = [
  ...MEASURED_TEMPLATES.map((template) => routeCase({ template })),
  routeCase({
    template: '/apps/{id}/keywords',
    variant: 'country=us',
    query: () => ({ country: 'us' }),
  }),
  routeCase({
    template: '/apps/{id}/keywords',
    variant: 'sort=competitors',
    query: () => ({ sort: 'competitors' }),
  }),
  routeCase({
    template: '/apps/{id}/keywords',
    variant: 'app=play',
    params: onPlay,
  }),
  routeCase({
    template: '/apps/{id}/rankings',
    variant: 'app=play',
    params: onPlay,
  }),
  routeCase({
    template: '/apps/{id}/keywords/compare',
    variant: 'app=play',
    params: onPlay,
  }),
  routeCase({
    template: '/apps/{id}/reviews/themes',
    variant: 'compare',
    query: (ids) => ({
      compare: 'previous',
      from: ids.reviewMidpoint,
    }),
  }),
  routeCase({
    template: '/reviews',
    variant: 'queue',
    query: (ids) => ({
      replyState: 'needs_reply,updated',
      sort: 'lowest',
      from: shiftDay(ids.rangeTo, -90),
    }),
  }),
  routeCase({
    template: '/reviews/reply-stats',
    variant: 'quarter',
    query: (ids) => ({ from: shiftDay(ids.rangeTo, -90) }),
  }),
  ...TYPICAL_TEMPLATES.map((template) =>
    routeCase({ template, persona: 'typical' }),
  ),
  routeCase({ template: '/apps/{id}/keywords', persona: 'operator-token' }),
  routeCase({ template: '/apps/{id}/rankings', persona: 'operator-token' }),
];

const TOOL_SENTINELS: [string, string, string][] = [
  ['appId', 'BENCHAPP', '{id}'],
  ['keywordId', 'BENCHKEYWORD', '{keywordId}'],
  ['actionId', 'BENCHACTION', '{id}'],
  ['inspectionId', 'BENCHINSPECTION', '{inspectionId}'],
  ['localization', 'BENCHLOCALE', '{localization}'],
];

type ToolInput = Parameters<ReadTool['request']>[0];

export function toolTemplates(tools: ReadTool[]): string[] {
  const input = Object.fromEntries([
    ...TOOL_SENTINELS.map(([field, sentinel]) => [field, sentinel]),
    ['strategy', 'metadata'],
  ]) as ToolInput;
  return tools.map((tool) => {
    const path = TOOL_SENTINELS.reduce(
      (filled, [, sentinel, placeholder]) =>
        filled.replaceAll(sentinel, placeholder),
      tool.request(
        tool.name === 'workspace_reviews'
          ? { ...input, appId: [input.appId] }
          : input,
      ).path,
    );
    if (/BENCH[A-Z]+/.test(path)) {
      throw new Error(`${tool.name} uses an id the manifest cannot map`);
    }
    return path;
  });
}
