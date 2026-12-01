/**
 * Record migrations, shared by the IndexedDB schema upgrades (db.ts) and by
 * backup import (backup.ts), so a backup from any older schema is brought to
 * the current shape exactly like the live database would be.
 */
type Row = Record<string, unknown>;

/** v2: goal statuses/kinds revised. */
export function migrateGoalV1(g: Row): Row {
  const statusMap: Record<string, string> = { achieved: 'completed', archived: 'paused' };
  const kindMap: Record<string, string> = { lift: 'performance', custom: 'conditioning' };
  return { ...g, status: statusMap[g.status as string] ?? g.status, kind: kindMap[g.kind as string] ?? g.kind };
}

/** v3: routines gain an active flag. */
export function migrateTemplateV3(t: Row): Row {
  return t.active === undefined ? { ...t, active: !t.archivedAt } : t;
}

/** v3: exercises gain prescription defaults. */
export function migrateExerciseV3(e: Row): Row {
  return {
    ...e,
    movementType: e.movementType ?? 'compound',
    defaultSets: e.defaultSets ?? 3,
    repMin: e.repMin ?? 8,
    repMax: e.repMax ?? 12,
    restSec: e.restSec ?? 90,
    alternativeIds: e.alternativeIds ?? [],
    secondaryMuscles: e.secondaryMuscles ?? [],
  };
}

/** v4: foods gain category/unit; template items keep a food-name snapshot. */
export function migrateFoodV4(f: Row): Row {
  return { ...f, category: f.category ?? 'other', unit: f.unit ?? 'g', servings: f.servings ?? [], favorite: f.favorite ?? false };
}

export function migrateMealTemplateV4(t: Row): Row {
  const items = Array.isArray(t.items) ? t.items : [];
  return { ...t, items: items.map((i: Row) => ({ ...i, foodName: i.foodName ?? 'Alimento' })) };
}

/** Applies every migration newer than `fromSchema` to backup tables. */
export function upgradeBackupTables(tables: Record<string, unknown[] | undefined>, fromSchema: number): Record<string, unknown[] | undefined> {
  const out = { ...tables };
  const map = (name: string, fn: (r: Row) => Row) => {
    if (out[name]) out[name] = (out[name] as Row[]).map(fn);
  };
  if (fromSchema < 2) map('goals', migrateGoalV1);
  if (fromSchema < 3) {
    map('workoutTemplates', migrateTemplateV3);
    map('exercises', migrateExerciseV3);
  }
  if (fromSchema < 4) {
    map('foods', migrateFoodV4);
    map('mealTemplates', migrateMealTemplateV4);
  }
  return out;
}
