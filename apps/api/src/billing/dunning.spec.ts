import { dueDeclineNotice, entersDunning, leavesDunning } from './dunning';

const NOTIFIED = { dunningNotifiedAt: new Date('2026-08-01T00:00:00.000Z') };
const QUIET = { dunningNotifiedAt: null };

describe('entersDunning', () => {
  it('notifies the first time a charge fails', () => {
    expect(entersDunning(QUIET, 'past_due')).toBe(true);
  });

  it('stays quiet through the rest of the retry window', () => {
    expect(entersDunning(NOTIFIED, 'past_due')).toBe(false);
  });

  it('says nothing while the subscription is healthy', () => {
    expect(entersDunning(QUIET, 'active')).toBe(false);
    expect(entersDunning(QUIET, 'trialing')).toBe(false);
  });

  it('says nothing once the subscription is already gone', () => {
    expect(entersDunning(QUIET, 'canceled')).toBe(false);
    expect(entersDunning(QUIET, 'unpaid')).toBe(false);
  });
});

describe('leavesDunning', () => {
  it('clears the flag when payment recovers', () => {
    expect(leavesDunning(NOTIFIED, 'active')).toBe(true);
    expect(leavesDunning(NOTIFIED, 'trialing')).toBe(true);
  });

  it('keeps the flag while the charge is still failing', () => {
    expect(leavesDunning(NOTIFIED, 'past_due')).toBe(false);
  });

  it('has nothing to clear when dunning never started', () => {
    expect(leavesDunning(QUIET, 'active')).toBe(false);
  });
});

describe('dueDeclineNotice', () => {
  const declinedAt = new Date('2026-08-08T10:00:00.000Z');
  const after = (days: number) =>
    new Date(declinedAt.getTime() + days * 24 * 60 * 60 * 1000);
  const declined = (declineReminderDay: number | null) => ({
    trialEndsAt: declinedAt,
    dunningNotifiedAt: declinedAt,
    declineReminderDay,
  });

  it.each([
    ['waits out the first three days', null, 2.99, null],
    ['reminds on day three', null, 3, 3],
    ['stays quiet between the reminders', 3, 6.99, null],
    ['sends the last reminder on day seven', 3, 7, 7],
    ['sends only the last one when both were missed', null, 10, 7],
    ['gives up after fourteen days', null, 14, null],
    ['stops after the last reminder', 7, 10, null],
  ])('%s', (_name, sent, days, expected) => {
    expect(dueDeclineNotice(declined(sent), after(days))).toBe(expected);
  });

  it.each([
    ['at once', 0, 'first'],
    ['until the last hour of fourteen days', 13.99, 'first'],
    ['no longer after fourteen days', 14, null],
    ['not before the trial ended', -1, null],
  ])('asks for the first email %s', (_name, days, expected) => {
    expect(
      dueDeclineNotice(
        { ...declined(null), dunningNotifiedAt: null },
        after(days),
      ),
    ).toBe(expected);
  });

  it('says nothing to a workspace that never had a trial', () => {
    expect(
      dueDeclineNotice(
        { ...QUIET, trialEndsAt: null, declineReminderDay: null },
        after(1),
      ),
    ).toBeNull();
  });
});
