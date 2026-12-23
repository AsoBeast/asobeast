import type { ReviewReplyItem } from "@asobeast/shared";

export interface TypedReply {
  text: string;
  base: string;
}

export interface PendingReplySave {
  text: string;
  saved: Promise<ReviewReplyItem>;
}

const unsaved = new Map<string, TypedReply>();
const pending = new Map<string, PendingReplySave>();
const listeners = new Set<() => void>();

const announce = () => listeners.forEach((listener) => listener());

export const unsavedReply = (reviewId: string): TypedReply | null =>
  unsaved.get(reviewId) ?? null;

export const keepUnsavedReply = (reviewId: string, typed: TypedReply): void =>
  void unsaved.set(reviewId, typed);

export function forgetUnsavedReply(reviewId: string, text?: string): void {
  if (text === undefined || unsaved.get(reviewId)?.text === text) {
    unsaved.delete(reviewId);
  }
}

export const pendingReplySave = (reviewId: string): PendingReplySave | null =>
  pending.get(reviewId) ?? null;

export function subscribeReplySaves(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function trackReplySave(reviewId: string, save: PendingReplySave): void {
  pending.set(reviewId, save);
  announce();
  const done = () => {
    if (pending.get(reviewId) !== save) return;
    pending.delete(reviewId);
    announce();
  };
  save.saved.then(({ text }) => {
    const typed = unsaved.get(reviewId);
    if (typed) unsaved.set(reviewId, { ...typed, base: text });
    done();
  }, done);
}
