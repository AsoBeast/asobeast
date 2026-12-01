import { useCallback, useEffect, useState } from "react";
import { useQueryState, type UseQueryStateOptions } from "nuqs";
import { sheetHistory, type SheetHistory } from "./sheet-history";

export type UrlSheetParser = UseQueryStateOptions<string> & {
  defaultValue: string;
};

export function useSheetHistory(shown: boolean): SheetHistory {
  const [history] = useState(sheetHistory);
  useEffect(() => {
    if (!shown) history.cleared();
  }, [shown, history]);
  return history;
}

export function leaveSheet(history: SheetHistory, clear: () => void): void {
  if (history.closing() === "back") window.history.back();
  else clear();
}

export function useUrlSheet(key: string, parser: UrlSheetParser) {
  const [shownId, setShownId] = useQueryState(key, parser);
  const history = useSheetHistory(shownId !== "");

  const open = useCallback(
    (next: string) => history.opened(setShownId(next, { history: "push" })),
    [history, setShownId],
  );

  const step = useCallback(
    (next: string) => void setShownId(next),
    [setShownId],
  );

  const close = useCallback(
    () => leaveSheet(history, () => void setShownId("")),
    [history, setShownId],
  );

  return { shownId, open, step, close };
}
