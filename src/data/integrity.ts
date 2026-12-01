import { db } from '@/data/db';
import { isDayKey, nowIso } from '@/lib/dates';
import type { BodyWeightEntry, Exercise, FoodEntry, Goal, SessionExercise, SetRecord, TemplateExercise, WaterEntry, WorkoutSession, WorkoutTemplate } from '@/domain/models';

/**
 * Data integrity audit. `checkIntegrity` only reads. `repairIntegrity`
 * applies the safe fixes in one transaction and only when the user asks —
 * nothing is changed silently.
 */
export interface IntegrityIssue {
  key: string;
  label: string;
  count: number;
  /** What the repair does; undefined when it can only be reported. */
  fix?: string;
}

interface Snapshot {
  sets: SetRecord[];
  items: SessionExercise[];
  sessions: WorkoutSession[];
  templates: WorkoutTemplate[];
  templateItems: TemplateExercise[];
  exercises: Exercise[];
  weights: BodyWeightEntry[];
  goals: Goal[];
  food: FoodEntry[];
  water: WaterEntry[];
}

async function snapshot(): Promise<Snapshot> {
  const [sets, items, sessions, templates, templateItems, exercises, weights, goals, food, water] = await Promise.all([
    db.sets.toArray(),
    db.sessionExercises.toArray(),
    db.workoutSessions.toArray(),
    db.workoutTemplates.toArray(),
    db.templateExercises.toArray(),
    db.exercises.toArray(),
    db.bodyWeights.toArray(),
    db.goals.toArray(),
    db.foodEntries.toArray(),
    db.waterEntries.toArray(),
  ]);
  return { sets, items, sessions, templates, templateItems, exercises, weights, goals, food, water };
}

function analyse(s: Snapshot) {
  const sessionIds = new Set(s.sessions.map((x) => x.id));
  const itemIds = new Set(s.items.map((x) => x.id));
  const templateIds = new Set(s.templates.map((x) => x.id));
  const exerciseIds = new Set(s.exercises.map((x) => x.id));

  const orphanItems = s.items.filter((i) => !sessionIds.has(i.sessionId));
  const orphanItemIds = new Set(orphanItems.map((i) => i.id));
  const orphanSets = s.sets.filter((x) => !sessionIds.has(x.sessionId) || !itemIds.has(x.sessionExerciseId) || orphanItemIds.has(x.sessionExerciseId));
  const orphanTemplateItems = s.templateItems.filter((t) => !templateIds.has(t.templateId) || !exerciseIds.has(t.exerciseId));

  const byDay = new Map<string, typeof s.weights>();
  for (const w of s.weights) byDay.set(w.day, [...(byDay.get(w.day) ?? []), w]);
  const duplicateWeights = [...byDay.values()].filter((l) => l.length > 1).flatMap((l) => [...l].sort((a, b) => (a.measuredAt < b.measuredAt ? 1 : -1)).slice(1));

  const activePrimaries = s.goals.filter((g) => g.isPrimary && g.status === 'active').sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  const extraPrimaries = activePrimaries.slice(1);
  const inactivePrimaries = s.goals.filter((g) => g.isPrimary && g.status !== 'active');

  const active = s.sessions.filter((x) => x.status === 'in_progress').sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  const extraActive = active.slice(1);

  const badDays = [...s.food, ...s.water, ...s.weights, ...s.sessions].filter((r) => !isDayKey(r.day));
  const badFood = s.food.filter((e) => !(e.grams > 0) || !['kcal', 'proteinG', 'carbsG', 'fatG'].every((k) => Number.isFinite(e.nutrients?.[k as 'kcal'])));

  return { orphanItems, orphanSets, orphanTemplateItems, duplicateWeights, extraPrimaries, inactivePrimaries, extraActive, badDays, badFood };
}

export async function checkIntegrity(): Promise<IntegrityIssue[]> {
  const a = analyse(await snapshot());
  const issues: IntegrityIssue[] = [
    { key: 'orphanSets', label: 'Séries sem treino correspondente', count: a.orphanSets.length, fix: 'remover as séries órfãs' },
    { key: 'orphanItems', label: 'Exercícios de treino sem sessão', count: a.orphanItems.length, fix: 'remover os registros órfãos' },
    { key: 'orphanTemplateItems', label: 'Exercícios de rotina sem rotina ou exercício', count: a.orphanTemplateItems.length, fix: 'remover da rotina' },
    { key: 'duplicateWeights', label: 'Pesagens duplicadas no mesmo dia', count: a.duplicateWeights.length, fix: 'manter a pesagem mais recente de cada dia' },
    { key: 'extraPrimaries', label: 'Mais de um objetivo principal', count: a.extraPrimaries.length, fix: 'manter como principal o editado por último' },
    { key: 'inactivePrimaries', label: 'Objetivo pausado/concluído marcado como principal', count: a.inactivePrimaries.length, fix: 'desmarcar como principal' },
    { key: 'extraActive', label: 'Mais de um treino em andamento', count: a.extraActive.length, fix: 'manter o mais recente; os outros ficam descartados (séries preservadas no banco)' },
    { key: 'badDays', label: 'Registros com data inválida', count: a.badDays.length },
    { key: 'badFood', label: 'Registros de alimentação com valores inválidos', count: a.badFood.length },
  ];
  return issues.filter((i) => i.count > 0);
}

/** Applies all repairable fixes atomically. Returns how many records changed. */
export async function repairIntegrity(): Promise<number> {
  return db.transaction('rw', [db.sets, db.sessionExercises, db.workoutSessions, db.workoutTemplates, db.templateExercises, db.exercises, db.bodyWeights, db.goals, db.foodEntries, db.waterEntries], async () => {
    const a = analyse(await snapshot());
    const now = nowIso();
    await db.sets.bulkDelete(a.orphanSets.map((x) => x.id));
    await db.sessionExercises.bulkDelete(a.orphanItems.map((x) => x.id));
    await db.templateExercises.bulkDelete(a.orphanTemplateItems.map((x) => x.id));
    await db.bodyWeights.bulkDelete(a.duplicateWeights.map((x) => x.id));
    for (const g of [...a.extraPrimaries, ...a.inactivePrimaries]) await db.goals.update(g.id, { isPrimary: false, updatedAt: now });
    for (const s of a.extraActive) await db.workoutSessions.update(s.id, { status: 'discarded', updatedAt: now });
    return a.orphanSets.length + a.orphanItems.length + a.orphanTemplateItems.length + a.duplicateWeights.length + a.extraPrimaries.length + a.inactivePrimaries.length + a.extraActive.length;
  });
}
