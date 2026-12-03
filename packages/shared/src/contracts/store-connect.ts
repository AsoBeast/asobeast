import { INTEGRATIONS_PATH } from '../auth';
import type { Store } from '../index';

export const STORE_CONNECTION_STATUSES = ['active', 'rejected'] as const;
export type StoreConnectionStatus = (typeof STORE_CONNECTION_STATUSES)[number];

export const STORE_REPORT_ACCESS = ['unknown', 'admin', 'readOnly'] as const;
export type StoreReportAccess = (typeof STORE_REPORT_ACCESS)[number];

export const STORE_REPLY_ACCESS = ['unknown', 'allowed', 'forbidden'] as const;
export type StoreReplyAccess = (typeof STORE_REPLY_ACCESS)[number];

export const STORE_REPORT_STATES = [
  'requested',
  'unmatched',
  'forbidden',
  'stopped',
] as const;
export type StoreReportState = (typeof STORE_REPORT_STATES)[number];

export const STORE_CREDENTIAL_KINDS = ['key', 'googleAccount'] as const;
export type StoreCredentialKind = (typeof STORE_CREDENTIAL_KINDS)[number];

export const PLAY_SIGN_IN_PATH = `${INTEGRATIONS_PATH}/google-play`;

export const PLAY_REPLIES_NEED_CONSENT =
  'This Google sign in was not allowed to manage Play Console, so it cannot post replies. Sign in with Google again and allow it, or connect a service account key with the Reply to reviews permission.';

export interface StoreConnectionApp {
  appId: string;
  name: string | null;
  state: StoreReportState | null;
  firstDate: string | null;
  lastDate: string | null;
  followsKeywordFields?: boolean;
}

export interface StoreConnectionItem {
  store: Store;
  status: StoreConnectionStatus;
  reportAccess: StoreReportAccess;
  issuerId: string;
  keyId: string;
  keyFingerprint: string;
  createdAt: string;
  verifiedAt: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  apps: StoreConnectionApp[];
  bucket?: string | null;
  replyAccess?: StoreReplyAccess;
  credential?: StoreCredentialKind;
}

export interface StoreConnectionState {
  available: boolean;
  connections: StoreConnectionItem[];
  googleSignIn?: boolean;
}

export interface AppStoreConnectionRequest {
  store: 'APP_STORE';
  issuerId: string;
  keyId: string;
  privateKey: string;
}

export interface PlayConnectionRequest {
  store: 'GOOGLE_PLAY';
  serviceAccountJson: string;
  bucket: string;
}

export type StoreConnectionRequest =
  AppStoreConnectionRequest | PlayConnectionRequest;

export interface PlaySignInRequest {
  bucket: string;
}

export interface PlaySignInStart {
  url: string;
}

export interface PlaySignInCompletion {
  code: string;
  state: string;
}

export const STORE_CONNECTION_SYNC_OUTCOMES = ['queued', 'running'] as const;
export type StoreConnectionSyncOutcome =
  (typeof STORE_CONNECTION_SYNC_OUTCOMES)[number];

export interface StoreConnectionSyncResult {
  outcome: StoreConnectionSyncOutcome;
}

export const KEYWORD_FIELD_IMPORT_MAX_APPS = 200;

export const KEYWORD_FIELD_IMPORT_SKIPS = ['following', 'notEligible'] as const;
export type KeywordFieldImportSkip =
  (typeof KEYWORD_FIELD_IMPORT_SKIPS)[number];

export interface KeywordFieldBulkImportRequest {
  appIds: string[];
}

export interface KeywordFieldBulkImportSkipped {
  appId: string;
  reason: KeywordFieldImportSkip;
}

export interface KeywordFieldBulkImportResult {
  started: string[];
  skipped: KeywordFieldBulkImportSkipped[];
}
