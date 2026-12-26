import { writeFile } from "node:fs/promises";
import type { AppListItem, KeywordCountrySummary } from "@asobeast/shared";
import {
  request,
  type APIRequestContext,
  type FullConfig,
} from "@playwright/test";
import {
  benchPassword,
  operatorAppName,
  PAGE_IDS_FILE,
  type PageIds,
  PERSONAS,
  type Persona,
  personaEmail,
  personaState,
} from "./personas.mts";
import { type AppMarkets, appWithSecondMarket } from "./second-market.mts";

async function signIn(
  baseURL: string | undefined,
  persona: Persona,
): Promise<APIRequestContext> {
  const context = await request.newContext({ baseURL });
  const login = await context.post("/api/backend/auth/login", {
    data: { email: personaEmail(persona), password: benchPassword() },
  });
  if (login.status() !== 200) {
    throw new Error(
      `bench login failed for ${persona}: ${login.status()}; seed the dataset first`,
    );
  }
  await context.storageState({ path: personaState(persona) });
  return context;
}

function appIdNamed(apps: AppListItem[], name: string): string {
  const app = apps.find((candidate) => candidate.name === name);
  if (!app) throw new Error(`the bench api lists no app named ${name}`);
  return app.id;
}

async function readMarkets(
  context: APIRequestContext,
  id: string,
): Promise<AppMarkets> {
  const answer = await context.get(`/api/backend/apps/${id}/keyword-countries`);
  if (!answer.ok()) {
    throw new Error(`the markets of ${id} answered ${answer.status()}`);
  }
  const markets = (await answer.json()) as KeywordCountrySummary[];
  return { id, markets: markets.map(({ country }) => country) };
}

async function readPageIds(context: APIRequestContext): Promise<PageIds> {
  const answer = await context.get("/api/backend/apps");
  if (!answer.ok()) {
    throw new Error(`the operator's app list answered ${answer.status()}`);
  }
  const apps = (await answer.json()) as AppListItem[];
  const operatorApp = appIdNamed(apps, operatorAppName("APP_STORE"));
  const operatorPlayApp = appIdNamed(apps, operatorAppName("GOOGLE_PLAY"));
  const markets = await Promise.all(
    [operatorApp, operatorPlayApp].map((id) => readMarkets(context, id)),
  );
  return {
    operatorApp,
    operatorPlayApp,
    secondMarket: appWithSecondMarket(markets),
  };
}

export default async function globalSetup(config: FullConfig): Promise<void> {
  const baseURL = config.projects[0].use.baseURL;
  for (const persona of PERSONAS) {
    const context = await signIn(baseURL, persona);
    if (persona === "operator") {
      await writeFile(
        PAGE_IDS_FILE,
        JSON.stringify(await readPageIds(context)),
      );
    }
    await context.dispose();
  }
}
