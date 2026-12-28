import { TableCell, TableRow } from "@/components/ui/table";
import { formatConversion, formatCount } from "@/lib/funnel";
import type { FunnelPageRow as Row } from "@/lib/funnel-pages";

const NO_CONVERSION = "No product page views";
const NO_RATIO = "No conversion to compare with the default page";

function Dash({ label }: { label: string }) {
  return (
    <span className="text-muted-foreground">
      <span aria-hidden>—</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function FunnelPageRow({ row }: { row: Row }) {
  return (
    <TableRow>
      <TableCell>
        <span className="font-medium" dir="auto">
          {row.title}
        </span>
      </TableCell>
      <TableCell className="text-right">
        <span className="numeric">{formatCount(row.pageViews)}</span>
      </TableCell>
      <TableCell className="text-right">
        <span className="numeric">{formatCount(row.gets)}</span>
      </TableCell>
      <TableCell className="text-right">
        {row.conversion === null ? (
          <Dash label={NO_CONVERSION} />
        ) : (
          <span className="numeric">{formatConversion(row.conversion)}</span>
        )}
      </TableCell>
      <TableCell className="text-right">
        {row.ratioPercent === null ? (
          <Dash label={NO_RATIO} />
        ) : (
          <span className="numeric">{`${row.ratioPercent}%`}</span>
        )}
      </TableCell>
    </TableRow>
  );
}
