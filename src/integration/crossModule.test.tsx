import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider } from 'react-router';
import { router } from '@/app/router';
import { StorageErrorScreen } from '@/components/StorageErrorScreen';
import { ToastProvider } from '@/components/ui/Toast';
import { BackupError, backupStats, exportBackup, parseBackup, restoreBackup, wipeAllData } from '@/data/backup';
import { db, TABLE_NAMES } from '@/data/db';
import { checkIntegrity, repairIntegrity } from '@/data/integrity';
import { logWeight, saveComposition, saveMeasurements } from '@/data/repos/body';
import { ensureExerciseCatalog } from '@/data/repos/exercises';
import { addFoodEntry } from '@/data/repos/foodLog';
import { ensureNutritionData } from '@/data/repos/foods';
import { createGoal, updateGoal } from '@/data/repos/goals';
import { completeOnboarding } from '@/data/repos/onboarding';
import { ensureDefaultReminders, setDayNote, setTrainingDays } from '@/data/repos/planning';
import { updateSettings } from '@/data/repos/profile';
import { completeSet, finishSession, startSession } from '@/data/repos/sessions';
import { addTemplateExercise, createTemplate } from '@/data/repos/templates';
import { addWater } from '@/data/repos/water';
import { summarizeWeek } from '@/domain/calc/weekly';
import { catalogId } from '@/domain/exerciseCatalog';
import { foodCatalogId } from '@/domain/foodCatalog';
import { addDays, toDayKey, weekdayOf } from '@/lib/dates';
import { newId } from '@/lib/ids';

const today = () => toDayKey();

function renderApp() {
  return render(
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>,
  );
}

async function setup() {
  await completeOnboarding({
    today: addDays(today(), -14),
    profile: { name: 'Rafael' },
    currentWeightKg: 80,
    targetWeightKg: 86,
    targets: { kcal: 3400, proteinG: 180, carbsG: 450, fatG: 95, waterMl: 4000 },
  });
  await ensureExerciseCatalog();
  await ensureNutritionData();
  await ensureDefaultReminders();
}

async function doWorkout(day = today()) {
  const t = (await db.workoutTemplates.toArray())[0] ?? (await createTemplate({ name: 'Treino A' }));
  if (!(await db.templateExercises.count())) await addTemplateExercise(t.id, catalogId('bench_bb'));
  const s = await startSession({ templateId: t.id, day });
  const [set] = await db.sets.where('sessionId').equals(s.id).toArray();
  await completeSet(set!.id, { weightKg: 100, reps: 8 });
  await finishSession(s.id);
  return s;
}

beforeEach(async () => {
  await wipeAllData();
  await router.navigate('/');
});
afterEach(cleanup);

describe('dashboard reflects every module', () => {
  it('food, water, weight, workout and goal edits all show up on Home', async () => {
    await setup();
    await setTrainingDays([weekdayOf(today())]);
    await createGoal({ kind: 'consistency', title: 'Frequência', unit: 'treinos/sem.', startValue: 0, targetValue: 4 }, today());
    renderApp();
    await screen.findByText('Esta semana');

    // Food → calories and macros
    await addFoodEntry({ day: today(), slot: 'lunch', food: (await db.foods.get(foodCatalogId('arroz_branco')))!, quantity: 200 });
    expect(await screen.findByText('3.144')).toBeTruthy(); // 3400 − 256
    expect(screen.getByText('256 kcal')).toBeTruthy();

    // Water → hydration
    await addWater(today(), 500);
    expect(await screen.findByText('Faltam 3,5 L')).toBeTruthy();

    // Weight → current weight and goal progress (80 → 83 of 80 → 86 = 50%)
    await logWeight({ day: today(), weightKg: 83 });
    expect(await screen.findByText('83')).toBeTruthy();
    expect((await screen.findAllByText('50%')).length).toBeGreaterThan(0);

    // Workout → today card, weekly count, planned vs done, consistency goal
    await doWorkout();
    expect(await screen.findByRole('link', { name: 'Ver treino' })).toBeTruthy();
    expect(await screen.findByText('1 de 1 feitos até hoje')).toBeTruthy();
    const goals = screen.getByText('Objetivos').closest('div.rounded-card') as HTMLElement;
    expect(await within(goals).findByText('1 treinos/sem.')).toBeTruthy();

    // Goal edit → indicators
    const weightGoal = (await db.goals.toArray()).find((g) => g.kind === 'body_weight')!;
    await updateGoal(weightGoal.id, { kind: 'body_weight', title: 'Peso corporal', unit: 'kg', startValue: 80, targetValue: 83 });
    expect((await screen.findAllByText('100%')).length).toBeGreaterThan(0);
  });
});

describe('dates', () => {
  it('assigns late-night records to the configured day and respects the week start', async () => {
    await updateSettings({ dayStartHour: 3 });
    const lateNight = new Date(2026, 10, 30, 1, 30); // Mon 30 Nov 01:30
    expect(toDayKey(lateNight, 3)).toBe('2026-11-29');
    const sessions = [{ id: 'a', day: '2026-11-29', status: 'completed' as const }];
    expect(summarizeWeek({ today: '2026-11-30', weekStartsOn: 1, sessions, foodEntries: [] }).workoutsCompleted).toBe(0); // Sunday belongs to last week
    expect(summarizeWeek({ today: '2026-11-30', weekStartsOn: 0, sessions, foodEntries: [] }).workoutsCompleted).toBe(1); // Sunday starts this week
  });
});

describe('backup and recovery', () => {
  it('round-trips every module and restores identical data', async () => {
    await setup();
    await logWeight({ day: today(), weightKg: 81 });
    await saveMeasurements(today(), [{ site: 'waist', valueCm: 84 }], 'jejum');
    await saveComposition({ day: today(), bodyFatPct: 17 });
    await addFoodEntry({ day: today(), slot: 'lunch', food: (await db.foods.get(foodCatalogId('feijao_carioca')))!, quantity: 140 });
    await addWater(today(), 300);
    await doWorkout();
    await setTrainingDays([1, 3, 5]);
    await setDayNote(today(), 'viagem');

    const before = await exportBackup();
    const counts = backupStats(before).perTable;
    for (const t of ['bodyWeights', 'measurements', 'bodyComposition', 'foodEntries', 'waterEntries', 'workoutSessions', 'sessionExercises', 'sets', 'dayPlans', 'reminders', 'meals', 'foods', 'exercises'] as const) {
      expect(counts[t], t).toBeGreaterThan(0);
    }
    const json = JSON.stringify(before);
    await wipeAllData();
    await restoreBackup(parseBackup(json));
    for (const t of TABLE_NAMES) expect(await db.table(t).count(), t).toBe(counts[t] ?? 0);
    expect((await db.measurements.toArray())[0]?.note).toBe('jejum');
  });

  it('upgrades an old (schema 2) backup to the current shape', async () => {
    const old = {
      format: 'iron-track-backup',
      version: 1,
      schemaVersion: 2,
      exportedAt: '2026-11-01T00:00:00Z',
      tables: {
        workoutTemplates: [{ id: 't1', name: 'A', sortOrder: 0, createdAt: '', updatedAt: '' }],
        exercises: [{ id: 'e1', name: 'Supino', primaryMuscle: 'chest', equipment: 'barbell', isSeed: false, createdAt: '', updatedAt: '' }],
        foods: [{ id: 'f1', name: 'Arroz', per100g: { kcal: 128, proteinG: 2.5, carbsG: 28, fatG: 0.2 }, isSeed: false, createdAt: '', updatedAt: '' }],
        mealTemplates: [{ id: 'm1', name: 'Almoço', items: [{ foodId: 'f1', grams: 100 }], createdAt: '', updatedAt: '' }],
      },
    };
    await restoreBackup(parseBackup(JSON.stringify(old)));
    expect(await db.workoutTemplates.get('t1')).toMatchObject({ active: true });
    expect(await db.exercises.get('e1')).toMatchObject({ defaultSets: 3, alternativeIds: [], movementType: 'compound' });
    expect(await db.foods.get('f1')).toMatchObject({ category: 'other', unit: 'g', servings: [], favorite: false });
    expect((await db.mealTemplates.get('m1'))?.items[0]?.foodName).toBe('Alimento');
  });

  it('rejects invalid records with a clear message and changes nothing', async () => {
    await setup();
    const bad = { format: 'iron-track-backup', version: 1, schemaVersion: 6, exportedAt: '', tables: { bodyWeights: [{ id: 'w', day: '2026-13-40', weightKg: 80 }], waterEntries: [{ id: 'x', day: '2026-11-01', amountMl: -5 }] } };
    expect(() => parseBackup(JSON.stringify(bad))).toThrow(BackupError);
    expect(() => parseBackup(JSON.stringify(bad))).toThrow(/Pesagens #1: data inválida/);
    expect(() => parseBackup(JSON.stringify(bad))).toThrow(/Água #1: quantidade de água inválida/);
    expect(await db.bodyWeights.count()).toBe(1);
  });
});

describe('integrity', () => {
  it('finds orphans and duplicates, repairs safe ones, reports the rest', async () => {
    await setup();
    const s = await doWorkout();
    const now = new Date().toISOString();
    await db.sets.add({ id: newId(), sessionId: 'gone', sessionExerciseId: 'gone', sortOrder: 0, kind: 'working', weightKg: 1, reps: 1, createdAt: now, updatedAt: now });
    await db.bodyWeights.add({ id: newId(), day: addDays(today(), -14), measuredAt: '2000-01-01T00:00:00Z', weightKg: 79, createdAt: now, updatedAt: now });
    await db.goals.add({ id: newId(), kind: 'body_fat', title: 'G', unit: '%', targetValue: 12, startDate: today(), isPrimary: true, status: 'active', createdAt: now, updatedAt: '2000-01-01' });
    await db.workoutSessions.add({ ...(await db.workoutSessions.get(s.id))!, id: newId(), status: 'in_progress', startedAt: '2000-01-01T00:00:00Z' });
    await db.workoutSessions.add({ ...(await db.workoutSessions.get(s.id))!, id: newId(), status: 'in_progress' });
    await db.foodEntries.add({ id: newId(), day: today(), slot: 'lunch', foodName: 'X', grams: 0, nutrients: { kcal: Number.NaN, proteinG: 0, carbsG: 0, fatG: 0 }, loggedAt: now, createdAt: now, updatedAt: now });

    const issues = Object.fromEntries((await checkIntegrity()).map((i) => [i.key, i.count]));
    expect(issues).toEqual({ orphanSets: 1, duplicateWeights: 1, extraPrimaries: 1, extraActive: 1, badFood: 1 });
    expect(await repairIntegrity()).toBe(4);
    expect((await checkIntegrity()).map((i) => i.key)).toEqual(['badFood']);
    expect((await db.goals.toArray()).find((g) => g.isPrimary)?.kind).toBe('body_weight');
    expect((await db.bodyWeights.toArray()).find((w) => w.day === addDays(today(), -14))?.weightKg).toBe(80); // newer weigh-in kept
    expect(await db.workoutSessions.where('status').equals('discarded').count()).toBe(1);
  });
});

describe('storage errors', () => {
  it('explains a newer-version database without deleting anything', () => {
    const e = new Error('x');
    e.name = 'VersionError';
    render(<StorageErrorScreen error={e} />);
    expect(screen.getByText('Não foi possível abrir seus dados')).toBeTruthy();
    expect(screen.getByText(/versão mais nova/)).toBeTruthy();
  });
});

describe('offline', () => {
  it('core flows never call the network', async () => {
    const calls: string[] = [];
    const orig = globalThis.fetch;
    globalThis.fetch = ((input: RequestInfo | URL) => {
      calls.push(String(input));
      return Promise.reject(new Error('offline'));
    }) as typeof fetch;
    try {
      await setup();
      await addFoodEntry({ day: today(), slot: 'lunch', food: (await db.foods.toArray())[0]!, quantity: 100 });
      await addWater(today(), 200);
      await logWeight({ day: today(), weightKg: 80.5 });
      await doWorkout();
      renderApp();
      await screen.findByText('Esta semana');
      await waitFor(() => expect(screen.getByRole('link', { name: 'Ver treino' })).toBeTruthy());
    } finally {
      globalThis.fetch = orig;
    }
    expect(calls).toEqual([]);
  });
});
