import type { ApiErrorEnvelope, ReviewReplyTemplate } from "@asobeast/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiErrorMessage } from "./client";
import {
  createReplyTemplate,
  deleteReplyTemplate,
  getReplyTemplates,
  updateReplyTemplate,
} from "./reply-templates";

interface SentRequest {
  path: string;
  method: string;
  body: unknown;
}

function stubFetch(answer: unknown, status = 200): SentRequest[] {
  const sent: SentRequest[] = [];
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({
      path: new URL(String(input), "http://localhost").pathname,
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body,
    });
    return Promise.resolve(
      new Response(status === 204 ? null : JSON.stringify(answer), {
        status,
        headers: { "content-type": "application/json" },
      }),
    );
  });
  return sent;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const TEMPLATE: ReviewReplyTemplate = {
  id: "template-1",
  name: "Thanks",
  text: "Thank you, {author}!",
  store: null,
  createdAt: "2026-12-18T10:00:00.000Z",
  updatedAt: "2026-12-18T10:00:00.000Z",
};

const NAME_IN_USE: ApiErrorEnvelope = {
  statusCode: 409,
  message: "A template with that name already exists",
  error: "Conflict",
  path: "/review-reply-templates",
  timestamp: "2026-12-18T10:00:00.000Z",
};

describe("reply template API calls", () => {
  it("reads the templates of the workspace", async () => {
    const sent = stubFetch({ templates: [TEMPLATE] });

    await expect(getReplyTemplates()).resolves.toEqual({
      templates: [TEMPLATE],
    });

    expect(sent).toEqual([
      {
        path: expect.stringMatching(/\/review-reply-templates$/) as string,
        method: "GET",
        body: undefined,
      },
    ]);
  });

  it("creates a template for both stores", async () => {
    const sent = stubFetch(TEMPLATE, 201);
    const body = { name: "Thanks", text: "Thank you, {author}!", store: null };

    await expect(createReplyTemplate(body)).resolves.toEqual(TEMPLATE);

    expect(sent[0]).toEqual({
      path: expect.stringMatching(/\/review-reply-templates$/) as string,
      method: "POST",
      body,
    });
  });

  it("changes one template, clearing its store with null", async () => {
    const sent = stubFetch(TEMPLATE);

    await updateReplyTemplate("template/1", { store: null });

    expect(sent[0]).toEqual({
      path: expect.stringMatching(
        /\/review-reply-templates\/template%2F1$/,
      ) as string,
      method: "PATCH",
      body: { store: null },
    });
  });

  it("deletes one template", async () => {
    const sent = stubFetch(null, 204);

    await expect(deleteReplyTemplate("template-1")).resolves.toBeUndefined();

    expect(sent[0]).toMatchObject({
      path: expect.stringMatching(
        /\/review-reply-templates\/template-1$/,
      ) as string,
      method: "DELETE",
    });
  });

  it("passes on the API's sentence for a name in use", async () => {
    stubFetch(NAME_IN_USE, 409);

    const refusal = await createReplyTemplate({
      name: "Thanks",
      text: "Thank you!",
    }).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(ApiError);
    expect(apiErrorMessage(refusal, "fallback")).toBe(NAME_IN_USE.message);
  });
});
