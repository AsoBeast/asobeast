import type { MessageCatalog } from "@asobeast/shared";
import type { PluralElement } from "@formatjs/icu-messageformat-parser";
import {
  messageFacts,
  type MessageArguments,
  type MessageFacts,
} from "./message-facts";

export interface CatalogReport {
  defects: string[];
  untranslated: string[];
}

export function flatMessages(
  catalog: MessageCatalog,
  prefix = "",
): Map<string, string> {
  const flat = new Map<string, string>();
  for (const [key, entry] of Object.entries(catalog)) {
    const path = `${prefix}${key}`;
    if (typeof entry === "string") flat.set(path, entry);
    else for (const pair of flatMessages(entry, `${path}.`)) flat.set(...pair);
  }
  return flat;
}

const namesOf = (named: MessageArguments): string =>
  Object.keys(named).sort().join(", ");

function argumentDefects(
  english: MessageArguments,
  translated: MessageArguments,
): string[] {
  const wanted = namesOf(english);
  const given = namesOf(translated);
  if (wanted !== given) {
    return [`takes (${given}) where English takes (${wanted})`];
  }
  return Object.keys(translated)
    .filter((name) => translated[name] === "number" && english[name] === "text")
    .map((name) => `counts {${name}}, which English does not pass as a number`);
}

function missingForms(plural: PluralElement, locale: string): string[] {
  const type = plural.pluralType ?? "cardinal";
  const offered = Object.keys(plural.options);
  return new Intl.PluralRules(locale, { type })
    .resolvedOptions()
    .pluralCategories.filter((category) => !offered.includes(category));
}

function pluralDefects(facts: MessageFacts, locale: string): string[] {
  return facts.plurals.flatMap((plural) => {
    const missing = missingForms(plural, locale);
    return missing.length > 0
      ? [`{${plural.value}} lacks the plural forms ${missing.join(", ")}`]
      : [];
  });
}

function factsOf(message: string): MessageFacts | string {
  try {
    return messageFacts(message);
  } catch (error) {
    return `is not an ICU message: ${error instanceof Error ? error.message : String(error)}`;
  }
}

export function messageDefects(
  english: string,
  translated: string,
  locale: string,
): string[] {
  const facts = factsOf(translated);
  if (typeof facts === "string") return [facts];
  const source = factsOf(english);
  return [
    ...(typeof source === "string"
      ? []
      : argumentDefects(source.arguments, facts.arguments)),
    ...(facts.formatsWithTheEngine
      ? ["formats a number or a date with the engine; pass the worded value"]
      : []),
    ...pluralDefects(facts, locale),
  ];
}

export function catalogDefects(
  english: MessageCatalog,
  translated: MessageCatalog,
  locale: string,
): CatalogReport {
  const source = flatMessages(english);
  const target = flatMessages(translated);
  const defects = [...target].flatMap(([key, message]) => {
    const original = source.get(key);
    if (original === undefined) return [`${key} is not a key of English`];
    if (message === "") return [];
    return messageDefects(original, message, locale).map(
      (defect) => `${key} ${defect}`,
    );
  });
  const untranslated = [...source.keys()].filter((key) => !target.get(key));
  return { defects, untranslated };
}

export function fragmentDefects(catalog: MessageCatalog): string[] {
  return [...flatMessages(catalog)].flatMap(([key, message]) => {
    const facts = factsOf(message);
    if (typeof facts === "string") return [];
    return facts.fragmentSelects.map(
      (name) =>
        `${key} lets {${name}} select a fragment; let each option hold the whole sentence`,
    );
  });
}
