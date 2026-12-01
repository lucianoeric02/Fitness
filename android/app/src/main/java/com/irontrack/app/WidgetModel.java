package com.irontrack.app;

import java.util.Calendar;
import java.util.Locale;

/** Pure formatting/date helpers for the home-screen widget (unit-tested, no Android APIs). */
final class WidgetModel {
    private WidgetModel() {}

    /** Local day key (YYYY-MM-DD) honouring the configured day start, same rule as the app's toDayKey. */
    static String dayKey(Calendar now, int dayStartHour) {
        Calendar c = (Calendar) now.clone();
        c.add(Calendar.HOUR_OF_DAY, -Math.max(0, Math.min(23, dayStartHour)));
        return String.format(Locale.ROOT, "%04d-%02d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }

    /** Next moment the day key changes (next day start), in epoch millis. */
    static long nextDayStart(Calendar now, int dayStartHour) {
        Calendar c = (Calendar) now.clone();
        c.set(Calendar.HOUR_OF_DAY, Math.max(0, Math.min(23, dayStartHour)));
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        if (!c.after(now)) c.add(Calendar.DAY_OF_MONTH, 1);
        return c.getTimeInMillis();
    }

    /** pt-BR integer with thousands separator: 2200 -> "2.200". */
    static String integer(long n) {
        String digits = Long.toString(Math.abs(n));
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < digits.length(); i++) {
            if (i > 0 && (digits.length() - i) % 3 == 0) out.append('.');
            out.append(digits.charAt(i));
        }
        return (n < 0 ? "-" : "") + out;
    }

    /** Millilitres as litres with one decimal, pt-BR: 1500 -> "1,5", 3000 -> "3". */
    static String liters(long ml) {
        long tenths = Math.round(ml / 100.0);
        long whole = tenths / 10;
        long frac = Math.abs(tenths % 10);
        return frac == 0 ? integer(whole) : integer(whole) + "," + frac;
    }

    /** Progress 0..100 of value against target; 0 without a valid target. */
    static int percent(double value, double target) {
        if (!(target > 0) || !(value > 0)) return 0;
        return (int) Math.max(0, Math.min(100, Math.round(value / target * 100)));
    }

    static String workoutLine(String state, String name, boolean stale) {
        if (stale) return "Abra o app para atualizar o treino";
        boolean hasName = name != null && !name.isEmpty();
        switch (state == null ? "" : state) {
            case "active": return "Em andamento · " + (hasName ? name : "treino");
            case "done": return "Concluído · " + (hasName ? name : "treino");
            case "planned": return hasName ? "Hoje · " + name : "Dia de treino";
            case "next": return hasName ? "Próximo · " + name : "Sem rotina";
            case "rest": return hasName ? "Descanso · próximo: " + name : "Descanso hoje";
            default: return "Crie uma rotina";
        }
    }
}
