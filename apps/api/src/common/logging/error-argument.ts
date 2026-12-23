import { REDACTED, keepErrorClass } from './log-redaction';

const ATOM = String.raw`[^\s@<>()[\]"\x60,;:=/\\]`;
const QUOTED = String.raw`"(?:[^"\\\n]|\\.){1,64}"`;
const LOCAL_PART = `(?:${QUOTED}|(?<!${ATOM})${ATOM}+)`;
const DOMAIN = String.raw`(?:[\p{L}\p{N}-]{1,63}\.){1,10}\p{L}[\p{L}\p{N}-]{1,62}`;
const EMAIL_ADDRESS = new RegExp(`${LOCAL_PART}(?:@|%40)${DOMAIN}`, 'gu');
const PLACEHOLDER = /%[sdifjoOc]/;

export function moveErrorArgument(args: readonly unknown[]): unknown[] {
  const [first, ...rest] = args;
  const error = rest.find((arg) => arg instanceof Error);
  if (carriesError(first)) return [...args];
  if (!error) return nameThrownValue(args);

  const err = loggedError(error);
  const params = rest.filter((arg) => arg !== error);
  return typeof first === 'object'
    ? [{ ...first, err }, ...params]
    : [{ err }, first, ...params];
}

export function thrownText(thrown: unknown): string {
  if (typeof thrown !== 'object' || thrown === null) {
    return withoutPrivateData(String(thrown));
  }
  return 'message' in thrown && typeof thrown.message === 'string'
    ? withoutPrivateData(thrown.message)
    : Object.prototype.toString.call(thrown);
}

function nameThrownValue(args: readonly unknown[]): unknown[] {
  const [first, message, ...thrown] = args;
  if (typeof first !== 'object' || typeof message !== 'string') {
    return [...args];
  }
  if (thrown.length === 0 || PLACEHOLDER.test(message)) return [...args];
  return [first, `${message}: ${thrown.map(thrownText).join(' ')}`];
}

function carriesError(first: unknown): boolean {
  return (
    first instanceof Error ||
    (typeof first === 'object' && first !== null && 'err' in first)
  );
}

function loggedError(error: Error): Error {
  const code = codeOf(error);
  const message = withoutPrivateData(String(error.message));
  const logged = new Error(message || String(code ?? ''), {
    cause: error.cause instanceof Error ? loggedError(error.cause) : undefined,
  });
  logged.name = error.name;
  logged.stack = error.stack && withoutPrivateData(error.stack);
  if (code !== undefined) Object.assign(logged, { code });
  return keepErrorClass(logged, error);
}

function codeOf(error: Error): string | number | undefined {
  if (!('code' in error)) return undefined;
  const { code } = error;
  return typeof code === 'string' || typeof code === 'number'
    ? code
    : undefined;
}

function withoutPrivateData(text: string): string {
  return withoutObjectDump(text).replace(EMAIL_ADDRESS, REDACTED);
}

function withoutObjectDump(text: string): string {
  const start = text.indexOf('{\n');
  const end = text.lastIndexOf('\n}');
  if (start === -1 || end < start) return text;
  return text.slice(0, start) + REDACTED + text.slice(end + 2);
}
