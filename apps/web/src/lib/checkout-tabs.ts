const CHECKOUT_CHANNEL = "asobeast-checkout";
const ANSWER_WAIT_MS = 300;

export interface OpenedCheckout {
  clientSecret: string;
  askedAt: number;
}

type TabMessage =
  ({ kind: "opened" } & OpenedCheckout) | { kind: "asked" } | { kind: "open" };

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
  { clientSecret, askedAt }: OpenedCheckout,
  onReplaced: () => void,
): () => void {
  const opened: TabMessage = { kind: "opened", clientSecret, askedAt };
  const channel = openChannel((message) => {
    if (message.kind === "asked") channel?.post({ kind: "open" });
    if (message.kind !== "opened" || message.clientSecret === clientSecret) {
      return;
    }
    if (message.askedAt < askedAt) channel?.post(opened);
    else onReplaced();
  });
  channel?.post(opened);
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
