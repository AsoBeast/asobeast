export interface AppMarkets {
  id: string;
  markets: string[];
}

export interface SecondMarket {
  app: string;
  opened: string;
  next: string;
}

export function appWithSecondMarket(apps: readonly AppMarkets[]): SecondMarket {
  for (const { id, markets } of apps) {
    const [opened, next] = markets;
    if (next !== undefined) return { app: id, opened, next };
  }
  throw new Error("no operator app tracks keywords in a second market");
}
