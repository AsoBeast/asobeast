import { useQueryStates } from "nuqs";
import { rankingsCompareParsers } from "@/lib/search-params";

export interface CompareDays {
  from?: string;
  to?: string;
}

export function useCompareDays() {
  const [{ compareFrom, compareTo }, setState] = useQueryStates(
    rankingsCompareParsers,
  );
  const days: CompareDays = {
    ...(compareFrom ? { from: compareFrom } : {}),
    ...(compareTo ? { to: compareTo } : {}),
  };
  const setDays = (
    from: string | null,
    to: string | null,
    history: "push" | "replace" = "replace",
  ) => void setState({ compareFrom: from, compareTo: to }, { history });
  return { days, setDays };
}
