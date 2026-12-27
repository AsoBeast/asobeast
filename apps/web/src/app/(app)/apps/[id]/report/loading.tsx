import { Skeleton } from "@/components/ui/skeleton";

export default function ReportLoading() {
  return (
    <div role="status" className="page-reading flex flex-col gap-8">
      <span className="sr-only">Loading the report</span>
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-96 w-full" />
    </div>
  );
}
