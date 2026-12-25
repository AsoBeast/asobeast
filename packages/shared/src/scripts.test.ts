import { describe, expect, it } from 'vitest';
import { readsInAnotherScript } from './scripts';

describe('readsInAnotherScript', () => {
  it.each([
    ['თარჯიმანი', 'Offline English dictionary'],
    ['اذان', 'Persian Calendar'],
    ['ខ្មែរ', 'Khmer Keyboard'],
    ['казахский язык', 'Bedtime Stories'],
    ['巴士', 'Bus arrival times'],
  ])('%s stands out in "%s"', (words, text) => {
    expect(readsInAnotherScript(words, text)).toBe(true);
  });

  it.each([
    ['اردو', 'Easy Urdu Keyboard اردو Editor'],
    ['казахстан', 'Tengrinews Новости Казахстана'],
    ['占い', '今日運勢'],
    ['タロット', 'ゲッターズ飯田の占い'],
    ['pdf', 'Сканер документов'],
    ['timer', 'Focus Timer'],
    ['2048', 'Числа'],
    ['اذان', ''],
    ['اذان', '2048 !'],
  ])('%s fits "%s"', (words, text) => {
    expect(readsInAnotherScript(words, text)).toBe(false);
  });
});
