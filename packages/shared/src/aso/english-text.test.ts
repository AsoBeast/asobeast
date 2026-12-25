import { describe, expect, it } from 'vitest';
import { readsAsEnglish } from './english-text';

describe('readsAsEnglish', () => {
  it.each([
    'Track your habits every single day.',
    'Build better habits.',
    'Track habits.\n• Daily reminders\n• Streaks\n• Widgets\n• Dark mode',
    'Scan any QR code with your camera, save it for later and share it with a friend in one tap.',
    'Find a café near you.',
    'Discover nearby cafes.',
    'Discover nearby cafés.',
    'AI photo editor with filters per image',
    'AI filters per image',
    'AI photo editor. Enhance photos, remove backgrounds, create stunning portraits.',
    'AI avatars, AI filters, AI backgrounds. Create stunning portraits.',
    'Hindi Keyboard lets you type Hindi and English on one smart keyboard. Type how it sounds and get your language in every app.',
  ])('reads "%s" as English', (text) => {
    expect(readsAsEnglish(text)).toBe(true);
  });

  it.each([
    'O Pierre é o seu agente pessoal que resolve as finanças e a rotina.',
    'Wetter für heute und morgen: der Regenradar zeigt dir, wann es regnet.',
    'Az Időkép hivatalos iPhone appja. Ha kíváncsi vagy, milyen az idő most és milyen lesz holnap, a térképen mindent megtalálsz, és a kamerák is segítenek.',
    'Ứng dụng giúp bạn quản lý chi tiêu hằng ngày, theo dõi thu nhập, lập ngân sách và tiết kiệm nhiều hơn mỗi tháng cùng gia đình của mình.',
    '全世界8億人が使う写真加工アプリ。Free download now.',
    'Погода на неделю и карта осадков. Скачать бесплатно.',
    'แอปแต่งรูปที่คนทั่วโลกใช้',
    'Μάθε ισπανικά κάθε μέρα',
    'Café près de chez vous. Réservez une table.',
    'Filtri AI per le tue foto',
  ])('does not read "%s" as English', (text) => {
    expect(readsAsEnglish(text)).toBe(false);
  });

  const FEATURES = [
    'Fast VPN Proxy\n• Unlimited bandwidth\n• One tap connect\n• Global servers\n• Secure WiFi hotspot\n• Private browsing\n• Hide IP address\n• High speed streaming\n• Military grade encryption\n• Kill switch\n• Dark mode',
    'Photo editor, collage maker, filters, stickers, frames, background eraser, beauty camera, selfie retouch, body editor, blur effects, text overlay, sketch art, cartoon maker, HD export, templates',
  ];

  it.each(FEATURES)('reads a list of English features as English', (text) => {
    expect(readsAsEnglish(text)).toBe(true);
    expect(readsAsEnglish(text, ['es', 'en'])).toBe(true);
  });

  it('trusts the language of the listing where the words tell nothing', () => {
    const swahili =
      'Programu bora kusoma habari kila siku, pata taarifa mpya, picha nzuri, video fupi, michezo, muziki, burudani, afya, biashara, elimu';

    expect(readsAsEnglish(swahili, ['sw'])).toBe(false);
    expect(
      readsAsEnglish('Track your habits every day and see how you grow.', [
        'sw',
      ]),
    ).toBe(true);
  });

  it('reads no language in a text without letters', () => {
    expect(readsAsEnglish('')).toBe(false);
    expect(readsAsEnglish('2048')).toBe(false);
  });
});
