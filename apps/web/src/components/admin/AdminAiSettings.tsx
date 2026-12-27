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
import {
  closeUnlessPending,
  ConfirmActionFooter,
} from "@/components/ConfirmActionFooter";
import { LocalTime } from "@/components/layout/LocalTime";
import { PANEL_HEADER } from "@/components/layout/panel-classes";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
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
  apiErrorMessage,
  testAdminAiSettings,
  updateAdminAiSettings,
} from "@/lib/api";
import { returnFocusTo, useCloseFocusHandoff } from "@/lib/focus-handoff";
import {
  adminAiSettingsOptions,
  adminKeys,
  aiStatusOptions,
} from "@/lib/queries";

const PROVIDER_LABELS: Record<AiProvider, string> = {
  openai: "OpenAI",
  compatible: "OpenAI-compatible",
};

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

function ClearKeyButton({
  disabled,
  apiKeyRef,
  onCleared,
}: {
  disabled: boolean;
  apiKeyRef: RefObject<HTMLInputElement | null>;
  onCleared: (saved: AiSettingsState) => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { handOff, onCloseAutoFocus } = useCloseFocusHandoff();

  const clearMutation = useMutation({
    mutationFn: () => updateAdminAiSettings({ apiKey: null }),
    onSuccess: (saved) => {
      setError(null);
      onCleared(saved);
    },
    onError: (err) => {
      setError(apiErrorMessage(err, "Could not clear the stored API key."));
    },
  });

  return (
    <AlertDialog
      open={open}
      onOpenChange={closeUnlessPending(clearMutation.isPending, (next) => {
        if (next) setError(null);
        setOpen(next);
      })}
    >
      <AlertDialogTrigger asChild>
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          aria-disabled={disabled || undefined}
          onClick={(event) => {
            if (disabled) event.preventDefault();
          }}
        >
          <span>Clear key</span>
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          onCloseAutoFocus(event);
          if (!event.defaultPrevented) returnFocusTo(triggerRef)(event);
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Clear stored API key?</AlertDialogTitle>
          <AlertDialogDescription>
            AI features stop working until a new key is saved or set in the
            environment.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error ? (
          <Alert variant="destructive">
            <TriangleAlert aria-hidden="true" />
            <AlertDescription>
              <span>{error}</span>
            </AlertDescription>
          </Alert>
        ) : null}
        <ConfirmActionFooter
          pending={clearMutation.isPending}
          label="Clear key"
          pendingLabel="Clearing…"
          onConfirm={() => {
            void clearMutation.mutateAsync().then(
              () => {
                handOff(apiKeyRef.current);
                setOpen(false);
              },
              () => undefined,
            );
          }}
        />
      </AlertDialogContent>
    </AlertDialog>
  );
}

function AiSettingsActions({
  readOnly,
  saving,
  testing,
  apiKeySet,
  updatedAt,
  apiKeyRef,
  onTest,
  onCleared,
}: {
  readOnly: boolean;
  saving: boolean;
  testing: boolean;
  apiKeySet: boolean;
  updatedAt: string | null;
  apiKeyRef: RefObject<HTMLInputElement | null>;
  onTest: () => void;
  onCleared: (saved: AiSettingsState) => void;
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
          <ClearKeyButton
            disabled={saving}
            apiKeyRef={apiKeyRef}
            onCleared={onCleared}
          />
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

interface SaveVariables {
  payload: UpdateAiSettingsRequest;
  apiKey: string;
  baseUrlDraft: string | null;
  modelDraft: string | null;
}

export function AdminAiSettings() {
  const { data } = useSuspenseQuery(adminAiSettingsOptions);
  const queryClient = useQueryClient();

  const apiKeyRef = useRef<HTMLInputElement>(null);
  const testGeneration = useRef(0);
  const [apiKey, setApiKey] = useState("");
  const [baseUrlDraft, setBaseUrlDraft] = useState<string | null>(null);
  const [modelDraft, setModelDraft] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<AiSettingsTestResult | null>(
    null,
  );
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const readOnly = data.lockedByEnv || !data.encryptionAvailable;
  const baseUrl = baseUrlDraft ?? data.baseUrl ?? "";
  const model = modelDraft ?? data.model ?? "";
  const savedBaseUrl = data.baseUrl ?? null;
  const savedModel = data.model ?? null;
  const normalizedBaseUrl = baseUrl.trim() || null;
  const normalizedModel = model.trim() || null;
  const baseUrlChanged = normalizedBaseUrl !== savedBaseUrl;
  const modelChanged = normalizedModel !== savedModel;
  const willClearKey =
    !readOnly && data.apiKeySet && baseUrlChanged && apiKey.trim().length === 0;

  const invalidateTest = () => {
    testGeneration.current += 1;
    setTestResult(null);
  };

  const saveMutation = useMutation({
    mutationFn: ({ payload }: SaveVariables) => updateAdminAiSettings(payload),
    onSuccess: (saved, sent) => {
      queryClient.setQueryData(adminKeys.ai(), saved);
      void queryClient.invalidateQueries({
        queryKey: aiStatusOptions.queryKey,
      });
      setApiKey((current) => (current === sent.apiKey ? "" : current));
      setBaseUrlDraft((current) =>
        current === sent.baseUrlDraft ? null : current,
      );
      setModelDraft((current) =>
        current === sent.modelDraft ? null : current,
      );
      setSaveError(null);
      setSaveNotice("AI settings saved.");
      invalidateTest();
    },
    onError: (error) => {
      setSaveNotice(null);
      setSaveError(apiErrorMessage(error, "Could not save AI settings."));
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
        error: apiErrorMessage(error, "AI connection test failed."),
      });
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (readOnly || saveMutation.isPending) return;
    setSaveNotice(null);
    setSaveError(null);
    const trimmedKey = apiKey.trim();
    const includeBaseUrl =
      baseUrlDraft !== null && (baseUrlChanged || trimmedKey.length > 0);
    const payload: UpdateAiSettingsRequest = {
      ...(includeBaseUrl ? { baseUrl: normalizedBaseUrl } : {}),
      ...(modelChanged ? { model: normalizedModel } : {}),
      ...(trimmedKey.length > 0 ? { apiKey: trimmedKey } : {}),
    };
    saveMutation.mutate({ payload, apiKey, baseUrlDraft, modelDraft });
  };

  const handleCleared = (saved: AiSettingsState) => {
    queryClient.setQueryData(adminKeys.ai(), saved);
    void queryClient.invalidateQueries({ queryKey: aiStatusOptions.queryKey });
    setSaveError(null);
    setSaveNotice("Stored API key cleared.");
    invalidateTest();
  };

  const handleTest = () => {
    if (testMutation.isPending) return;
    invalidateTest();
    testMutation.mutate(testGeneration.current);
  };

  return (
    <Card className="max-w-2xl">
      <AiSettingsHeader configured={data.configured} provider={data.provider} />
      <form onSubmit={handleSubmit}>
        <CardContent className="flex flex-col gap-4">
          <p className="text-caption text-muted-foreground">
            <span>
              Configure the instance-wide AI provider without restarting the
              API. Test connection checks the saved settings and never spends a
              workspace&apos;s monthly allowance.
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
              if (value.length > 0 && baseUrlDraft === null) {
                setBaseUrlDraft(data.baseUrl ?? "");
              }
              setSaveError(null);
              invalidateTest();
            }}
            onBaseUrlChange={(value) => {
              setBaseUrlDraft(value);
              setSaveError(null);
              invalidateTest();
            }}
            onModelChange={(value) => {
              setModelDraft(value);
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
          saving={saveMutation.isPending}
          testing={testMutation.isPending}
          apiKeySet={data.apiKeySet}
          updatedAt={data.updatedAt}
          apiKeyRef={apiKeyRef}
          onTest={handleTest}
          onCleared={handleCleared}
        />
      </form>
    </Card>
  );
}
