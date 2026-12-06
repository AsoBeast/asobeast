import type {
  AppRunStatus,
  DailyBudget,
  DailyRuns,
  FirstRunStatus,
  HealthStatus,
  RunDailyResult,
  SnapshotDiffResult,
  StoreHealthReport,
  WorkspaceRunStatus,
} from "@asobeast/shared";
import { apiFetch, marketParams, withQuery, type RangeParams } from "./client";

export function refreshApp(
  id: string,
  country?: string,
): Promise<SnapshotDiffResult> {
  return apiFetch<SnapshotDiffResult>(
    withQuery(`/apps/${id}/refresh`, marketParams(country)),
    { method: "POST" },
  );
}

export function runDaily(id: string): Promise<RunDailyResult> {
  return apiFetch<RunDailyResult>(`/apps/${id}/run-daily`, { method: "POST" });
}

export function getHealth(): Promise<HealthStatus> {
  return apiFetch<HealthStatus>("/health");
}

export function getBudget(): Promise<DailyBudget> {
  return apiFetch<DailyBudget>("/jobs/budget");
}

export function getRunStatus(): Promise<WorkspaceRunStatus> {
  return apiFetch<WorkspaceRunStatus>("/jobs/run-status");
}

export function getDailyRuns({ from, to }: RangeParams): Promise<DailyRuns> {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  return apiFetch<DailyRuns>(withQuery("/jobs/daily-runs", params));
}

export function getStoreHealth(): Promise<StoreHealthReport> {
  return apiFetch<StoreHealthReport>("/jobs/store-health");
}

export function getFirstRun(id: string): Promise<FirstRunStatus> {
  return apiFetch<FirstRunStatus>(`/apps/${id}/first-run`);
}

export function getAppRunStatus(id: string): Promise<AppRunStatus> {
  return apiFetch<AppRunStatus>(`/apps/${id}/run-status`);
}
