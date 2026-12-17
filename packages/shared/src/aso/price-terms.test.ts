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
    'العاب مجانية',
    'משחקים בחינם',
    'मुफ्त खेल',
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
    'phi',
    '',
  ])('reads no price in "%s"', (text) => {
    expect(namesPrice(text)).toBe(false);
  });
});
