import type { ApiTokenScope, Locale } from '@asobeast/shared';
import type { User, Workspace } from '@prisma/client';

export interface SessionClaims {
  sub: string;
  sv: number;
  jti: string;
}

export type AccountUser = User & { workspace: Workspace };

export interface SignUpOrigin {
  locale: Locale | null;
  detectedTimeZone: string | null;
}

export type AuthCredential = 'session' | 'token';

export interface ResolvedToken {
  user: AccountUser;
  scope: ApiTokenScope;
}

export type AuthenticatedRequest = {
  user?: AccountUser;
  credential?: AuthCredential;
  tokenScope?: ApiTokenScope;
  sessionId?: string;
};
