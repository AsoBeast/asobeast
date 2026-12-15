import type { PlanNode } from './plan-shape';

export interface LoggedPlan {
  durationMs: number;
  queryText: string;
  plan: PlanNode;
}

export interface RouteLog {
  key: string;
  plans: LoggedPlan[];
}

export const ROUTE_MARKER = 'bench-route ';

const LINE_PREFIX = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)? \S+ \[\d+\] /;
const MARKER = new RegExp(`^LOG:\\s+${ROUTE_MARKER}(.+)$`);
const PLAN = /^LOG:\s+duration: ([\d.]+) ms\s+plan:\s*([\s\S]*)$/;

function entries(log: string): string[] {
  const found: string[] = [];
  for (const line of log.split('\n')) {
    const prefix = LINE_PREFIX.exec(line);
    if (prefix) found.push(line.slice(prefix[0].length));
    else if (found.length > 0) found[found.length - 1] += `\n${line}`;
  }
  return found;
}

function parsedPlan(
  text: string,
): { 'Query Text': string; Plan: PlanNode } | null {
  try {
    return JSON.parse(text) as { 'Query Text': string; Plan: PlanNode };
  } catch {
    return null;
  }
}

function loggedPlan(entry: string): LoggedPlan | null {
  const match = PLAN.exec(entry);
  if (!match) return null;
  const body = parsedPlan(match[2]);
  if (!body) return null;
  return {
    durationMs: Number(match[1]),
    queryText: body['Query Text'],
    plan: body.Plan,
  };
}

export function splitByRoute(log: string): RouteLog[] {
  const routes: RouteLog[] = [];
  for (const entry of entries(log)) {
    const marker = MARKER.exec(entry.split('\n')[0]);
    if (marker) {
      routes.push({ key: marker[1].trim(), plans: [] });
      continue;
    }
    const plan = loggedPlan(entry);
    if (plan && routes.length > 0) routes[routes.length - 1].plans.push(plan);
  }
  return routes;
}

export function markedRoutes(log: string): RouteLog[] {
  const routes = splitByRoute(log);
  if (routes.length === 0) {
    throw new Error(
      'no route marker reached the bench postgres log; is DATABASE_URL the bench stack this compose project runs?',
    );
  }
  return routes;
}
