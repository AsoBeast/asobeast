import type { ReviewReplyVariable } from "@asobeast/shared";
import { formatList } from "@/lib/format";

export function unfilledNotice(
  variables: readonly ReviewReplyVariable[],
): string | null {
  if (variables.length === 0) return null;
  const named = formatList(variables.map((variable) => `{${variable}}`));
  return `Replace ${named} with your own words. Post, Copy and Mark as replied wait until then.`;
}
