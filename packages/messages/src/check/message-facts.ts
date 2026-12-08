import {
  parse,
  TYPE,
  type MessageFormatElement,
  type PluralElement,
} from "@formatjs/icu-messageformat-parser";

export type ArgumentKind = "text" | "number";
export type MessageArguments = Record<string, ArgumentKind>;

export interface MessageFacts {
  arguments: MessageArguments;
  plurals: PluralElement[];
  fragmentSelects: string[];
  formatsWithTheEngine: boolean;
}

const optionsOf = (element: MessageFormatElement): MessageFormatElement[][] => {
  if (element.type === TYPE.select || element.type === TYPE.plural) {
    return Object.values(element.options).map((option) => option.value);
  }
  return element.type === TYPE.tag ? [element.children] : [];
};

function note(facts: MessageFacts, element: MessageFormatElement): void {
  switch (element.type) {
    case TYPE.argument:
    case TYPE.select:
      facts.arguments[element.value] ??= "text";
      break;
    case TYPE.plural:
      facts.arguments[element.value] = "number";
      facts.plurals.push(element);
      break;
    case TYPE.number:
    case TYPE.date:
    case TYPE.time:
      facts.arguments[element.value] = "number";
      facts.formatsWithTheEngine = true;
      break;
    case TYPE.pound:
      facts.formatsWithTheEngine = true;
      break;
    default:
  }
  for (const option of optionsOf(element)) noteAll(facts, option);
}

function noteAll(facts: MessageFacts, elements: MessageFormatElement[]): void {
  for (const element of elements) {
    if (element.type === TYPE.select && elements.length > 1) {
      facts.fragmentSelects.push(element.value);
    }
    note(facts, element);
  }
}

export function messageFacts(message: string): MessageFacts {
  const facts: MessageFacts = {
    arguments: Object.create(null) as MessageArguments,
    plurals: [],
    fragmentSelects: [],
    formatsWithTheEngine: false,
  };
  noteAll(facts, parse(message));
  return facts;
}
