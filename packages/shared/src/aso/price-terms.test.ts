import { describe, expect, it } from 'vitest';
import { namesPrice } from './price-terms';

describe('namesPrice', () => {
  it.each([
    'gratis',
    'Grátis',
    'vpn gratuit',
    'juegos gratis sin internet',
    'kostenlose spiele',
    'darmowy skaner',
    'ücretsiz oyunlar',
    'бесплатно vpn',
    'vpn безкоштовно',
    'δωρεάν παιχνίδια',
    'miễn phí nhạc',
    '無料ゲーム',
    '免费小说',
    '免費音樂',
    '무료게임',
    'เกมฟรี',
    'เกมฟรีไม่มีโฆษณา',
    'เพลงฟรีออฟไลน์',
    'العاب مجانية',
    'العاب مجانًا',
    'العاب مجاناً',
    'العاب مجّانية',
    'משחקים בחינם',
    'मुफ्त खेल',
    'permainan percuma',
    'nemokami žaidimai',
    'bezmaksas spēles',
    'tasuta mängud',
    'বিনামূল্যে গেম',
    'இலவச விளையாட்டு',
    'ఉచిత ఆటలు',
    'मोफत खेळ',
    'મફત રમતો',
    'ಉಚಿತ ಆಟಗಳು',
    'സൗജന്യ ഗെയിം',
    'ਮੁਫ਼ਤ ਖੇਡਾਂ',
    'ମାଗଣା ଖେଳ',
    'مفت گیمز',
  ])('reads a price in "%s"', (text) => {
    expect(namesPrice(text)).toBe(true);
  });

  it.each([
    'budget planner',
    'gratitude journal',
    'sugar free recipes',
    'tiempo libre',
    'ฟรีแลนซ์',
    'ฟรีไฟร์',
    'ฟรีสไตล์',
    'ฟรีดอม',
    'ฟรีคิก',
    'ฟรีเวย์',
    'ฟรีซ',
    'phi',
    '',
  ])('reads no price in "%s"', (text) => {
    expect(namesPrice(text)).toBe(false);
  });
});
