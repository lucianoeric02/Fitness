import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { addDays, startOfWeek } from '@/lib/dates';
import { buildWidgetSnapshot } from '@/domain/calc/widget';
import { useDayNutritionTotals, useDayWater, useGoalViews, useSettings, useTargetForDay } from '@/hooks/data';
import { usePlan } from '@/hooks/planning';
import { useToday } from '@/hooks/useToday';
import { useActiveSession, useRoutines } from '@/hooks/workout';
import { listenWidgetNavigation, pushWidgetSnapshot } from '@/services/widget';

/**
 * Keeps the Android widget in sync: whenever the data behind it changes,
 * a new snapshot is computed (same functions as the dashboard) and pushed.
 * Also opens the screen a widget tap asked for.
 */
export function WidgetSync() {
  const navigate = useNavigate();
  const today = useToday();
  const settings = useSettings();
  const target = useTargetForDay(today);
  const nutrition = useDayNutritionTotals(today);
  const water = useDayWater(today);
  const goals = useGoalViews(today);
  const routines = useRoutines();
  const active = useActiveSession();
  const ws = startOfWeek(today, settings?.weekStartsOn ?? 1);
  const plan = usePlan(ws, addDays(ws, 6), today);
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (!settings || target === undefined || !nutrition || !water || !goals || !routines || active === undefined || !plan) return;
    const todayPlan = plan.days.find((d) => d.day === today);
    const primary = goals.find((g) => g.goal.isPrimary && g.goal.status === 'active');
    const snapshot = buildWidgetSnapshot({
      day: today,
      dayStartHour: settings.dayStartHour,
      activeSessionName: active?.name ?? null,
      doneTodayName: todayPlan?.completed[0]?.name ?? null,
      plannedToday: todayPlan?.planned ?? 'unplanned',
      nextRoutineName: todayPlan?.routine?.name ?? routines.next?.template.name ?? null,
      kcalConsumed: nutrition.totals.kcal,
      kcalTarget: target?.kcal ?? null,
      waterMl: water.totalMl,
      waterTargetMl: target?.waterMl ?? null,
      primaryGoal: primary ? { title: primary.goal.title, ratio: primary.evaluation.ok ? primary.evaluation.ratio : null } : null,
    });
    // generatedAt changes every time; compare the content only.
    const key = JSON.stringify({ ...snapshot, generatedAt: '' });
    if (key === last.current) return;
    last.current = key;
    void pushWidgetSnapshot(snapshot).catch((e) => console.warn('Widget update failed', e));
  }, [settings, target, nutrition, water, goals, routines, active, plan, today]);

  useEffect(() => {
    let off: (() => void) | undefined;
    let cancelled = false;
    void listenWidgetNavigation((route) => navigate(route)).then((fn) => (cancelled ? fn() : (off = fn)));
    return () => {
      cancelled = true;
      off?.();
    };
  }, [navigate]);

  return null;
}
