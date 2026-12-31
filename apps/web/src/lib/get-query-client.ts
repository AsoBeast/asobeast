import {
  defaultShouldDehydrateQuery,
  isServer,
  MutationCache,
  QueryCache,
  QueryClient,
  type Query,
} from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { authMeKey } from "@/lib/queries";
import { missedItsTurn, retryDelayFor, shouldRetry } from "@/lib/query-retry";

const FORBIDDEN = 403;

function refusedByAccountState(error: Error): boolean {
  return error instanceof ApiError && error.envelope.statusCode === FORBIDDEN;
}

const neverAskedFor = (query: Query<unknown, unknown>) =>
  query.options.queryFn === undefined;

function makeQueryClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (neverAskedFor(query) && missedItsTurn(error)) {
          client.getQueryCache().remove(query);
        }
      },
    }),
    mutationCache: new MutationCache({
      onError: (error) => {
        if (refusedByAccountState(error)) {
          void client.invalidateQueries({ queryKey: authMeKey });
        }
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30 * 1000,
        refetchOnWindowFocus: false,
        retry: isServer ? 0 : shouldRetry,
        retryDelay: retryDelayFor,
      },
      mutations: {
        networkMode: "always",
      },
      dehydrate: {
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) ||
          query.state.status === "pending",
        shouldRedactErrors: () => false,
      },
    },
  });
  return client;
}

let browserQueryClient: QueryClient | undefined;

export function getQueryClient(): QueryClient {
  if (isServer) return makeQueryClient();
  browserQueryClient ??= makeQueryClient();
  return browserQueryClient;
}
