import {
  INTEGRATIONS_PATH,
  PLAY_REPLIES_NEED_CONSENT,
  type Store,
  type StoreConnectionApp,
  type StoreConnectionItem,
  type StoreReplyAccess,
  type StoreReportState,
} from "@asobeast/shared";
import { formatDay, formatMomentDate } from "./format";
import { momentPart, type Phrase } from "./moment-phrase";

export const STORE_CONNECTIONS_SECTION_ID = "store-connections";
export const STORE_CONNECTIONS_PATH = `${INTEGRATIONS_PATH}#${STORE_CONNECTIONS_SECTION_ID}`;
export const INTEGRATIONS_GUIDE =
  "https://docs.asobeast.com/integrations/overview";
export const STORE_CONNECT_SETTING_GUIDE =
  "https://docs.asobeast.com/configuration/reference#store-consoles";
export const CONNECT_GUIDES = {
  appStore:
    "https://docs.asobeast.com/integrations/app-store-connect#create-the-key",
  google:
    "https://docs.asobeast.com/integrations/google-play#sign-in-with-google",
  key: "https://docs.asobeast.com/integrations/google-play#use-a-service-account-key",
} as const;

export interface StatusLine {
  tone: "warning" | "muted";
  text: string;
}

export interface StoreConsoleCopy {
  name: string;
  guide: string;
  before: readonly [string, string, string];
  connectLabel: string;
  replaceLabel: string;
  empty: string;
  noApps: string;
  appsLabel: string;
  verified: string;
  refused: string;
  waiting: string;
  disconnect: string;
  states: Record<StoreReportState, string>;
  facts: (item: StoreConnectionItem, zone: string) => [string, string][];
}

const connectedOn = (
  item: StoreConnectionItem,
  zone: string,
): [string, string] => ["Connected", formatMomentDate(item.createdAt, zone)];

export const STORE_CONSOLES: Record<Store, StoreConsoleCopy> = {
  APP_STORE: {
    name: "App Store Connect",
    guide: "https://docs.asobeast.com/integrations/app-store-connect",
    before: [
      "You need the Account Holder or Admin role in App Store Connect to create a team key.",
      "It takes about five minutes, and Apple lets you download the key file only once.",
      "The first numbers appear one or two days after you connect.",
    ],
    connectLabel: "Connect App Store Connect",
    replaceLabel: "Replace key",
    empty:
      "No store connected. Connect App Store Connect to see impressions, product page views, Get taps and conversion by market, and to post review replies from the reviews page.",
    noApps: "Import an App Store app to read its numbers through this key.",
    appsLabel: "Apps this key reports",
    verified: "Key checked with Apple",
    refused:
      "App Store Connect refused this key. Verify it again, or connect a new key.",
    waiting:
      "Waiting for Apple's first report, usually within two days of connecting.",
    disconnect:
      "AsoBeast deletes the stored key and stops downloading reports. The numbers already stored are kept and appear again once you connect a key. Revoke the key in App Store Connect too if you no longer need it.",
    states: {
      requested: "Reporting",
      unmatched: "Not in this team",
      forbidden: "Needs an Admin key",
      stopped: "Stopped by Apple, verify to request again",
    },
    facts: (item, zone) => [
      ["Issuer ID", item.issuerId],
      ["Key ID", item.keyId],
      ["Fingerprint", item.keyFingerprint],
      connectedOn(item, zone),
    ],
  },
  GOOGLE_PLAY: {
    name: "Google Play Console",
    guide: "https://docs.asobeast.com/integrations/google-play",
    before: [
      "You need Owner or Admin access to the Play Console developer account.",
      "Copy the bucket id from Download reports in Play Console first.",
      "It takes about ten minutes, and Google can take up to two days to apply a new service account's access.",
    ],
    connectLabel: "Connect Google Play",
    replaceLabel: "Reconnect",
    empty:
      "Not connected. Connect the Google Play Console to see store listing visitors, acquisitions and conversion by market and installs per search term, and to post review replies from the reviews page.",
    noApps:
      "Import a Google Play app to read its numbers through this connection.",
    appsLabel: "Apps this connection reports",
    verified: "Access checked with Google",
    refused:
      "Google refused this connection. Check its access in Play Console, verify it again, or reconnect.",
    waiting:
      "Waiting for the first store performance file, which Google writes to the bucket once a day.",
    disconnect:
      "AsoBeast deletes the stored service account key or Google sign in and stops reading the bucket. The numbers already stored are kept and appear again once you reconnect. Delete the key in Google Cloud, or remove AsoBeast under Third party connections in your Google account, if you no longer need it.",
    states: {
      requested: "Reporting",
      unmatched: "No files in this bucket",
      forbidden: "No access to this app",
      stopped: "Stopped, verify to read again",
    },
    facts: (item, zone) =>
      item.credential === "googleAccount"
        ? [
            ["Google account", item.issuerId],
            ["Bucket", item.bucket ?? "—"],
            connectedOn(item, zone),
          ]
        : [
            ["Service account", item.issuerId],
            ["Key ID", item.keyId],
            ["Bucket", item.bucket ?? "—"],
            ["Fingerprint", item.keyFingerprint],
            connectedOn(item, zone),
          ],
  },
};

export interface ConnectionStatus {
  tone: StatusLine["tone"];
  text: Phrase;
}

export function connectionStatusLine(
  item: StoreConnectionItem,
): ConnectionStatus {
  const copy = STORE_CONSOLES[item.store];
  if (item.status === "rejected") {
    return { tone: "warning", text: [item.lastError ?? copy.refused] };
  }
  if (item.lastError) return { tone: "warning", text: [item.lastError] };
  if (!item.lastSyncedAt || item.apps.every((app) => app.lastDate === null)) {
    return { tone: "muted", text: [copy.waiting] };
  }
  return {
    tone: "muted",
    text: ["Last synced ", momentPart(item.lastSyncedAt)],
  };
}

export const verifiedLine = (
  item: StoreConnectionItem,
  zone: string,
): string | null =>
  item.verifiedAt
    ? `Verified ${formatMomentDate(item.verifiedAt, zone)}`
    : null;

const REPLY_ROLE_NEEDED: Record<Store, string> = {
  APP_STORE:
    "This App Store Connect key cannot respond to reviews. Connect a key with the Admin or Customer Support role.",
  GOOGLE_PLAY:
    "This service account cannot reply to reviews. Give it the Reply to reviews permission in Play Console.",
};

const GOOGLE_SIGN_IN_CANNOT_REPLY = `${PLAY_REPLIES_NEED_CONSENT} If you already allowed it, give your Google account the Reply to reviews permission in Play Console.`;

export function replyAccessLine(item: StoreConnectionItem): StatusLine {
  if (item.replyAccess === "forbidden") {
    return {
      tone: "warning",
      text:
        item.credential === "googleAccount"
          ? GOOGLE_SIGN_IN_CANNOT_REPLY
          : REPLY_ROLE_NEEDED[item.store],
    };
  }
  return {
    tone: "muted",
    text: item.replyAccess === "allowed" ? "Allowed" : "Not tried yet",
  };
}

const REVIEW_ACCESS: Record<StoreReplyAccess, string> = {
  allowed: "Read every day",
  unknown: "Not read yet",
  forbidden:
    "This key cannot read reviews. Connect a key with the Admin, App Manager, Customer Support, Developer or Marketing role.",
};

export function reviewAccessLine(item: StoreConnectionItem): StatusLine | null {
  if (item.store !== "APP_STORE" || item.status === "rejected") return null;
  return { tone: "muted", text: REVIEW_ACCESS[item.reviewAccess ?? "unknown"] };
}

export const needsAdminKey = (item: StoreConnectionItem): boolean =>
  item.store === "APP_STORE" &&
  item.status !== "rejected" &&
  item.apps.some((app) => app.state === "forbidden");

export function appStateLabel(
  state: StoreReportState | null,
  store: Store = "APP_STORE",
): string {
  return state ? STORE_CONSOLES[store].states[state] : "Waiting";
}

export function historyLine(app: StoreConnectionApp): string {
  if (!app.firstDate || !app.lastDate) return "No data yet";
  return `Data from ${formatDay(app.firstDate)} to ${formatDay(app.lastDate)}`;
}
