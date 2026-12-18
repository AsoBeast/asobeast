import {
  formatUtcDate,
  type CompetitorRatingSpikePayload,
} from '@asobeast/shared';
import type { Translate } from '../../i18n/translator';
import type { ReportFact, ReportRow } from './report';

const count = (value: number): string => value.toLocaleString('en-US');

const usualGain = (usual: number): string =>
  usual === 0 ? 'none' : `${count(usual)} a day`;

export function ratingJumpSentence(
  { app, date, added, usual }: CompetitorRatingSpikePayload,
  translate: Translate<'alerts'>,
): string {
  const jump = {
    app: app.name ?? translate('unnamedApp'),
    added: count(added),
    date: formatUtcDate(date),
  };
  return usual === 0
    ? translate('competitorRatingJumpFromNone', jump)
    : translate('competitorRatingJump', {
        ...jump,
        times: count(Math.round(added / usual)),
        usual: count(usual),
      });
}

export function ratingJumpFacts({
  date,
  added,
  usual,
}: CompetitorRatingSpikePayload): ReportFact[] {
  return [
    { label: 'Type', value: 'Competitor' },
    { label: 'Day', value: formatUtcDate(date) },
    { label: 'Ratings gained', value: count(added) },
    { label: 'Usual gain', value: usualGain(usual) },
  ];
}

export function ratingJumpRow({
  date,
  added,
  usual,
}: CompetitorRatingSpikePayload): ReportRow {
  return {
    kind: 'text',
    text: `${formatUtcDate(date)} · ${count(added)} ratings gained, usually ${usualGain(usual)}`,
    detail: null,
  };
}
