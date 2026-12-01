import type { DayKey } from '@/lib/dates';
import type { SetRecord } from '@/domain/models';
import { estimateOneRepMax, newRecords, type PrKind } from './workout';

export interface RecordEvent {
  sessionId: string;
  day: DayKey;
  exerciseId: string;
  exercise: string;
  kinds: PrKind[];
  /** Best e1RM of that session (for display). */
  e1rm: number;
}

type SessionLike = { id: string; day: DayKey; startedAt: string; status: string };
type ItemLike = { id: string; sessionId: string; exerciseId: string; exerciseName: string };
type SetLike = Pick<SetRecord, 'sessionExerciseId' | 'kind' | 'weightKg' | 'reps' | 'completedAt'>;

/**
 * Personal-record events across all completed sessions (single definition
 * used by the session summary, Progress and the weekly report): a session
 * sets a record for an exercise when it beats every earlier completed
 * session in heaviest load, best estimated 1RM or most reps at ≥ load.
 */
export function recordEvents(sessions: ReadonlyArray<SessionLike>, items: ReadonlyArray<ItemLike>, sets: ReadonlyArray<SetLike>): RecordEvent[] {
  const done = sessions.filter((s) => s.status === 'completed').sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1));
  const order = new Map(done.map((s, i) => [s.id, i]));
  const setsByItem = new Map<string, SetLike[]>();
  for (const s of sets) setsByItem.set(s.sessionExerciseId, [...(setsByItem.get(s.sessionExerciseId) ?? []), s]);
  const byExercise = new Map<string, ItemLike[]>();
  for (const i of items) if (order.has(i.sessionId)) byExercise.set(i.exerciseId, [...(byExercise.get(i.exerciseId) ?? []), i]);

  const out: RecordEvent[] = [];
  for (const [exerciseId, list] of byExercise) {
    const sorted = [...list].sort((a, b) => order.get(a.sessionId)! - order.get(b.sessionId)!);
    const history: SetLike[] = [];
    for (const item of sorted) {
      const current = (setsByItem.get(item.id) ?? []).filter((s) => s.completedAt);
      const kinds = newRecords(history, current);
      if (kinds.length) {
        const session = done[order.get(item.sessionId)!]!;
        const e1rm = current.reduce((b, s) => (s.kind !== 'warmup' && s.weightKg > 0 ? Math.max(b, estimateOneRepMax(s.weightKg, s.reps)) : b), 0);
        out.push({ sessionId: session.id, day: session.day, exerciseId, exercise: item.exerciseName, kinds, e1rm });
      }
      history.push(...current);
    }
  }
  return out.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
}
