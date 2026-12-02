package com.lovedaily.timetable;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import com.getcapacitor.JSObject;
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

    @PluginMethod
    public void requestPin(PluginCall call) {
        JSObject ret = new JSObject();
        Context ctx = getContext();
        if (ctx != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
            if (mgr != null && mgr.isRequestPinAppWidgetSupported()) {
                ComponentName provider = new ComponentName(ctx, TimetableWidgetProvider.class);
                boolean ok = mgr.requestPinAppWidget(provider, null, null);
                ret.put("supported", true);
                ret.put("requested", ok);
                call.resolve(ret);
                return;
            }
        }
        ret.put("supported", false);
        ret.put("requested", false);
        call.resolve(ret);
    }

    @PluginMethod
    public void openMail(PluginCall call) {
        JSObject ret = new JSObject();
        Context ctx = getContext();
        String to = call.getString("to", "2675150339@qq.com");
        String subject = call.getString("subject", "");
        String body = call.getString("body", "");
        if (ctx != null) {
            try {
                String mailto = "mailto:" + Uri.encode(to)
                    + "?subject=" + Uri.encode(subject)
                    + "&body=" + Uri.encode(body);
                Intent intent = new Intent(Intent.ACTION_SENDTO, Uri.parse(mailto));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
                ret.put("opened", true);
                call.resolve(ret);
                return;
            } catch (Exception ignored) {
                // fallback below
            }
        }
        ret.put("opened", false);
        call.resolve(ret);
    }

    @PluginMethod
    public void openUrl(PluginCall call) {
        JSObject ret = new JSObject();
        Context ctx = getContext();
        String url = call.getString("url", "");
        if (ctx != null && url != null && !url.trim().isEmpty()) {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url.trim()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
                ret.put("opened", true);
                call.resolve(ret);
                return;
            } catch (Exception ignored) {
                // fallback below
            }
        }
        ret.put("opened", false);
        call.resolve(ret);
    }
}
