import { addDays, daysBetween, startOfWeek, type DayKey } from '@/lib/dates';
import type { FoodEntry, WorkoutSession } from '@/domain/models';
import { MIN_LOGGED_DAYS, nutritionAnalytics, trainingByWeek } from './analytics';

/**
 * Current-week summary for the dashboard. Thin wrapper over the analytics
 * functions so the dashboard and the weekly report can never disagree.
 */
export { MIN_LOGGED_DAYS as MIN_NUTRITION_DAYS };

export interface WeekSummary {
  weekStart: DayKey;
  weekEnd: DayKey;
  /** Days of this week up to and including today. */
  daysElapsed: number;
  workoutsCompleted: number;
  trainingDays: number;
  /** Null when there is not enough data to say anything honest. */
  nutrition: { daysLogged: number; daysElapsed: number; ratio: number } | null;
  nutritionDaysLogged: number;
}

export function weekBounds(today: DayKey, weekStartsOn: 0 | 1) {
  const weekStart = startOfWeek(today, weekStartsOn);
  return { weekStart, weekEnd: addDays(weekStart, 6) };
}

export function summarizeWeek(input: {
  today: DayKey;
  weekStartsOn: 0 | 1;
  sessions: ReadonlyArray<Pick<WorkoutSession, 'id' | 'day' | 'status'>>;
  foodEntries: ReadonlyArray<Pick<FoodEntry, 'day' | 'nutrients'>>;
}): WeekSummary {
  const { weekStart, weekEnd } = weekBounds(input.today, input.weekStartsOn);
  const inPast = input.sessions.filter((s) => s.day <= input.today);
  const t = trainingByWeek(inPast, [], [weekStart])[0]!;
  const n = nutritionAnalytics(input.foodEntries, [], weekStart, input.today);
  const daysElapsed = daysBetween(weekStart, input.today) + 1;
  return {
    weekStart,
    weekEnd,
    daysElapsed,
    workoutsCompleted: t.sessions,
    trainingDays: t.trainingDays,
    nutrition: n.averages ? { daysLogged: n.loggedDays, daysElapsed, ratio: n.loggedDays / daysElapsed } : null,
    nutritionDaysLogged: n.loggedDays,
  };
}
