import { formatNumber } from "@/lib/format";

export function SelectionStatus({ count }: { count: number }) {
  return (
    <p role="status" className="sr-only">
      {count > 0 ? `${formatNumber(count)} selected` : null}
    </p>
  );
}
