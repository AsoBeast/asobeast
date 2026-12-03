import { CardContent, CardFooter } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function CompareSkeleton() {
  return (
    <div aria-hidden className="contents">
      <CardContent className="flex flex-col gap-4">
        <Skeleton className="h-5 w-72 max-w-full" />
        {[0, 1].map((bar) => (
          <Skeleton key={bar} className="h-8 w-full" />
        ))}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[0, 1, 2, 3].map((figure) => (
            <Skeleton key={figure} className="h-16 w-full" />
          ))}
        </div>
      </CardContent>
      <CardContent className="flex flex-col gap-3">
        {Array.from({ length: 6 }).map((_, row) => (
          <Skeleton key={row} className="h-5 w-full" />
        ))}
      </CardContent>
      <CardFooter className="justify-between">
        <Skeleton className="h-4 w-56 max-w-[40vw]" />
        <Skeleton className="h-7 w-28" />
      </CardFooter>
    </div>
  );
}
