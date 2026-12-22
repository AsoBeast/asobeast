import type { EntryStep } from '@asobeast/shared';
import { isEntitled, type WorkspaceEntitlement } from './entitlement';

export interface EntryCandidate {
  billing: boolean;
  verificationRequired: boolean;
  emailVerified: boolean;
  role: string;
  entitled: boolean;
  heldPlan: boolean;
}

export type SignUpStanding = Pick<
  EntryCandidate,
  'billing' | 'role' | 'entitled' | 'heldPlan'
>;

export interface HeldPlanSource {
  subscriptionId: string | null;
  trialStartedAt: Date | null;
  trialEndsAt: Date | null;
  planExpiresAt: Date | null;
}

export function heldPlanOf(workspace: HeldPlanSource): boolean {
  return (
    workspace.subscriptionId !== null ||
    workspace.trialStartedAt !== null ||
    workspace.trialEndsAt !== null ||
    workspace.planExpiresAt !== null
  );
}

export const NEVER_HELD_A_PLAN = {
  subscriptionId: null,
  trialStartedAt: null,
  trialEndsAt: null,
  planExpiresAt: null,
} satisfies Record<keyof HeldPlanSource, null>;

export function signUpStanding(
  billing: boolean,
  account: { role: string; workspace: WorkspaceEntitlement & HeldPlanSource },
  now: Date,
): SignUpStanding {
  return {
    billing,
    role: account.role,
    entitled: isEntitled(account.workspace, now),
    heldPlan: heldPlanOf(account.workspace),
  };
}

export function finishingSignUp(account: SignUpStanding): boolean {
  return (
    account.billing &&
    account.role === 'owner' &&
    !account.entitled &&
    !account.heldPlan
  );
}

export function entryStepOf(account: EntryCandidate): EntryStep | undefined {
  if (!finishingSignUp(account)) return undefined;
  if (account.verificationRequired && !account.emailVerified) {
    return 'confirm-email';
  }
  return 'choose-plan';
}
