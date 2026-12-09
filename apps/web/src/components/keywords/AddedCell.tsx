import { LocalTime } from "@/components/layout/LocalTime";

export function AddedCell({ trackedAt }: { trackedAt: string | null }) {
  if (trackedAt === null) {
    return (
      <span className="text-muted-foreground" aria-label="Added: unknown">
        —
      </span>
    );
  }
  return (
    <LocalTime
      value={trackedAt}
      form="date"
      className="numeric whitespace-nowrap"
    />
  );
}
