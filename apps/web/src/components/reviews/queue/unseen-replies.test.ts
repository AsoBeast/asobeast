import { describe, expect, it } from "vitest";
import type {
  StoreConnectionItem,
  StoreConnectionState,
  StoreReportState,
} from "@asobeast/shared";
import { unseenReplies } from "./unseen-replies";

const APPLE = { id: "apple", store: "APP_STORE" } as const;
const OTHER_APPLE = { id: "other-apple", store: "APP_STORE" } as const;
const PLAY = { id: "play", store: "GOOGLE_PLAY" } as const;

const reported = (appId: string, state: StoreReportState | null) => ({
  appId,
  name: null,
  state,
  firstDate: null,
  lastDate: null,
});

const connected = (
  over: Partial<StoreConnectionItem> = {},
): StoreConnectionState => ({
  available: true,
  connections: [
    {
      store: "APP_STORE",
      status: "active",
      reportAccess: "admin",
      reviewAccess: "allowed",
      issuerId: "issuer",
      keyId: "key",
      keyFingerprint: "fingerprint",
      createdAt: "2026-10-01T10:00:00.000Z",
      verifiedAt: null,
      lastSyncedAt: null,
      lastError: null,
      apps: [reported(APPLE.id, "requested")],
      ...over,
    },
  ],
});

describe("unseenReplies", () => {
  it("warns for an App Store app without a connection", () => {
    expect(
      unseenReplies([PLAY, APPLE], { available: true, connections: [] }),
    ).toBe(true);
    expect(unseenReplies([APPLE], { available: false, connections: [] })).toBe(
      true,
    );
  });

  it("says nothing for an app whose replies are read", () => {
    expect(unseenReplies([PLAY, APPLE], connected())).toBe(false);
  });

  it.each<StoreReportState>(["forbidden", "stopped"])(
    "says nothing for an app of the team whose reports are %s",
    (state) => {
      expect(
        unseenReplies(
          [APPLE],
          connected({ apps: [reported(APPLE.id, state)] }),
        ),
      ).toBe(false);
    },
  );

  it.each(["unmatched", null] as const)(
    "warns while one listed app is outside the team (%s)",
    (state) => {
      const apps = [
        reported(APPLE.id, "requested"),
        reported(OTHER_APPLE.id, state),
      ];
      expect(unseenReplies([APPLE, OTHER_APPLE], connected({ apps }))).toBe(
        true,
      );
      expect(unseenReplies([APPLE], connected({ apps }))).toBe(false);
    },
  );

  it("warns for an app the connection does not name", () => {
    expect(unseenReplies([OTHER_APPLE], connected())).toBe(true);
  });

  it.each<[string, Partial<StoreConnectionItem>]>([
    ["a rejected key", { status: "rejected" }],
    ["a key that may not read", { reviewAccess: "forbidden" }],
    ["a key before its first read", { reviewAccess: "unknown" }],
    ["an older API", { reviewAccess: undefined }],
  ])("warns for %s", (_, over) => {
    expect(unseenReplies([APPLE], connected(over))).toBe(true);
  });

  it("says nothing before the connections are known", () => {
    expect(unseenReplies([APPLE], undefined)).toBe(false);
  });

  it("says nothing for Google Play alone, and for an empty list", () => {
    const none = { available: true, connections: [] };
    expect(unseenReplies([PLAY], none)).toBe(false);
    expect(unseenReplies([], none)).toBe(false);
  });
});
