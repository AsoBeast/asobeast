const words = (list: string): string[] => list.split(/\s+/).filter(Boolean);

const LIST_ALIASES: Readonly<Record<string, string>> = { ms: 'id' };

const ENGLISH = `no not never without cannot cant dont doesnt didnt wont isnt
  wasnt arent couldnt wouldnt shouldnt hasnt havent werent`;

const BEFORE: Readonly<Record<string, string>> = {
  es: 'no nunca sin ni',
  pt: 'não nao nunca sem nem',
  fr: 'ne pas sans jamais',
  de: 'nicht kein keine keinen keinem keiner keines nie ohne',
  it: 'non senza mai',
  nl: 'niet geen nooit zonder',
  sv: 'inte ingen inget inga aldrig utan',
  no: 'ikke ingen intet aldri uten',
  da: 'ikke ingen intet aldrig uden',
  fi: 'ei en et eivät emme ette ilman',
  pl: 'nie bez nigdy',
  tr: 'hiç',
  id: 'tidak tak gak ga nggak enggak ngga bukan belum tanpa tdk jangan',
  ro: 'nu fără fara niciodată',
  cs: 'není nejde bez nikdy',
  ru: 'не нет без ни никогда',
  uk: 'не немає нема без ні ніколи',
  ko: '안 못',
  ar: 'لا لم لن ما ليس ليست غير بدون دون مش مو',
  el: 'δεν μην χωρίς όχι ποτέ',
  he: 'לא אין בלי ללא אל',
  hi: 'नहीं नही मत बिना',
  vi: 'không chưa chẳng đừng',
};

const AFTER: Readonly<Record<string, string>> = {
  fr: 'pas',
  de: 'nicht',
  nl: 'niet',
  sv: 'inte',
  no: 'ikke',
  da: 'ikke',
  tr: 'değil yok',
  hi: 'नहीं नही',
};

export interface Negations {
  before: ReadonlySet<string>;
  after: ReadonlySet<string>;
}

const listed = (
  lists: Readonly<Record<string, string>>,
  languages: readonly string[],
): string[] =>
  languages.flatMap((language) => {
    const list = LIST_ALIASES[language] ?? language;
    return Object.hasOwn(lists, list) ? words(lists[list]) : [];
  });

export const negationsOf = (languages: readonly string[]): Negations => ({
  before: new Set([...words(ENGLISH), ...listed(BEFORE, languages)]),
  after: new Set(listed(AFTER, languages)),
});
