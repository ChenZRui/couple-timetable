package com.lovedaily.timetable;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {
    public static final String PREFS_NAME = "ct_widget_prefs";
    public static final String KEY_SNAPSHOT = "snapshot";

    @PluginMethod
    public void sync(PluginCall call) {
        String payload = call.getString("payload", "");
        Context ctx = getContext();
        if (ctx != null && payload != null && !payload.isEmpty()) {
            SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putString(KEY_SNAPSHOT, payload).apply();
            TimetableWidgetProvider.updateAll(ctx);
        }
        call.resolve();
    }
}
