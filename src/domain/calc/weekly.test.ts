import { describe, expect, it } from 'vitest';
import { summarizeWeek } from './weekly';

const f = (day: string) => ({ day, nutrients: { kcal: 100, proteinG: 0, carbsG: 0, fatG: 0 } });

describe('summarizeWeek', () => {
  const base = { today: '2026-11-27', weekStartsOn: 1 as const }; // Friday; week starts Mon 23

  it('counts completed workouts and training days of this week only', () => {
    const s = summarizeWeek({
      ...base,
      sessions: [
        { id: 'a', day: '2026-11-23', status: 'completed' },
        { id: 'b', day: '2026-11-23', status: 'completed' },
        { id: 'c', day: '2026-11-25', status: 'completed' },
        { id: 'd', day: '2026-11-26', status: 'discarded' },
        { id: 'e', day: '2026-11-20', status: 'completed' },
      ],
      foodEntries: [],
    });
    expect(s.weekStart).toBe('2026-11-23');
    expect(s.daysElapsed).toBe(5);
    expect(s.workoutsCompleted).toBe(3);
    expect(s.trainingDays).toBe(2);
  });

  it('only reports nutrition consistency with enough logged days', () => {
    const two = summarizeWeek({ ...base, sessions: [], foodEntries: [f('2026-11-23'), f('2026-11-24'), f('2026-11-24')] });
    expect(two.nutrition).toBeNull();
    expect(two.nutritionDaysLogged).toBe(2);
    const three = summarizeWeek({ ...base, sessions: [], foodEntries: [f('2026-11-23'), f('2026-11-24'), f('2026-11-26')] });
    expect(three.nutrition).toEqual({ daysLogged: 3, daysElapsed: 5, ratio: 0.6 });
  });
});
