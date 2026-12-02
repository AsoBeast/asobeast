"use client";

import { useQueryState } from "nuqs";
import type { ComparedKeyword, RankingsComparison } from "@asobeast/shared";
import { Tabs, TabsList, TabsOption } from "@/components/ui/tabs";
import { formatDate, formatNumber } from "@/lib/format";
import { COMPARE_LISTS, compareListParser } from "@/lib/search-params";
import { betweenPeriod } from "../mover-change";
import { MoverList } from "../MoverList";
import {
  COMPARE_LIST_EMPTY,
  COMPARE_LIST_LABELS,
  keywordChartHref,
  listRows,
} from "./compare-lists";

function KeywordLead({
  row,
  showMarket,
}: {
  row: ComparedKeyword;
  showMarket: boolean;
}) {
  return (
    <>
      <bdi className="truncate">{row.text}</bdi>
      {showMarket ? (
        <span className="text-label text-muted-foreground">{row.country}</span>
      ) : null}
    </>
  );
}

export function CompareLists({
  id,
  country,
  comparison,
  fromDay,
  toDay,
}: {
  id: string;
  country: string | undefined;
  comparison: RankingsComparison;
  fromDay: string;
  toDay: string;
}) {
  const [list, setList] = useQueryState("compareList", compareListParser);

  if (fromDay === toDay) {
    return (
      <p className="text-body text-muted-foreground">
        {`Both dates read the check of ${formatDate(toDay)}. Pick an earlier From day.`}
      </p>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Tabs
        value={list}
        onValueChange={(next) =>
          void setList(compareListParser.parse(next), { history: "replace" })
        }
      >
        <TabsList aria-label="Keywords that moved" scrollable>
          {COMPARE_LISTS.map((value) => (
            <TabsOption key={value} value={value}>
              {`${COMPARE_LIST_LABELS[value]} · ${formatNumber(listRows(comparison, value).length)}`}
            </TabsOption>
          ))}
        </TabsList>
      </Tabs>
      <MoverList
        movers={listRows(comparison, list)}
        period={betweenPeriod(fromDay, toDay)}
        empty={COMPARE_LIST_EMPTY[list]}
        hrefOf={(row) => keywordChartHref(id, row.keywordId, country)}
        lead={(row) => <KeywordLead row={row} showMarket={!country} />}
      />
    </div>
  );
}
