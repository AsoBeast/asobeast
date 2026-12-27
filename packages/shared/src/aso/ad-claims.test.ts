import { describe, expect, it } from 'vitest';
import { promisesNoAds } from './ad-claims';

describe('promisesNoAds', () => {
  it.each([
    'free sudoku no ads',
    'solitaire without ads',
    'ad free music',
    'ad-free music',
    'ads free sudoku',
    'ads-free sudoku',
    'adsfree sudoku',
    'sudoku ads free',
    'zero ads puzzle',
    'sudoku sin anuncios',
    'jogos sem anúncios',
    'jeux sans pub',
    'spiele ohne werbung',
    'werbefreie spiele',
    'giochi senza pubblicità',
    'gry bez reklam',
    'игры без рекламы',
    'reklamsız oyunlar',
    'reklamsiz oyunlar',
    'REKLAMSIZ OYUNLAR',
    'permainan tanpa iklan',
    'العاب بدون إعلانات',
    '広告なし ゲーム',
    '无广告游戏',
    'no ads block puzzle',
    'block puzzle ads free',
    'block blast no ads',
    '免广告小说',
    '免廣告音樂',
    '광고 없는 게임',
    '광고없는게임',
    'เกมไม่มีโฆษณา',
  ])('%s promises an app without ads', (keyword) => {
    expect(promisesNoAds(keyword)).toBe(true);
  });

  it.each([
    'free sudoku',
    'ad blocker',
    'block ads',
    'block ads free',
    'block youtube ads free',
    'remove ads free',
    'google ads free',
    'youtube ads blocker free',
    'google ads',
    'ads manager',
    'browser no ad tracking',
    'no ad blocker',
    'no ads tracker',
    'casino adso',
    'pub near me',
    'no adsense',
    'reklama',
    '広告',
  ])('%s promises nothing about ads', (keyword) => {
    expect(promisesNoAds(keyword)).toBe(false);
  });
});
