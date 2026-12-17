import { searchKey } from '../text';

const PRICE_TERMS: readonly string[] = [
  'gratis',
  'gratuit',
  'gratuite',
  'gratuits',
  'gratuites',
  'gratuitement',
  'gratuito',
  'gratuita',
  'gratuitos',
  'gratuitas',
  'gratuiti',
  'gratuitamente',
  'kostenlos',
  'kostenlose',
  'kostenloser',
  'kostenloses',
  'kostenlosen',
  'kostenfrei',
  'darmowy',
  'darmowa',
  'darmowe',
  'darmo',
  'zdarma',
  'zadarmo',
  'ingyen',
  'ingyenes',
  'ilmainen',
  'ilmaiset',
  'ilmaiseksi',
  'besplatno',
  'besplatan',
  'besplatna',
  'besplatne',
  'brezplačno',
  'brezplačna',
  'brezplačne',
  'ücretsiz',
  'bedava',
  'бесплатно',
  'бесплатный',
  'бесплатная',
  'бесплатное',
  'бесплатные',
  'безкоштовно',
  'безкоштовний',
  'безкоштовна',
  'безкоштовне',
  'безкоштовні',
  'безплатно',
  'безплатни',
  'δωρεάν',
  'miễn phí',
  'مجاني',
  'مجانية',
  'مجانا',
  'رایگان',
  'חינם',
  'בחינם',
  'मुफ्त',
  'मुफ़्त',
].map(searchKey);

const UNSPACED_PRICE = /無料|免费|免費|무료|ฟรี(?![\p{L}\p{M}])/u;

export function namesPrice(text: string): boolean {
  const written = ` ${searchKey(text)} `;
  return (
    UNSPACED_PRICE.test(text.normalize('NFC')) ||
    PRICE_TERMS.some((term) => written.includes(` ${term} `))
  );
}
