import { isDayKey } from '@/lib/dates';
import type { TableName } from './db';

/**
 * Structural checks for imported records (backups). Returns a pt-BR reason
 * for the first problem of a row, or null when the row is acceptable.
 */
type Row = Record<string, unknown>;
type Check = (r: Row) => string | null;

const num = (v: unknown, min = 0) => typeof v === 'number' && Number.isFinite(v) && v >= min;
const str = (v: unknown) => typeof v === 'string' && v.length > 0;
const day = (r: Row) => (isDayKey(r.day) ? null : 'data inválida');
const all =
  (...checks: Check[]): Check =>
  (r) => {
    for (const c of checks) {
      const e = c(r);
      if (e) return e;
    }
    return null;
  };
const need = (field: string, ok: (v: unknown) => boolean, why: string): Check => (r) => (ok(r[field]) ? null : why);
const nutrients: Check = (r) => {
  const n = r.nutrients as Row | undefined;
  return n && ['kcal', 'proteinG', 'carbsG', 'fatG'].every((k) => num(n[k])) ? null : 'nutrientes inválidos';
};

export const RECORD_CHECKS: Partial<Record<TableName, Check>> = {
  profile: need('name', str, 'perfil sem nome'),
  nutritionTargets: all((r) => (isDayKey(r.effectiveFrom) ? null : 'data de início inválida'), need('kcal', (v) => num(v, 1), 'calorias inválidas')),
  foods: all(need('name', str, 'alimento sem nome'), (r) => (r.per100g && typeof r.per100g === 'object' ? null : 'valores nutricionais ausentes')),
  foodEntries: all(day, need('grams', (v) => num(v) && (v as number) > 0, 'quantidade inválida'), nutrients),
  waterEntries: all(day, need('amountMl', (v) => num(v) && (v as number) > 0, 'quantidade de água inválida')),
  bodyWeights: all(day, need('weightKg', (v) => num(v) && (v as number) > 0, 'peso inválido')),
  measurements: all(day, need('valueCm', (v) => num(v) && (v as number) > 0, 'medida inválida')),
  bodyComposition: day,
  goals: all(need('kind', str, 'meta sem categoria'), need('targetValue', (v) => num(v), 'alvo inválido')),
  exercises: need('name', str, 'exercício sem nome'),
  workoutTemplates: need('name', str, 'rotina sem nome'),
  templateExercises: all(need('templateId', str, 'sem rotina'), need('exerciseId', str, 'sem exercício')),
  workoutSessions: all(day, need('startedAt', str, 'sem horário de início')),
  sessionExercises: all(need('sessionId', str, 'sem sessão'), need('exerciseId', str, 'sem exercício')),
  sets: all(need('sessionId', str, 'sem sessão'), need('sessionExerciseId', str, 'sem exercício da sessão'), need('weightKg', (v) => num(v), 'carga inválida'), need('reps', (v) => num(v), 'repetições inválidas')),
  dayPlans: day,
  reminders: all(need('time', (v) => typeof v === 'string' && /^\d{2}:\d{2}$/.test(v), 'horário inválido'), need('days', Array.isArray, 'dias inválidos')),
};

export const TABLE_LABELS: Partial<Record<TableName, string>> = {
  profile: 'Perfil',
  nutritionTargets: 'Metas diárias',
  foods: 'Alimentos',
  foodEntries: 'Registros de alimentação',
  waterEntries: 'Água',
  bodyWeights: 'Pesagens',
  measurements: 'Medidas',
  bodyComposition: 'Composição',
  goals: 'Objetivos',
  exercises: 'Exercícios',
  workoutTemplates: 'Rotinas',
  templateExercises: 'Exercícios das rotinas',
  workoutSessions: 'Treinos',
  sessionExercises: 'Exercícios dos treinos',
  sets: 'Séries',
  dayPlans: 'Planejamento',
  reminders: 'Lembretes',
};
