import { useCallback } from "react";
import { useQueryStates } from "nuqs";
import { serpDateParser, serpParser } from "@/lib/search-params";
import { leaveSheet, useSheetHistory } from "@/lib/use-url-sheet";

export function useSerpSheet() {
  const [{ serp: keywordId, serpDate }, setSerp] = useQueryStates({
    serp: serpParser,
    serpDate: serpDateParser,
  });
  const history = useSheetHistory(keywordId !== "");

  const open = useCallback(
    (next: string) =>
      history.opened(
        setSerp({ serp: next, serpDate: null }, { history: "push" }),
      ),
    [history, setSerp],
  );

  const selectDay = useCallback(
    (date: string | null) => void setSerp({ serpDate: date }),
    [setSerp],
  );

  const close = useCallback(
    () => leaveSheet(history, () => void setSerp({ serp: "", serpDate: null })),
    [history, setSerp],
  );

  return { keywordId, serpDate, open, selectDay, close };
}

export type SerpSheetState = ReturnType<typeof useSerpSheet>;
