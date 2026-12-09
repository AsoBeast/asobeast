"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { META_LINE } from "@/components/layout/panel-classes";
import { useMarket } from "@/components/app-detail/use-market";
import { PhraseText } from "@/components/layout/LocalTime";
import { formatCompact, formatCountry, formatPrice } from "@/lib/format";
import { queryMarket } from "@/lib/market";
import { momentPart, type Phrase } from "@/lib/moment-phrase";
import { appListingOptions } from "@/lib/queries";
import { cn } from "@/lib/utils";

const fact = (key: string, phrase: Phrase) => ({ key, phrase });

export function SnapshotFacts({ id }: { id: string }) {
  const { market, home } = useMarket(id);
  const country = queryMarket(market, home);
  const { data: detail } = useSuspenseQuery(appListingOptions(id, country));
  const snapshot = detail.latestSnapshot;
  const where = country === undefined ? "" : ` · ${formatCountry(country)}`;

  const facts = [
    snapshot?.installs != null
      ? fact("installs", [`${formatCompact(snapshot.installs)} installs`])
      : null,
    snapshot?.version ? fact("version", [`v${snapshot.version}`]) : null,
    snapshot?.price != null
      ? fact("price", [formatPrice(snapshot.price, snapshot.currency)])
      : null,
    snapshot
      ? fact("snapshot", [
          "Snapshot ",
          momentPart(snapshot.capturedAt, "date"),
          where,
        ])
      : null,
  ].filter((item) => item !== null);

  if (facts.length === 0) {
    return (
      <p className={META_LINE}>
        No store snapshot yet. Refresh to capture one.
      </p>
    );
  }

  return (
    <ul className={cn(META_LINE, "flex flex-wrap items-center gap-x-2")}>
      {facts.map(({ key, phrase }, index) => (
        <li key={key} className="flex items-center gap-x-2">
          {index > 0 ? <span aria-hidden>·</span> : null}
          <span>
            <PhraseText phrase={phrase} />
          </span>
        </li>
      ))}
    </ul>
  );
}
