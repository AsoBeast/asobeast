export const NO_STORE_REGISTRY = {
  get: () => {
    throw new Error('no store request may leave in this spec');
  },
};
