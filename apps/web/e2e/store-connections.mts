import type {
  KeywordFieldBulkImportResult,
  StoreConnectionItem,
  StoreConnectionState,
} from "@asobeast/shared";

export const STORE_CONNECTION_COOKIE = "e2e_store_connection";
export const PLAY_CONNECTION_COOKIE = "e2e_play_connection";
export const STORE_CONNECT_OFF_COOKIE = "e2e_store_connect_off";
export const GOOGLE_SIGN_IN_COOKIE = "e2e_google_sign_in";
export const REPLY_ACCESS_COOKIE = "e2e_reply_access";
export const PLAY_SIGN_IN_STATE = "e2e-sealed-state";
export const PLAY_SIGN_IN_EXPIRED =
  "This Google sign in expired or was started by another account. Sign in with Google again.";

export const ADMIN_KEY_NEEDED =
  "This key can download reports but not request them. Connect an Admin key once; a Sales and Reports key can take over afterwards.";

export const STORE_CONNECTION_ACTIVE: StoreConnectionItem = {
  store: "APP_STORE",
  status: "active",
  reportAccess: "admin",
  issuerId: "57246542-96fe-1a63-e053-0824d011072a",
  keyId: "2X9R4HXF34",
  keyFingerprint: "3f9a2c7d41be0e85",
  createdAt: "2026-10-01T10:00:00.000Z",
  verifiedAt: "2026-10-01T10:00:00.000Z",
  lastSyncedAt: "2026-10-15T05:31:00.000Z",
  lastError: null,
  apps: [
    {
      appId: "app-1",
      name: "Focus Timer",
      state: "requested",
      firstDate: "2024-01-01",
      lastDate: "2026-10-12",
    },
    {
      appId: "app-2",
      name: "Habit Tracker",
      state: "unmatched",
      firstDate: null,
      lastDate: null,
    },
  ],
};

export const STORE_CONNECTION_REJECTED: StoreConnectionItem = {
  ...STORE_CONNECTION_ACTIVE,
  status: "rejected",
  lastError:
    "App Store Connect refused this key. Check the issuer ID and the key ID, and that the key is active.",
};

export const AGREEMENT_MISSING =
  "Apple asks the account holder to accept the latest agreement in App Store Connect, under Business. Accept it, then verify the key again.";

export const STORE_CONNECTION_AGREEMENT: StoreConnectionItem = {
  ...STORE_CONNECTION_REJECTED,
  lastError: AGREEMENT_MISSING,
};

export const STORE_CONNECTION_READ_ONLY: StoreConnectionItem = {
  ...STORE_CONNECTION_ACTIVE,
  reportAccess: "readOnly",
  lastError: ADMIN_KEY_NEEDED,
  apps: STORE_CONNECTION_ACTIVE.apps.map((app) =>
    app.appId === "app-1" ? { ...app, state: "forbidden" } : app,
  ),
};

export const PLAY_BUCKET = "pubsite_prod_rev_01234567890987654321";

export const PLAY_CONNECTION_ACTIVE: StoreConnectionItem = {
  store: "GOOGLE_PLAY",
  status: "active",
  reportAccess: "admin",
  issuerId: "reports@focus-123.iam.gserviceaccount.com",
  keyId: "a1b2c3d4e5f6",
  keyFingerprint: "7c1e09ab53fd2468",
  createdAt: "2026-10-02T10:00:00.000Z",
  verifiedAt: "2026-10-02T10:00:00.000Z",
  lastSyncedAt: "2026-10-15T05:40:00.000Z",
  lastError: null,
  bucket: PLAY_BUCKET,
  apps: [
    {
      appId: "app-gp",
      name: "Tomato Clock",
      state: "requested",
      firstDate: "2026-09-01",
      lastDate: "2026-10-09",
    },
  ],
};

export const PLAY_CONNECTION_GOOGLE: StoreConnectionItem = {
  ...PLAY_CONNECTION_ACTIVE,
  credential: "googleAccount",
  issuerId: "owner@example.com",
  keyId: "1098765",
  keyFingerprint: "0d5e7a91c2f34b68",
  bucket: "pubsite_prod_4855979533719537120",
};

const PLAY_CONNECTIONS: Record<string, StoreConnectionItem> = {
  active: PLAY_CONNECTION_ACTIVE,
  google: PLAY_CONNECTION_GOOGLE,
};

export const STORE_CONNECTION_LONG_NAME: StoreConnectionItem = {
  ...STORE_CONNECTION_ACTIVE,
  apps: [
    {
      appId: "app-1",
      name: "Focus Timer: Pomodoro, Study Planner and Deep Work Sessions for Students",
      state: "requested",
      firstDate: "2026-08-01",
      lastDate: "2026-10-12",
    },
    ...STORE_CONNECTION_ACTIVE.apps.slice(1),
    {
      appId: "app-3",
      name: "Sleep Sounds",
      state: "stopped",
      firstDate: "2025-03-01",
      lastDate: "2026-02-01",
    },
  ],
};

export const STORE_CONNECTION_NO_APPS: StoreConnectionItem = {
  ...STORE_CONNECTION_ACTIVE,
  apps: [],
};

const CONNECTIONS: Record<string, StoreConnectionItem> = {
  longName: STORE_CONNECTION_LONG_NAME,
  noApps: STORE_CONNECTION_NO_APPS,
  active: STORE_CONNECTION_ACTIVE,
  rejected: STORE_CONNECTION_REJECTED,
  agreement: STORE_CONNECTION_AGREEMENT,
  readOnly: STORE_CONNECTION_READ_ONLY,
};

export function storeConnectionOf(
  value: string | undefined,
): StoreConnectionItem | null {
  return value ? (CONNECTIONS[value] ?? null) : null;
}

export function storeConnectionState(
  value: string | undefined,
  off: boolean,
  play: string | undefined,
  googleSignIn: boolean,
): StoreConnectionState {
  if (off) return { available: false, connections: [] };
  const connection = storeConnectionOf(value);
  const playConnection = play ? PLAY_CONNECTIONS[play] : undefined;
  return {
    available: true,
    googleSignIn,
    connections: [
      ...(connection ? [connection] : []),
      ...(playConnection ? [playConnection] : []),
    ],
  };
}

export const withReplyAccess = (
  state: StoreConnectionState,
  replyAccess: string | undefined,
): StoreConnectionState =>
  replyAccess === "forbidden"
    ? {
        ...state,
        connections: state.connections.map((item) => ({
          ...item,
          replyAccess,
        })),
      }
    : state;

export const playConnectionCookie = (value: string | null): string =>
  value === null
    ? `${PLAY_CONNECTION_COOKIE}=; Path=/; Max-Age=0`
    : `${PLAY_CONNECTION_COOKIE}=${value}; Path=/`;

export const storeConnectionCookie = (value: string | null): string =>
  value === null
    ? `${STORE_CONNECTION_COOKIE}=; Path=/; Max-Age=0`
    : `${STORE_CONNECTION_COOKIE}=${value}; Path=/`;

export const KEYWORD_FIELD_IMPORT_COOKIE = "e2e_keyword_field_import";

const followedIds = (value: string | undefined): string[] =>
  value ? value.split(".").filter((id) => id.length > 0) : [];

export const withKeywordFieldImport = (
  state: StoreConnectionState,
  value: string | undefined,
): StoreConnectionState => {
  const followed = followedIds(value);
  return {
    ...state,
    connections: state.connections.map((item) =>
      item.store === "APP_STORE"
        ? {
            ...item,
            apps: item.apps.map((app) => ({
              ...app,
              followsKeywordFields: followed.includes(app.appId),
            })),
          }
        : item,
    ),
  };
};

export function keywordFieldBulkImport(
  connection: StoreConnectionItem,
  appIds: string[],
  value: string | undefined,
): { result: KeywordFieldBulkImportResult; cookie: string } {
  const followed = followedIds(value);
  const known = new Set(connection.apps.map((app) => app.appId));
  const result: KeywordFieldBulkImportResult = { started: [], skipped: [] };
  for (const appId of appIds) {
    if (!known.has(appId)) {
      result.skipped.push({ appId, reason: "notEligible" });
    } else if (followed.includes(appId)) {
      result.skipped.push({ appId, reason: "following" });
    } else {
      result.started.push(appId);
    }
  }
  const next = [...followed, ...result.started].join(".");
  return {
    result,
    cookie: `${KEYWORD_FIELD_IMPORT_COOKIE}=${next}; Path=/`,
  };
}
