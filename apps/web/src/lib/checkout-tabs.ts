const CHECKOUT_CHANNEL = "asobeast-checkout";
const ANSWER_WAIT_MS = 300;

type TabMessage =
  | { kind: "opened"; clientSecret: string }
  | { kind: "asked" }
  | { kind: "open" };

function openChannel(
  onMessage: (message: TabMessage) => void,
): { post: (message: TabMessage) => void; close: () => void } | null {
  if (typeof BroadcastChannel === "undefined") return null;
  const channel = new BroadcastChannel(CHECKOUT_CHANNEL);
  channel.onmessage = ({ data }: MessageEvent<TabMessage>) => onMessage(data);
  return {
    post: (message) => channel.postMessage(message),
    close: () => channel.close(),
  };
}

export function announceCheckout(
  clientSecret: string,
  onReplaced: () => void,
): () => void {
  const channel = openChannel((message) => {
    if (message.kind === "asked") channel?.post({ kind: "open" });
    if (message.kind === "opened" && message.clientSecret !== clientSecret) {
      onReplaced();
    }
  });
  channel?.post({ kind: "opened", clientSecret });
  return () => channel?.close();
}

export function checkoutOpenElsewhere(): Promise<boolean> {
  return new Promise((resolve) => {
    const answer = (open: boolean) => {
      channel?.close();
      resolve(open);
    };
    const channel = openChannel(({ kind }) => {
      if (kind === "open") answer(true);
    });
    if (!channel) {
      resolve(false);
      return;
    }
    channel.post({ kind: "asked" });
    setTimeout(() => answer(false), ANSWER_WAIT_MS);
  });
}
