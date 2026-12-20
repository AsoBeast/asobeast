import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { waitsForAiAnswer } from "./ai-answer-routes";

const OPENAPI_DOCUMENT = join(
  import.meta.dirname,
  "../../../../../docs/api-reference/openapi.json",
);
const ALLOWANCE_SPENT = "The monthly AI allowance is spent";
const DEPRECATED_AUDIT = "/apps/{id}/audit/ai";
const UNCHARGED_AI_ANSWER_ROUTES = ["/admin/ai/test"];

interface Operation {
  responses: Record<string, { description?: string }>;
}

const { paths } = JSON.parse(readFileSync(OPENAPI_DOCUMENT, "utf8")) as {
  paths: Record<string, { post?: Operation }>;
};

const segmentsOf = (path: string) => path.split("/").filter(Boolean);

const spendsAiCall = ({ responses }: Operation) =>
  responses["429"]?.description?.startsWith(ALLOWANCE_SPENT) ?? false;

const answersInPlace = ({ responses }: Operation) => !("202" in responses);

describe("waitsForAiAnswer", () => {
  it("names every documented route that answers with the model's words", () => {
    const documented = [
      ...Object.entries(paths)
        .filter(
          ([, { post }]) => post && spendsAiCall(post) && answersInPlace(post),
        )
        .map(([path]) => path)
        .filter((path) => path !== DEPRECATED_AUDIT),
      ...UNCHARGED_AI_ANSWER_ROUTES,
    ];
    const named = Object.keys(paths).filter((path) =>
      waitsForAiAnswer("POST", segmentsOf(path)),
    );

    expect(named.length).toBeGreaterThan(0);
    expect(named.toSorted()).toEqual(documented.toSorted());
  });

  it.each([
    ["GET", "/apps/app-1/metadata/assistant"],
    ["POST", "/metadata/assistant"],
    ["POST", "/apps/app-1/metadata/assistant/more"],
    ["POST", "/apps/app-1/reviews/r-1/reply/post"],
    ["POST", "/apps/app-1/audit/ai"],
    ["POST", "/apps/app-1/audit/ai/runs"],
  ])("leaves %s %s on the ordinary wait", (method, path) => {
    expect(waitsForAiAnswer(method, segmentsOf(path))).toBe(false);
  });
});
