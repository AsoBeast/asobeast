import type { Store, StoreFunnelPage } from "@asobeast/shared";
import {
  Table,
  TableBody,
  TableCaption,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FUNNEL_GETS_LABEL } from "@/lib/funnel";
import { funnelPageRows } from "@/lib/funnel-pages";
import { FunnelPageRow } from "./FunnelPageRow";

const BLOCK = "border-t border-border px-(--card-spacing) py-3";
const HEADING_ID = "product-pages";
const NOTE = "text-dense text-muted-foreground";

export function FunnelPagesTable({
  pages,
  store,
}: {
  pages: readonly StoreFunnelPage[] | undefined;
  store: Store;
}) {
  const rows = funnelPageRows(pages);
  if (rows.length === 0) return null;
  return (
    <section className={BLOCK}>
      <h3 id={HEADING_ID} className="scroll-mt-20 text-heading text-foreground">
        Product pages
      </h3>
      <Table
        density="compact"
        scrollLabel="Product pages table"
        scrollFocus="overflow"
      >
        <TableCaption>
          Conversion per page is Get taps over product page views, not over
          impressions. The figures cover the last 28 complete days.
        </TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Page</TableHead>
            <TableHead scope="col" className="text-right">
              Product page views
            </TableHead>
            <TableHead scope="col" className="text-right">
              {FUNNEL_GETS_LABEL[store]}
            </TableHead>
            <TableHead scope="col" className="text-right">
              Conversion
            </TableHead>
            <TableHead scope="col" className="text-right">
              vs default
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <FunnelPageRow key={row.title} row={row} />
          ))}
        </TableBody>
      </Table>
      <p className={NOTE}>
        vs default reads each page against the default product page, which shows
        100%. Apple names a page for only part of the traffic, so the pages do
        not add up to the figures in this card.
      </p>
    </section>
  );
}
