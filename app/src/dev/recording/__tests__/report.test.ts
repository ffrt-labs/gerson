import { expect, it } from 'vitest';
import { markdownReport, ms } from '../report.ts';

it('signs late as + and early as -', () => {
  expect([ms(0.0123), ms(-0.004), ms(0), ms(null)]).toEqual(['+12.3', '-4.0', '0.0', 'n/a']);
});

it('leaves device ids out of the report', () => {
  const report = markdownReport([], 'Chrome', { deviceId: 'secret-a', groupId: 'secret-b', echoCancellation: false });
  expect(report).toContain('"echoCancellation":false');
  expect(report).not.toContain('secret');
});
