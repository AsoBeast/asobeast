import { Badge } from "@/components/ui/badge";
import { formatDay } from "@/lib/format";

export function DelistedBadge({ since }: { since: string }) {
  return (
    <Badge
      variant="warning"
      className="w-fit"
      title={`Not listed in its store since ${formatDay(since)}`}
    >
      Delisted
    </Badge>
  );
}
