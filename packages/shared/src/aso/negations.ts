import { type TokenTest, wordListTest } from './function-words';

const words = (list: string): ReadonlySet<string> =>
  new Set(list.split(/\s+/).filter(Boolean));

const CONTRACTED = words(`
  cant dont doesnt didnt wont isnt wasnt arent couldnt wouldnt shouldnt hasnt
  havent werent hadnt mustnt neednt shant mightnt oughtnt aint
`);

const FRENCH = 'fr';
const FRENCH_WHOSE = 'dont';

const CONTRACTED_BESIDE_FRENCH: ReadonlySet<string> = new Set(
  [...CONTRACTED].filter((word) => word !== FRENCH_WHOSE),
);

const contractionsIn = (
  reviewLanguages: readonly string[],
): ReadonlySet<string> =>
  reviewLanguages.includes(FRENCH) && !reviewLanguages.includes('en')
    ? CONTRACTED_BESIDE_FRENCH
    : CONTRACTED;

const ENGLISH = words('not never without cannot');

const NO = words('no');

const PORTUGUESE = 'pt';

const BEFORE = {
  es: words('nunca sin ni'),
  pt: words('não nao nunca sem nem'),
  fr: words('ne pas sans jamais'),
  de: words('nicht nichts kein keine keinen keinem keiner keines nie ohne'),
  it: words('non senza mai'),
  nl: words('niet niets geen nooit zonder'),
  sv: words('inte inget inga aldrig utan'),
  no: words('ikke ingen intet aldri uten'),
  da: words('ikke ingen intet aldrig uden'),
  fi: words('ei eivät emme ette ilman'),
  pl: words('nie bez nigdy'),
  tr: words('hiç'),
  id: words(`
    tidak tak gak ga nggak enggak ngga bukan belum tanpa tdk jangan
  `),
  ro: words('nu fără fara niciodată'),
  cs: words('není nejde bez nikdy'),
  ru: words('не нет без ни никогда'),
  uk: words('не немає нема без ні ніколи'),
  ko: words('안 못'),
  ar: words('لا لم لن ما ليس ليست غير بدون دون مش مو'),
  el: words('δεν μην χωρίς όχι ποτέ'),
  he: words('לא אין בלי ללא אל'),
  hi: words('नहीं नही मत बिना'),
  vi: words('không chưa chẳng đừng'),
};

const AFTER = {
  fr: words('pas'),
  de: words('nicht nichts'),
  nl: words('niet niets'),
  sv: words('inte'),
  no: words('ikke'),
  da: words('ikke'),
  tr: words('değil yok'),
  hi: words('नहीं नही'),
};

export interface NegationTests {
  opens: TokenTest;
  closes: TokenTest;
}

export const negationTests = (
  languages: readonly string[],
  reviewLanguages: readonly string[] = languages,
): NegationTests => ({
  opens: wordListTest(BEFORE, languages, [
    ENGLISH,
    contractionsIn(reviewLanguages),
    ...(languages.includes(PORTUGUESE) ? [] : [NO]),
  ]),
  closes: wordListTest(AFTER, languages),
});

export function withApostrophes(
  phrase: string,
  languages: readonly string[],
): string {
  const inside = languages.includes(FRENCH)
    ? CONTRACTED_BESIDE_FRENCH
    : CONTRACTED;
  return phrase
    .split(' ')
    .map((token, index) =>
      (index === 0 ? CONTRACTED : inside).has(token)
        ? `${token.slice(0, -1)}'t`
        : token,
    )
    .join(' ');
}
