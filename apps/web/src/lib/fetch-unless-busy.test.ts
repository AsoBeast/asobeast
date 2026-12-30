import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { fetchUnlessBusy } from "./fetch-unless-busy";

const refusal = (statusCode: number, retryAfterSeconds?: number) =>
  new ApiError({
    statusCode,
    error: "Refused",
    message: "Refused",
    path: "/portfolio",
    timestamp: "2026-12-27T12:00:00.000Z",
    retryAfterSeconds,
  });

const read = (answer: () => Promise<string>) => {
  const queryFn = vi.fn(answer);
  return {
    queryFn,
    answer: fetchUnlessBusy(new QueryClient(), {
      queryKey: ["portfolio"],
      queryFn,
    }),
  };
};

describe("fetchUnlessBusy", () => {
  it("answers what was read", async () => {
    await expect(read(() => Promise.resolve("apps")).answer).resolves.toBe(
      "apps",
    );
  });

  it("leaves a busy server to the browser and asks only once", async () => {
    const { answer, queryFn } = read(() => Promise.reject(refusal(503, 5)));

    await expect(answer).resolves.toBeNull();
    expect(queryFn).toHaveBeenCalledTimes(1);
  });

  it.each([refusal(503), refusal(404), refusal(500, 5)])(
    "keeps any other failure: $envelope.statusCode",
    async (failure) => {
      await expect(read(() => Promise.reject(failure)).answer).rejects.toBe(
        failure,
      );
    },
  );
});
