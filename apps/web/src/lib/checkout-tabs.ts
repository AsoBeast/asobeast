const CHECKOUT_CHANNEL = "asobeast-checkout";

export function announceCheckout(
  clientSecret: string,
  onReplaced: () => void,
): () => void {
  if (typeof BroadcastChannel === "undefined") return () => undefined;
  const channel = new BroadcastChannel(CHECKOUT_CHANNEL);
  channel.onmessage = ({ data }: MessageEvent<unknown>) => {
    if (data !== clientSecret) onReplaced();
  };
  channel.postMessage(clientSecret);
  return () => channel.close();
}
