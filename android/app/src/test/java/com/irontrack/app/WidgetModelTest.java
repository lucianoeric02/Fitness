package com.irontrack.app;

import static org.junit.Assert.assertEquals;

import java.util.Calendar;
import java.util.GregorianCalendar;
import org.junit.Test;

public class WidgetModelTest {
    private static Calendar at(int y, int m, int d, int h, int min) {
        return new GregorianCalendar(y, m - 1, d, h, min);
    }

    @Test
    public void dayKeyHonoursDayStart() {
        assertEquals("2026-12-01", WidgetModel.dayKey(at(2026, 12, 1, 0, 30), 0));
        assertEquals("2026-11-30", WidgetModel.dayKey(at(2026, 12, 1, 1, 30), 3));
        assertEquals("2026-12-01", WidgetModel.dayKey(at(2026, 12, 1, 3, 0), 3));
        assertEquals("2026-12-31", WidgetModel.dayKey(at(2027, 1, 1, 2, 0), 3));
    }

    @Test
    public void nextDayStartIsTheNextBoundary() {
        assertEquals(at(2026, 12, 2, 0, 0).getTimeInMillis(), WidgetModel.nextDayStart(at(2026, 12, 1, 22, 0), 0));
        assertEquals(at(2026, 12, 1, 3, 0).getTimeInMillis(), WidgetModel.nextDayStart(at(2026, 12, 1, 1, 0), 3));
        assertEquals(at(2026, 12, 2, 3, 0).getTimeInMillis(), WidgetModel.nextDayStart(at(2026, 12, 1, 3, 0), 3));
    }

    @Test
    public void formatsPtBr() {
        assertEquals("0", WidgetModel.integer(0));
        assertEquals("950", WidgetModel.integer(950));
        assertEquals("2.200", WidgetModel.integer(2200));
        assertEquals("1.234.567", WidgetModel.integer(1234567));
        assertEquals("1,5", WidgetModel.liters(1500));
        assertEquals("3", WidgetModel.liters(3000));
        assertEquals("0,3", WidgetModel.liters(250));
        assertEquals("0", WidgetModel.liters(0));
    }

    @Test
    public void percentIsClamped() {
        assertEquals(50, WidgetModel.percent(1100, 2200));
        assertEquals(100, WidgetModel.percent(3000, 2200));
        assertEquals(0, WidgetModel.percent(500, 0));
        assertEquals(0, WidgetModel.percent(0, 2200));
    }

    @Test
    public void workoutLines() {
        assertEquals("Em andamento · Treino A", WidgetModel.workoutLine("active", "Treino A", false));
        assertEquals("Concluído · Treino A", WidgetModel.workoutLine("done", "Treino A", false));
        assertEquals("Hoje · Treino B", WidgetModel.workoutLine("planned", "Treino B", false));
        assertEquals("Próximo · Treino B", WidgetModel.workoutLine("next", "Treino B", false));
        assertEquals("Descanso hoje", WidgetModel.workoutLine("rest", null, false));
        assertEquals("Crie uma rotina", WidgetModel.workoutLine("none", null, false));
        assertEquals("Abra o app para atualizar o treino", WidgetModel.workoutLine("planned", "Treino B", true));
    }
}
