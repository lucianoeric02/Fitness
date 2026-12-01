package com.irontrack.app;

import android.content.Context;
import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

/**
 * Local bridge between the web app and the home-screen widget.
 * The app (which owns the data) pushes a small JSON snapshot; native code
 * only stores and renders it. Nothing leaves the device.
 */
@CapacitorPlugin(name = "IronWidget")
public class IronWidgetPlugin extends Plugin {
    static final String EXTRA_ROUTE = "com.irontrack.app.WIDGET_ROUTE";
    private static final int MAX_SNAPSHOT = 16 * 1024;

    @PluginMethod
    public void update(PluginCall call) {
        String snapshot = call.getString("snapshot");
        if (snapshot == null || snapshot.length() > MAX_SNAPSHOT) {
            call.reject("invalid snapshot");
            return;
        }
        try {
            new JSONObject(snapshot); // store only well-formed JSON
        } catch (Exception e) {
            call.reject("invalid snapshot", e);
            return;
        }
        Context ctx = getContext();
        TodayWidgetProvider.saveSnapshot(ctx, snapshot);
        TodayWidgetProvider.refreshAll(ctx);
        call.resolve();
    }

    /** Route of the widget tap that launched the app (cold start); consumed once. */
    @PluginMethod
    public void consumeLaunchRoute(PluginCall call) {
        JSObject ret = new JSObject();
        Intent intent = getActivity() == null ? null : getActivity().getIntent();
        if (intent != null && intent.hasExtra(EXTRA_ROUTE)) {
            boolean fromHistory = (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
            String route = intent.getStringExtra(EXTRA_ROUTE);
            intent.removeExtra(EXTRA_ROUTE);
            if (!fromHistory) ret.put("route", route);
        }
        call.resolve(ret);
    }

    /** Widget tap while the app is already running (warm start). */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent == null || !intent.hasExtra(EXTRA_ROUTE)) return;
        JSObject data = new JSObject();
        data.put("route", intent.getStringExtra(EXTRA_ROUTE));
        intent.removeExtra(EXTRA_ROUTE);
        notifyListeners("navigate", data, true);
    }
}
