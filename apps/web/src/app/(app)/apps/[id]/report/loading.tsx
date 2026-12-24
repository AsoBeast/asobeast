import { Skeleton } from "@/components/ui/skeleton";

export default function ReportLoading() {
  return (
    <div
      role="status"
      aria-label="Loading the report"
      className="page-reading flex flex-col gap-8"
    >
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-96 w-full" />
    </div>
  );
}
