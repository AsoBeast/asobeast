const CYRILLIC = /\p{Script=Cyrillic}/u;

const LATIN_LETTERS: ReadonlyMap<string, string> = new Map([
  ['а', 'a'],
  ['б', 'b'],
  ['в', 'v'],
  ['г', 'g'],
  ['ґ', 'g'],
  ['д', 'd'],
  ['е', 'e'],
  ['ё', 'e'],
  ['є', 'ye'],
  ['ж', 'zh'],
  ['з', 'z'],
  ['и', 'i'],
  ['і', 'i'],
  ['ї', 'yi'],
  ['й', 'i'],
  ['к', 'k'],
  ['л', 'l'],
  ['м', 'm'],
  ['н', 'n'],
  ['о', 'o'],
  ['п', 'p'],
  ['р', 'r'],
  ['с', 's'],
  ['т', 't'],
  ['у', 'u'],
  ['ф', 'f'],
  ['х', 'h'],
  ['ц', 'c'],
  ['ч', 'ch'],
  ['ш', 'sh'],
  ['щ', 'shch'],
  ['ъ', ''],
  ['ы', 'y'],
  ['ь', ''],
  ['э', 'e'],
  ['ю', 'yu'],
  ['я', 'ya'],
]);

export function latinSpellingOf(word: string): string | null {
  if (!CYRILLIC.test(word)) return null;
  return [...word]
    .map((letter) => LATIN_LETTERS.get(letter) ?? letter)
    .join('');
}
