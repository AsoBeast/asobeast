import { searchKey } from '../text';
import { ARABIC_DECORATION } from './function-words';

const NO_ADS_TERMS: readonly string[] = [
  'no ad',
  'no ads',
  'no adverts',
  'no advertising',
  'zero ads',
  'without ads',
  'without adverts',
  'without advertising',
  'ad free',
  'adfree',
  'sin anuncios',
  'sin publicidad',
  'sem anúncios',
  'sem anúncio',
  'sem propaganda',
  'sem propagandas',
  'sem publicidade',
  'sans pub',
  'sans pubs',
  'sans publicité',
  'sans publicités',
  'ohne werbung',
  'werbefrei',
  'werbefreie',
  'werbefreier',
  'werbefreies',
  'werbefreien',
  'senza pubblicità',
  'senza annunci',
  'zonder reclame',
  'zonder reclames',
  'zonder advertenties',
  'reclamevrij',
  'reclamevrije',
  'advertentievrij',
  'bez reklam',
  'bez reklám',
  'bez reklama',
  'bez oglasa',
  'brez oglasov',
  'reklámmentes',
  'reklám nélkül',
  'без рекламы',
  'без реклами',
  'без реклама',
  'без реклам',
  'reklamsız',
  'reklamsiz',
  'utan reklam',
  'reklamfri',
  'reklamfria',
  'uden reklamer',
  'uten reklame',
  'reklamefri',
  'ilman mainoksia',
  'mainokseton',
  'fără reclame',
  'χωρίς διαφημίσεις',
  'không quảng cáo',
  'tanpa iklan',
  'بدون اعلانات',
  'بدون إعلانات',
  'بلا اعلانات',
  'بدون تبلیغات',
  'ללא פרסומות',
  'בלי פרסומות',
  'बिना विज्ञापन',
].map(searchKey);

const UNSPACED_NO_ADS =
  /広告(?:なし|無し|ナシ)|[无免]广告|[無免]廣告|没有广告|沒有廣告|광고\s?없|ไม่มีโฆษณา/u;

const AD_TOOLS = /\bno ads? (?:blockers?|blocking|trackers?|tracking)\b/g;
const ADS_FREE = /\bads ?free\b/;
const ABOUT_ADS =
  /\b(?:blocks? ads|blocker|blocking|remove|removes|remover|skip|stop|hide|google|facebook|instagram|tiktok|youtube)\b/;

export function promisesNoAds(text: string): boolean {
  const written = ` ${searchKey(text).replace(ARABIC_DECORATION, '').replace(AD_TOOLS, '')} `;
  return (
    UNSPACED_NO_ADS.test(text.normalize('NFC')) ||
    (ADS_FREE.test(written) && !ABOUT_ADS.test(written)) ||
    NO_ADS_TERMS.some((term) => written.includes(` ${term} `))
  );
}
