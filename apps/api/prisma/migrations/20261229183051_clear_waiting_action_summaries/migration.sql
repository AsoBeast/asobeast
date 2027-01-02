UPDATE "ActionItem"
SET "aiExplanation" = NULL,
    "aiModel" = NULL,
    "aiGeneratedAt" = NULL
WHERE "aiExplanation" IS NOT NULL
  AND "rule" IN ('keyword.add_uncovered', 'keyword.push_to_top10')
  AND ("evidence" ? 'heldBy' OR "evidence" ? 'blockedBy')
  AND NOT COALESCE("evidence" -> 'blockedBy' ? 'possible-brand', false);
