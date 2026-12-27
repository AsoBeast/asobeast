"use client";

import { useId, useRef, useState, type FormEvent, type RefObject } from "react";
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
  UpdateAiSettingsRequest,
} from "@asobeast/shared";
import { LocalTime } from "@/components/layout/LocalTime";
import { PANEL_HEADER } from "@/components/layout/panel-classes";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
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

function providerForBaseUrl(baseUrl: string, fallback: AiProvider): AiProvider {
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
  clearKeyRef,
  onTest,
  onClearKey,
}: {
  readOnly: boolean;
  saving: boolean;
  testing: boolean;
  apiKeySet: boolean;
  updatedAt: string | null;
  clearKeyRef: RefObject<HTMLButtonElement | null>;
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
            ref={clearKeyRef}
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
        <span className="text-caption text-muted-foreground">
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
      <div className="flex min-w-0 flex-wrap items-center gap-2">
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
    </CardHeader>
  );
}

function AiSettingsFields({
  apiKey,
  apiKeyRef,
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
  apiKeyRef: RefObject<HTMLInputElement | null>;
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
          <span className="text-caption text-muted-foreground">
            {apiKeySet ? "Key saved" : "Not set"}
          </span>
        </div>
        <Input
          ref={apiKeyRef}
          id={apiKeyId}
          type="password"
          autoComplete="new-password"
          value={apiKey}
          onChange={(event) => onApiKeyChange(event.target.value)}
          placeholder={apiKeySet ? "Enter a new key to replace" : "sk-..."}
          disabled={readOnly}
          aria-describedby={apiKeyHelpId}
        />
        <p id={apiKeyHelpId} className="text-caption text-muted-foreground">
          <span>
            Stored encrypted at rest and never shown again after saving.
          </span>
        </p>
        {willClearKey ? (
          <p role="status" className="text-caption text-foreground">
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
        <p id={baseUrlHelpId} className="text-caption text-muted-foreground">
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

interface SentSnapshot {
  apiKey: string;
  baseUrl: string;
  model: string;
}

interface ClearKeySnapshot {
  baseUrl: string;
  model: string;
  baseUrlDirty: boolean;
  modelDirty: boolean;
}

export function AdminAiSettings() {
  const { data } = useSuspenseQuery(adminAiSettingsOptions);
  const queryClient = useQueryClient();

  const apiKeyRef = useRef<HTMLInputElement>(null);
  const clearKeyRef = useRef<HTMLButtonElement>(null);
  const testGeneration = useRef(0);
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(data.baseUrl ?? "");
  const [model, setModel] = useState(data.model ?? "");
  const [testResult, setTestResult] = useState<AiSettingsTestResult | null>(
    null,
  );
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const readOnly = data.lockedByEnv || !data.encryptionAvailable;
  const savedBaseUrl = data.baseUrl ?? null;
  const savedModel = data.model ?? null;
  const normalizedBaseUrl = baseUrl.trim() || null;
  const normalizedModel = model.trim() || null;
  const baseUrlChanged = normalizedBaseUrl !== savedBaseUrl;
  const modelChanged = normalizedModel !== savedModel;
  const willClearKey =
    !readOnly && data.apiKeySet && baseUrlChanged && apiKey.trim().length === 0;
  const effectiveProvider = providerForBaseUrl(baseUrl, data.provider);

  const invalidateTest = () => {
    testGeneration.current += 1;
    setTestResult(null);
  };

  const applySaved = (
    saved: AiSettingsState,
    notice: string,
    sent: SentSnapshot,
  ) => {
    queryClient.setQueryData(adminKeys.ai(), saved);
    void queryClient.invalidateQueries({ queryKey: aiStatusOptions.queryKey });
    setApiKey((current) => (current === sent.apiKey ? "" : current));
    setBaseUrl((current) =>
      current === sent.baseUrl ? (saved.baseUrl ?? "") : current,
    );
    setModel((current) =>
      current === sent.model ? (saved.model ?? "") : current,
    );
    setSaveError(null);
    setSaveNotice(notice);
    invalidateTest();
  };

  const saveMutation = useMutation({
    mutationFn: ({
      payload,
    }: {
      payload: UpdateAiSettingsRequest;
      sent: SentSnapshot;
    }) => updateAdminAiSettings(payload),
    onSuccess: (saved, { sent }) =>
      applySaved(saved, "AI settings saved.", sent),
    onError: (error) => {
      setSaveNotice(null);
      setSaveError(errorMessage(error, "Could not save AI settings."));
    },
  });

  const clearKeyMutation = useMutation<
    AiSettingsState,
    unknown,
    ClearKeySnapshot
  >({
    mutationFn: () => updateAdminAiSettings({ apiKey: null }),
    onSuccess: (saved, sent) => {
      const shouldRestoreFocus = document.activeElement === clearKeyRef.current;
      queryClient.setQueryData(adminKeys.ai(), saved);
      void queryClient.invalidateQueries({
        queryKey: aiStatusOptions.queryKey,
      });
      const nextBaseUrl = saved.baseUrl ?? "";
      const baseUrlChangedOnServer =
        !sent.baseUrlDirty && nextBaseUrl !== sent.baseUrl;
      const hadKeyDraft = (apiKeyRef.current?.value ?? "").length > 0;
      setBaseUrl((current) =>
        !sent.baseUrlDirty && current === sent.baseUrl ? nextBaseUrl : current,
      );
      if (baseUrlChangedOnServer) setApiKey("");
      setModel((current) =>
        !sent.modelDirty && current === sent.model
          ? (saved.model ?? "")
          : current,
      );
      setSaveError(null);
      setSaveNotice(
        baseUrlChangedOnServer && hadKeyDraft
          ? "Stored API key cleared. The base URL changed on the server, so the API key draft was cleared."
          : "Stored API key cleared.",
      );
      invalidateTest();
      if (shouldRestoreFocus) apiKeyRef.current?.focus();
    },
    onError: (error) => {
      setSaveNotice(null);
      setSaveError(errorMessage(error, "Could not clear the stored API key."));
    },
  });

  const testMutation = useMutation({
    mutationFn: async (generation: number) => {
      const result = await testAdminAiSettings();
      return { generation, result };
    },
    onSuccess: ({ generation, result }) => {
      if (generation === testGeneration.current) setTestResult(result);
    },
    onError: (error, generation) => {
      if (generation !== testGeneration.current) return;
      setTestResult({
        ok: false,
        provider: null,
        model: null,
        error: errorMessage(error, "AI connection test failed."),
      });
    },
  });

  const saving = saveMutation.isPending || clearKeyMutation.isPending;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (readOnly || saving) return;
    setSaveNotice(null);
    setSaveError(null);
    const trimmedKey = apiKey.trim();
    const includeBaseUrl = baseUrlChanged || trimmedKey.length > 0;
    const payload: UpdateAiSettingsRequest = {
      ...(includeBaseUrl
        ? { provider: effectiveProvider, baseUrl: normalizedBaseUrl }
        : {}),
      ...(modelChanged ? { model: normalizedModel } : {}),
      ...(trimmedKey.length > 0 ? { apiKey: trimmedKey } : {}),
    };
    saveMutation.mutate({ payload, sent: { apiKey, baseUrl, model } });
  };

  const handleClearKey = () => {
    if (readOnly || saving || !data.apiKeySet) return;
    setSaveNotice(null);
    setSaveError(null);
    clearKeyMutation.mutate({
      baseUrl,
      model,
      baseUrlDirty: baseUrlChanged,
      modelDirty: modelChanged,
    });
  };

  const handleTest = () => {
    if (testMutation.isPending) return;
    invalidateTest();
    testMutation.mutate(testGeneration.current);
  };

  return (
    <Card className="max-w-2xl">
      <AiSettingsHeader
        configured={data.configured}
        provider={effectiveProvider}
      />
      <form onSubmit={handleSubmit}>
        <CardContent className="flex flex-col gap-4">
          <p className="text-caption text-muted-foreground">
            <span>
              Configure the instance-wide AI provider without restarting the
              API. Testing never spends a workspace&apos;s monthly allowance.
            </span>
          </p>
          <AiSettingsNotices
            lockedByEnv={data.lockedByEnv}
            encryptionAvailable={data.encryptionAvailable}
          />
          <AiSettingsFields
            apiKey={apiKey}
            apiKeyRef={apiKeyRef}
            baseUrl={baseUrl}
            model={model}
            apiKeySet={data.apiKeySet}
            readOnly={readOnly}
            willClearKey={willClearKey}
            onApiKeyChange={(value) => {
              setApiKey(value);
              setSaveError(null);
              invalidateTest();
            }}
            onBaseUrlChange={(value) => {
              setBaseUrl(value);
              setSaveError(null);
              invalidateTest();
            }}
            onModelChange={(value) => {
              setModel(value);
              setSaveError(null);
              invalidateTest();
            }}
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
            <p role="status" className="text-dense text-foreground">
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
          clearKeyRef={clearKeyRef}
          onTest={handleTest}
          onClearKey={handleClearKey}
        />
      </form>
    </Card>
  );
}
