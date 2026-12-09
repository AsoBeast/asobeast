import { isValidTimeZone } from './time-zone';
import { describe, expect, it } from 'vitest';
import { FORMER_TIME_ZONE_NAMES, TIME_ZONES } from './time-zones';

describe('TIME_ZONES', () => {
  it('holds only zones this engine reads', () => {
    expect(TIME_ZONES.filter((zone) => !isValidTimeZone(zone))).toEqual([]);
  });

  it('is sorted and unique', () => {
    expect([...new Set(TIME_ZONES)].sort()).toEqual(TIME_ZONES);
  });

  it('leaves UTC to its own option', () => {
    expect(TIME_ZONES).not.toContain('UTC');
  });

  it.each([
    'Europe/Warsaw',
    'America/Los_Angeles',
    'Asia/Kathmandu',
    'Asia/Kolkata',
    'Pacific/Kiritimati',
    'Africa/Asmara',
    'America/Argentina/Buenos_Aires',
    'America/Atikokan',
    'America/Indiana/Indianapolis',
    'America/Kentucky/Louisville',
  ])('lists %s', (zone) => {
    expect(TIME_ZONES).toContain(zone);
  });

  it.each([
    'Africa/Asmera',
    'America/Buenos_Aires',
    'America/Catamarca',
    'America/Coral_Harbour',
    'America/Cordoba',
    'America/Indianapolis',
    'America/Jujuy',
    'America/Louisville',
    'America/Mendoza',
    'Asia/Calcutta',
    'Asia/Katmandu',
    'Europe/Kiev',
  ])('lists the current spelling in place of %s', (zone) => {
    expect(TIME_ZONES).not.toContain(zone);
  });

  it('names a former spelling only for a listed zone, never a listed one', () => {
    for (const [zone, former] of Object.entries(FORMER_TIME_ZONE_NAMES)) {
      expect(TIME_ZONES).toContain(zone);
      expect(TIME_ZONES).not.toContain(former);
    }
  });
});
