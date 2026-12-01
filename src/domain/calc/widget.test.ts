import { describe, expect, it } from 'vitest';
import { buildWidgetSnapshot } from './widget';

const base = {
  day: '2026-12-01',
  dayStartHour: 3,
  now: new Date('2026-12-01T12:00:00Z'),
  plannedToday: 'training' as const,
  nextRoutineName: 'Treino A',
  kcalConsumed: 1234.6,
  kcalTarget: 2200,
  waterMl: 1499.7,
  waterTargetMl: 3000,
};

describe('buildWidgetSnapshot', () => {
  it('rounds values and keeps targets', () => {
    const s = buildWidgetSnapshot(base);
    expect(s).toMatchObject({ v: 1, day: '2026-12-01', dayStartHour: 3, kcal: { consumed: 1235, target: 2200 }, water: { consumedMl: 1500, targetMl: 3000 }, goal: null });
    expect(s.generatedAt).toBe('2026-12-01T12:00:00.000Z');
  });

  it('prioritises active > done > rest > planned/next > none', () => {
    expect(buildWidgetSnapshot({ ...base, activeSessionName: 'Treino B', doneTodayName: 'Treino A' }).workout).toEqual({ state: 'active', name: 'Treino B' });
    expect(buildWidgetSnapshot({ ...base, doneTodayName: 'Treino A' }).workout).toEqual({ state: 'done', name: 'Treino A' });
    expect(buildWidgetSnapshot({ ...base, plannedToday: 'rest' }).workout).toEqual({ state: 'rest', name: 'Treino A' });
    expect(buildWidgetSnapshot(base).workout).toEqual({ state: 'planned', name: 'Treino A' });
    expect(buildWidgetSnapshot({ ...base, plannedToday: 'unplanned' }).workout).toEqual({ state: 'next', name: 'Treino A' });
    expect(buildWidgetSnapshot({ ...base, plannedToday: 'unplanned', nextRoutineName: null }).workout).toEqual({ state: 'none' });
  });

  it('handles missing targets and goal progress', () => {
    const s = buildWidgetSnapshot({ ...base, kcalTarget: null, waterTargetMl: null, primaryGoal: { title: 'Chegar a 80 kg', ratio: 0.426 } });
    expect(s.kcal.target).toBeNull();
    expect(s.water.targetMl).toBeNull();
    expect(s.goal).toEqual({ title: 'Chegar a 80 kg', pct: 43 });
    expect(buildWidgetSnapshot({ ...base, primaryGoal: { title: 'X', ratio: null } }).goal).toEqual({ title: 'X', pct: null });
  });
});
