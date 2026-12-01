import type { DayKey } from '@/lib/dates';
import type { PlannedKind } from './planning';

/**
 * Compact snapshot rendered by the native Android home-screen widget.
 * Computed by the app with the same functions as the dashboard and handed
 * to native code; the widget never reads the database itself.
 */
export interface WidgetSnapshot {
  v: 1;
  /** Local day the values refer to (with the configured day start). */
  day: DayKey;
  dayStartHour: number;
  generatedAt: string;
  workout: { state: 'active' | 'done' | 'planned' | 'next' | 'rest' | 'none'; name?: string };
  kcal: { consumed: number; target: number | null };
  water: { consumedMl: number; targetMl: number | null };
  goal: { title: string; pct: number | null } | null;
}

export function buildWidgetSnapshot(input: {
  day: DayKey;
  dayStartHour: number;
  now?: Date;
  activeSessionName?: string | null;
  doneTodayName?: string | null;
  plannedToday: PlannedKind;
  nextRoutineName?: string | null;
  kcalConsumed: number;
  kcalTarget: number | null;
  waterMl: number;
  waterTargetMl: number | null;
  primaryGoal?: { title: string; ratio: number | null } | null;
}): WidgetSnapshot {
  const workout: WidgetSnapshot['workout'] = input.activeSessionName
    ? { state: 'active', name: input.activeSessionName }
    : input.doneTodayName
      ? { state: 'done', name: input.doneTodayName }
      : input.plannedToday === 'rest'
        ? { state: 'rest', name: input.nextRoutineName ?? undefined }
        : input.nextRoutineName
          ? { state: input.plannedToday === 'training' ? 'planned' : 'next', name: input.nextRoutineName }
          : { state: 'none' };
  return {
    v: 1,
    day: input.day,
    dayStartHour: input.dayStartHour,
    generatedAt: (input.now ?? new Date()).toISOString(),
    workout,
    kcal: { consumed: Math.round(input.kcalConsumed), target: input.kcalTarget },
    water: { consumedMl: Math.round(input.waterMl), targetMl: input.waterTargetMl },
    goal: input.primaryGoal ? { title: input.primaryGoal.title, pct: input.primaryGoal.ratio === null ? null : Math.round(input.primaryGoal.ratio * 100) } : null,
  };
}
