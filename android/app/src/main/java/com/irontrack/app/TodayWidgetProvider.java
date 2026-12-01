package com.irontrack.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.util.Calendar;
import org.json.JSONObject;

/**
 * "Hoje" home-screen widget: workout, calories, water and main goal.
 *
 * Data comes only from the snapshot the app pushes (IronWidgetPlugin).
 * Refresh happens when the app writes data, when the launcher asks
 * (placement/resize/reboot) and once at the start of each day (inexact,
 * non-wakeup alarm) so yesterday's totals are never shown as today's.
 * There is no periodic polling.
 */
public class TodayWidgetProvider extends AppWidgetProvider {
    private static final String PREFS = "iron_widget";
    private static final String KEY_SNAPSHOT = "snapshot";
    static final String ACTION_DAY_TICK = "com.irontrack.app.WIDGET_DAY_TICK";

    static void saveSnapshot(Context ctx, String json) {
        prefs(ctx).edit().putString(KEY_SNAPSHOT, json).apply();
    }

    static void refreshAll(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, TodayWidgetProvider.class));
        for (int id : ids) render(ctx, mgr, id);
        if (ids.length > 0) scheduleDayTick(ctx);
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) render(ctx, mgr, id);
        scheduleDayTick(ctx);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager mgr, int id, Bundle options) {
        render(ctx, mgr, id);
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String action = intent.getAction();
        if (ACTION_DAY_TICK.equals(action) || Intent.ACTION_TIME_CHANGED.equals(action) || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            refreshAll(ctx);
            return;
        }
        super.onReceive(ctx, intent);
    }

    @Override
    public void onDisabled(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(dayTickIntent(ctx));
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONObject snapshot(Context ctx) {
        String raw = prefs(ctx).getString(KEY_SNAPSHOT, null);
        if (raw == null) return null;
        try {
            JSONObject o = new JSONObject(raw);
            return o.optInt("v") == 1 ? o : null;
        } catch (Exception e) {
            return null;
        }
    }

    private static void render(Context ctx, AppWidgetManager mgr, int id) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_today);
        v.setOnClickPendingIntent(R.id.widget_root, openApp(ctx, "/", 0));
        v.setOnClickPendingIntent(R.id.widget_workout, openApp(ctx, "/treino", 1));
        v.setOnClickPendingIntent(R.id.widget_kcal, openApp(ctx, "/nutricao", 2));
        v.setOnClickPendingIntent(R.id.widget_water, openApp(ctx, "/mais/hidratacao", 3));
        v.setOnClickPendingIntent(R.id.widget_goal, openApp(ctx, "/mais/objetivos", 4));

        JSONObject s = snapshot(ctx);
        if (s == null) {
            v.setTextViewText(R.id.widget_workout_text, "Abra o Iron Track para carregar seus dados");
            v.setTextViewText(R.id.widget_kcal_value, "—");
            v.setProgressBar(R.id.widget_kcal_bar, 100, 0, false);
            v.setTextViewText(R.id.widget_water_value, "—");
            v.setProgressBar(R.id.widget_water_bar, 100, 0, false);
            v.setViewVisibility(R.id.widget_goal, View.GONE);
            mgr.updateAppWidget(id, v);
            return;
        }

        int dayStartHour = s.optInt("dayStartHour", 0);
        boolean stale = !WidgetModel.dayKey(Calendar.getInstance(), dayStartHour).equals(s.optString("day"));

        JSONObject w = s.optJSONObject("workout");
        String state = w == null ? "none" : w.optString("state", "none");
        String name = w == null || w.isNull("name") ? null : w.optString("name");
        v.setTextViewText(R.id.widget_workout_text, WidgetModel.workoutLine(state, name, stale));

        JSONObject k = s.optJSONObject("kcal");
        long kcal = stale || k == null ? 0 : k.optLong("consumed");
        double kcalTarget = k == null || k.isNull("target") ? 0 : k.optDouble("target", 0);
        v.setTextViewText(R.id.widget_kcal_value, kcalTarget > 0
                ? WidgetModel.integer(kcal) + " / " + WidgetModel.integer(Math.round(kcalTarget)) + " kcal"
                : WidgetModel.integer(kcal) + " kcal");
        v.setProgressBar(R.id.widget_kcal_bar, 100, WidgetModel.percent(kcal, kcalTarget), false);

        JSONObject a = s.optJSONObject("water");
        long ml = stale || a == null ? 0 : a.optLong("consumedMl");
        double mlTarget = a == null || a.isNull("targetMl") ? 0 : a.optDouble("targetMl", 0);
        v.setTextViewText(R.id.widget_water_value, mlTarget > 0
                ? WidgetModel.liters(ml) + " / " + WidgetModel.liters(Math.round(mlTarget)) + " L"
                : WidgetModel.liters(ml) + " L");
        v.setProgressBar(R.id.widget_water_bar, 100, WidgetModel.percent(ml, mlTarget), false);

        JSONObject g = s.optJSONObject("goal");
        Bundle opts = mgr.getAppWidgetOptions(id);
        int heightDp = opts == null ? 0 : opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        boolean roomForGoal = heightDp == 0 || heightDp >= 140; // lowest priority: hidden when the widget is short
        if (g != null && roomForGoal) {
            v.setViewVisibility(R.id.widget_goal, View.VISIBLE);
            v.setTextViewText(R.id.widget_goal_title, g.optString("title"));
            boolean hasPct = !g.isNull("pct");
            v.setTextViewText(R.id.widget_goal_value, hasPct ? g.optInt("pct") + "%" : "—");
            v.setProgressBar(R.id.widget_goal_bar, 100, hasPct ? Math.max(0, Math.min(100, g.optInt("pct"))) : 0, false);
        } else {
            v.setViewVisibility(R.id.widget_goal, View.GONE);
        }
        mgr.updateAppWidget(id, v);
    }

    private static PendingIntent openApp(Context ctx, String route, int requestCode) {
        Intent i = new Intent(ctx, MainActivity.class);
        i.setAction(Intent.ACTION_MAIN);
        i.addCategory(Intent.CATEGORY_LAUNCHER);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (!"/".equals(route)) i.putExtra(IronWidgetPlugin.EXTRA_ROUTE, route);
        return PendingIntent.getActivity(ctx, 7100 + requestCode, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static PendingIntent dayTickIntent(Context ctx) {
        Intent i = new Intent(ctx, TodayWidgetProvider.class).setAction(ACTION_DAY_TICK);
        return PendingIntent.getBroadcast(ctx, 7199, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** One inexact, non-wakeup alarm at the next day start: delivered when the phone is next awake. */
    private static void scheduleDayTick(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        JSONObject s = snapshot(ctx);
        int dayStartHour = s == null ? 0 : s.optInt("dayStartHour", 0);
        am.set(AlarmManager.RTC, WidgetModel.nextDayStart(Calendar.getInstance(), dayStartHour), dayTickIntent(ctx));
    }
}
