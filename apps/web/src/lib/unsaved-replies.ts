export interface TypedReply {
  text: string;
  base: string;
}

const unsaved = new Map<string, TypedReply>();

export const unsavedReply = (reviewId: string): TypedReply | null =>
  unsaved.get(reviewId) ?? null;

export const keepUnsavedReply = (reviewId: string, typed: TypedReply): void =>
  void unsaved.set(reviewId, typed);

export const forgetUnsavedReply = (reviewId: string): void =>
  void unsaved.delete(reviewId);
