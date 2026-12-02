import { useQueryStates } from "nuqs";
import { todayUtc } from "@/lib/ranges";
import { rankingsCompareParsers } from "@/lib/search-params";
import { answerableDays } from "./ordered-days";

export function useCompareDays() {
  const [{ compareFrom, compareTo }, setState] = useQueryStates(
    rankingsCompareParsers,
  );
  const days = answerableDays(
    {
      ...(compareFrom ? { from: compareFrom } : {}),
      ...(compareTo ? { to: compareTo } : {}),
    },
    todayUtc(),
  );
  const setDays = (
    from: string | null,
    to: string | null,
    history: "push" | "replace" = "replace",
  ) => void setState({ compareFrom: from, compareTo: to }, { history });
  return { days, setDays };
}
