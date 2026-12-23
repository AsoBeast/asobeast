"use client";

import { useId, useState, type FormEvent } from "react";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { CheckCircle2, Lock, TriangleAlert } from "lucide-react";
import type {
  AiProvider,
  AiSettingsState,
  AiSettingsTestResult,
} from "@asobeast/shared";
import { LocalTime } from "@/components/layout/LocalTime";
import { PANEL_HEADER } from "@/components/layout/panel-classes";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ApiError,
  testAdminAiSettings,
  updateAdminAiSettings,
} from "@/lib/api";
import {
  adminAiSettingsOptions,
  adminKeys,
  aiStatusOptions,
} from "@/lib/queries";

const PROVIDER_LABELS: Record<AiProvider, string> = {
  openai: "OpenAI",
  compatible: "OpenAI-compatible",
};

const OPENAI_DOMAIN = "openai.com";

function providerForBaseUrl(
  baseUrl: string,
  fallback: AiProvider,
): AiProvider {
  const trimmed = baseUrl.trim();
  if (!trimmed) return "openai";
  const parsed = URL.parse(trimmed);
  if (!parsed) return fallback;
  const host = parsed.hostname;
  return host === OPENAI_DOMAIN || host.endsWith(`.${OPENAI_DOMAIN}`)
    ? "openai"
    : "compatible";
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

function AiSettingsNotices({
  lockedByEnv,
  encryptionAvailable,
}: {
  lockedByEnv: boolean;
  encryptionAvailable: boolean;
}) {
  if (lockedByEnv) {
    return (
      <Alert>
        <Lock aria-hidden="true" />
        <AlertTitle>
          <span>Locked by environment variables</span>
        </AlertTitle>
        <AlertDescription>
          <span>
            One or more of OPENAI_API_KEY, OPENAI_BASE_URL, or AI_MODEL is set
            in the environment, so all three fields are locked here.
          </span>
        </AlertDescription>
      </Alert>
    );
  }
  if (!encryptionAvailable) {
    return (
      <Alert>
        <TriangleAlert aria-hidden="true" />
        <AlertTitle>
          <span>Encryption key required</span>
        </AlertTitle>
        <AlertDescription>
          <span>
            Set STORE_CONNECT_ENCRYPTION_KEY on the API to seal and save an AI
            API key from the web UI.
          </span>
        </AlertDescription>
      </Alert>
    );
  }
  return null;
}

function AiTestResultAlert({ result }: { result: AiSettingsTestResult }) {
  const providerName = result.provider
    ? PROVIDER_LABELS[result.provider]
    : "the provider";
  const modelName = result.model ?? "the configured model";
  const message = result.ok
    ? `Answered by ${providerName} using ${modelName}.`
    : (result.error ?? "AI connection test failed.");

  return (
    <Alert variant={result.ok ? "default" : "destructive"}>
      {result.ok ? (
        <CheckCircle2 aria-hidden="true" />
      ) : (
        <TriangleAlert aria-hidden="true" />
      )}
      <AlertTitle>
        <span>
          {result.ok ? "Connection succeeded" : "Connection test failed"}
        </span>
      </AlertTitle>
      <AlertDescription>
        <span>{message}</span>
      </AlertDescription>
    </Alert>
  );
}

function AiSettingsActions({
  readOnly,
  saving,
  testing,
  apiKeySet,
  updatedAt,
  onTest,
  onClearKey,
}: {
  readOnly: boolean;
  saving: boolean;
  testing: boolean;
  apiKeySet: boolean;
  updatedAt: string | null;
  onTest: () => void;
  onClearKey: () => void;
}) {
  return (
    <CardFooter className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          disabled={readOnly}
          aria-disabled={saving || undefined}
        >
          <span>{saving ? "Saving..." : "Save settings"}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          aria-disabled={testing || undefined}
          onClick={onTest}
        >
          <span>{testing ? "Testing..." : "Test connection"}</span>
        </Button>
        {apiKeySet && !readOnly ? (
          <Button
            type="button"
            variant="outline"
            aria-disabled={saving || undefined}
            onClick={onClearKey}
          >
            <span>Clear key</span>
          </Button>
        ) : null}
      </div>
      {updatedAt ? (
        <span className="text-xs text-muted-foreground">
          <span>Updated </span>
          <LocalTime value={updatedAt} />
        </span>
      ) : null}
    </CardFooter>
  );
}

function AiSettingsHeader({
  configured,
  provider,
}: {
  configured: boolean;
  provider: AiProvider;
}) {
  return (
    <CardHeader className={PANEL_HEADER}>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle asChild>
            <h2>
              <span>AI provider</span>
            </h2>
          </CardTitle>
          <Badge variant={configured ? "default" : "outline"}>
            <span>{configured ? "Configured" : "Not configured"}</span>
          </Badge>
          <Badge variant="outline">
            <span>{PROVIDER_LABELS[provider]}</span>
          </Badge>
        </div>
        <CardDescription>
          <span>
            Configure the instance-wide AI provider without restarting the API.
            Testing never spends a workspace&apos;s monthly allowance.
          </span>
        </CardDescription>
      </div>
    </CardHeader>
  );
}

function AiSettingsFields({
  apiKey,
  baseUrl,
  model,
  apiKeySet,
  readOnly,
  willClearKey,
  onApiKeyChange,
  onBaseUrlChange,
  onModelChange,
}: {
  apiKey: string;
  baseUrl: string;
  model: string;
  apiKeySet: boolean;
  readOnly: boolean;
  willClearKey: boolean;
  onApiKeyChange: (value: string) => void;
  onBaseUrlChange: (value: string) => void;
  onModelChange: (value: string) => void;
}) {
  const apiKeyId = useId();
  const baseUrlId = useId();
  const modelId = useId();
  const apiKeyHelpId = useId();
  const baseUrlHelpId = useId();

  return (
    <>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={apiKeyId}>
            <span>API key</span>
          </Label>
          <span className="text-xs text-muted-foreground">
            {apiKeySet ? "Key saved" : "Not set"}
          </span>
        </div>
        <Input
          id={apiKeyId}
          type="password"
          autoComplete="new-password"
          value={apiKey}
          onChange={(event) => onApiKeyChange(event.target.value)}
          placeholder={apiKeySet ? "Enter a new key to replace" : "sk-..."}
          disabled={readOnly}
          aria-describedby={apiKeyHelpId}
        />
        <p id={apiKeyHelpId} className="text-xs text-muted-foreground">
          <span>
            Stored encrypted at rest and never shown again after saving.
          </span>
        </p>
        {willClearKey ? (
          <p role="status" className="text-xs text-foreground">
            <span>
              Changing the base URL clears the stored API key unless you enter a
              new key above.
            </span>
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor={baseUrlId}>
          <span>Base URL</span>
        </Label>
        <Input
          id={baseUrlId}
          type="url"
          value={baseUrl}
          onChange={(event) => onBaseUrlChange(event.target.value)}
          placeholder="https://api.openai.com/v1"
          disabled={readOnly}
          aria-describedby={baseUrlHelpId}
        />
        <p id={baseUrlHelpId} className="text-xs text-muted-foreground">
          <span>
            Leave empty for OpenAI. Local servers like http://localhost:11434/v1
            and http://host.docker.internal:11434/v1 are allowed.
          </span>
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor={modelId}>
          <span>Model</span>
        </Label>
        <Input
          id={modelId}
          type="text"
          value={model}
          onChange={(event) => onModelChange(event.target.value)}
          placeholder="gpt-5.6-luna"
          disabled={readOnly}
        />
      </div>
    </>
  );
}

export function AdminAiSettings() {
  const { data } = useSuspenseQuery(adminAiSettingsOptions);
  const queryClient = useQueryClient();

  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(data.baseUrl ?? "");
  const [model, setModel] = useState(data.model ?? "");
  const [testResult, setTestResult] = useState<AiSettingsTestResult | null>(
    null,
  );
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const readOnly = data.lockedByEnv || !data.encryptionAvailable;
  const normalizedBaseUrl = baseUrl.trim() || null;
  const willClearKey =
    !readOnly &&
    data.apiKeySet &&
    normalizedBaseUrl !== (data.baseUrl ?? null) &&
    apiKey.trim().length === 0;
  const effectiveProvider = providerForBaseUrl(baseUrl, data.provider);

  const applySaved = (saved: AiSettingsState, notice: string) => {
    queryClient.setQueryData(adminKeys.ai(), saved);
    void queryClient.invalidateQueries({ queryKey: aiStatusOptions.queryKey });
    setApiKey("");
    setBaseUrl(saved.baseUrl ?? "");
    setModel(saved.model ?? "");
    setSaveError(null);
    setSaveNotice(notice);
    setTestResult(null);
  };

  const saveMutation = useMutation({
    mutationFn: updateAdminAiSettings,
    onSuccess: (saved) => applySaved(saved, "AI settings saved."),
    onError: (error) => {
      setSaveNotice(null);
      setSaveError(errorMessage(error, "Could not save AI settings."));
    },
  });

  const clearKeyMutation = useMutation({
    mutationFn: () => updateAdminAiSettings({ apiKey: null }),
    onSuccess: (saved) => applySaved(saved, "Stored API key cleared."),
    onError: (error) => {
      setSaveNotice(null);
      setSaveError(errorMessage(error, "Could not clear the stored API key."));
    },
  });

  const testMutation = useMutation({
    mutationFn: testAdminAiSettings,
    onSuccess: (result) => setTestResult(result),
    onError: (error) =>
      setTestResult({
        ok: false,
        provider: null,
        model: null,
        error: errorMessage(error, "AI connection test failed."),
      }),
  });

  const saving = saveMutation.isPending || clearKeyMutation.isPending;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (readOnly || saving) return;
    setSaveNotice(null);
    setSaveError(null);
    const trimmedKey = apiKey.trim();
    saveMutation.mutate({
      provider: effectiveProvider,
      baseUrl: normalizedBaseUrl,
      model: model.trim() || null,
      ...(trimmedKey.length > 0 ? { apiKey: trimmedKey } : {}),
    });
  };

  const handleClearKey = () => {
    if (readOnly || saving || !data.apiKeySet) return;
    setSaveNotice(null);
    setSaveError(null);
    clearKeyMutation.mutate();
  };

  const handleTest = () => {
    if (testMutation.isPending) return;
    setTestResult(null);
    testMutation.mutate();
  };

  return (
    <Card className="max-w-2xl">
      <AiSettingsHeader
        configured={data.configured}
        provider={effectiveProvider}
      />
      <form onSubmit={handleSubmit}>
        <CardContent className="flex flex-col gap-5">
          <AiSettingsNotices
            lockedByEnv={data.lockedByEnv}
            encryptionAvailable={data.encryptionAvailable}
          />
          <AiSettingsFields
            apiKey={apiKey}
            baseUrl={baseUrl}
            model={model}
            apiKeySet={data.apiKeySet}
            readOnly={readOnly}
            willClearKey={willClearKey}
            onApiKeyChange={setApiKey}
            onBaseUrlChange={setBaseUrl}
            onModelChange={setModel}
          />
          {saveError ? (
            <Alert variant="destructive">
              <TriangleAlert aria-hidden="true" />
              <AlertDescription>
                <span>{saveError}</span>
              </AlertDescription>
            </Alert>
          ) : null}
          {saveNotice ? (
            <p role="status" className="text-sm text-foreground">
              <span>{saveNotice}</span>
            </p>
          ) : null}
          {testResult ? <AiTestResultAlert result={testResult} /> : null}
        </CardContent>
        <AiSettingsActions
          readOnly={readOnly}
          saving={saving}
          testing={testMutation.isPending}
          apiKeySet={data.apiKeySet}
          updatedAt={data.updatedAt}
          onTest={handleTest}
          onClearKey={handleClearKey}
        />
      </form>
    </Card>
  );
}
