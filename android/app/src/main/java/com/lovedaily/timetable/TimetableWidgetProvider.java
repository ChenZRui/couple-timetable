package com.lovedaily.timetable;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

public class TimetableWidgetProvider extends AppWidgetProvider {

    private static final String[] WEEKDAYS = {"周一", "周二", "周三", "周四", "周五", "周六", "周日"};

    private static class TimedCourse {
        String name;
        String room;
        int startMin;
        int endMin;
        String startStr;
        String endStr;
    }

    public static void updateAll(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        ComponentName cn = new ComponentName(context, TimetableWidgetProvider.class);
        int[] ids = mgr.getAppWidgetIds(cn);
        if (ids != null && ids.length > 0) {
            for (int id : ids) {
                updateWidget(context, mgr, id);
            }
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            updateWidget(context, appWidgetManager, id);
        }
    }

    private static void updateWidget(Context context, AppWidgetManager mgr, int widgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_timetable);

        Intent launch = new Intent(context, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(
            context, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, pi);

        Calendar now = Calendar.getInstance();
        int month = now.get(Calendar.MONTH) + 1;
        int day = now.get(Calendar.DAY_OF_MONTH);
        int wd = weekdayOf(now);
        int nowMin = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);

        SharedPreferences prefs = context.getSharedPreferences(WidgetBridgePlugin.PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(WidgetBridgePlugin.KEY_SNAPSHOT, null);

        if (raw == null || raw.isEmpty()) {
            views.setTextViewText(R.id.widget_title, "💗 恋爱课表");
            views.setTextViewText(R.id.widget_date, month + "/" + day + " " + WEEKDAYS[wd - 1]);
            views.setTextViewText(R.id.widget_ta_status, "打开 App 导入课表后自动同步到桌面");
            views.setViewVisibility(R.id.widget_empty, View.VISIBLE);
            views.setTextViewText(R.id.widget_empty, "点击打开恋爱课表");
            hideRows(views);
            mgr.updateAppWidget(widgetId, views);
            return;
        }

        try {
            JSONObject snap = new JSONObject(raw);
            String meTermStart = snap.optString("meTermStart", "");
            int meWeek = weekOf(meTermStart, now);
            String weekLabel = meWeek >= 1 ? (" · 第" + meWeek + "周") : "";
            views.setTextViewText(R.id.widget_title, "💗 恋爱课表");
            views.setTextViewText(R.id.widget_date, month + "/" + day + " " + WEEKDAYS[wd - 1] + weekLabel);

            boolean hasPartner = snap.optBoolean("hasPartner", false);
            if (hasPartner) {
                String taName = snap.optString("taName", "TA");
                String taAvatar = snap.optString("taAvatar", "🐻");
                int taWeek = weekOf(snap.optString("taTermStart", meTermStart), now);
                List<TimedCourse> taToday = todayCourses(
                    snap.optJSONArray("taCourses"),
                    snap.optJSONArray("taPeriods"),
                    taWeek,
                    wd
                );
                views.setTextViewText(R.id.widget_ta_status, taAvatar + " " + taName + "：" + statusText(taToday, nowMin));
            } else {
                views.setTextViewText(R.id.widget_ta_status, "💞 还没有绑定 TA，点此去配对");
            }

            List<TimedCourse> myToday = todayCourses(
                snap.optJSONArray("meCourses"),
                snap.optJSONArray("mePeriods"),
                meWeek,
                wd
            );
            // 优先展示未结束的课；若今天课已全结束则显示提示
            List<TimedCourse> upcoming = new ArrayList<>();
            for (TimedCourse tc : myToday) {
                if (tc.endMin > nowMin) upcoming.add(tc);
            }

            if (myToday.isEmpty()) {
                views.setViewVisibility(R.id.widget_empty, View.VISIBLE);
                views.setTextViewText(R.id.widget_empty, "今天没课，自由的一天 ✨");
                hideRows(views);
            } else if (upcoming.isEmpty()) {
                views.setViewVisibility(R.id.widget_empty, View.VISIBLE);
                views.setTextViewText(R.id.widget_empty, "今天的 " + myToday.size() + " 节课已全部上完 🎉");
                hideRows(views);
            } else {
                views.setViewVisibility(R.id.widget_empty, View.GONE);
                int[] rowIds = {R.id.widget_row_1, R.id.widget_row_2, R.id.widget_row_3};
                int[] timeIds = {R.id.widget_time_1, R.id.widget_time_2, R.id.widget_time_3};
                int[] nameIds = {R.id.widget_name_1, R.id.widget_name_2, R.id.widget_name_3};
                for (int i = 0; i < 3; i++) {
                    if (i < upcoming.size()) {
                        TimedCourse tc = upcoming.get(i);
                        views.setViewVisibility(rowIds[i], View.VISIBLE);
                        boolean active = tc.startMin <= nowMin && nowMin < tc.endMin;
                        views.setTextViewText(timeIds[i], (active ? "上课中 " : "") + tc.startStr + "-" + tc.endStr);
                        String label = tc.name + (tc.room != null && !tc.room.isEmpty() ? (" · " + tc.room) : "");
                        views.setTextViewText(nameIds[i], label);
                    } else {
                        views.setViewVisibility(rowIds[i], View.GONE);
                    }
                }
            }
        } catch (Exception e) {
            views.setViewVisibility(R.id.widget_empty, View.VISIBLE);
            views.setTextViewText(R.id.widget_empty, "点击打开 App 刷新课表");
            hideRows(views);
        }

        mgr.updateAppWidget(widgetId, views);
    }

    private static void hideRows(RemoteViews views) {
        views.setViewVisibility(R.id.widget_row_1, View.GONE);
        views.setViewVisibility(R.id.widget_row_2, View.GONE);
        views.setViewVisibility(R.id.widget_row_3, View.GONE);
    }

    private static int weekdayOf(Calendar cal) {
        int dow = cal.get(Calendar.DAY_OF_WEEK); // 1=Sun, 2=Mon..7=Sat
        return dow == Calendar.SUNDAY ? 7 : (dow - 1);
    }

    private static Calendar mondayOf(Calendar src) {
        Calendar c = (Calendar) src.clone();
        c.set(Calendar.HOUR_OF_DAY, 0);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        int wd = weekdayOf(c);
        c.add(Calendar.DAY_OF_MONTH, -(wd - 1));
        return c;
    }

    private static int weekOf(String termStart, Calendar now) {
        if (termStart == null || !termStart.matches("\\d{4}-\\d{2}-\\d{2}")) return 1;
        String[] parts = termStart.split("-");
        Calendar start = Calendar.getInstance();
        start.set(Integer.parseInt(parts[0]), Integer.parseInt(parts[1]) - 1, Integer.parseInt(parts[2]), 0, 0, 0);
        start.set(Calendar.MILLISECOND, 0);
        long diffDays = Math.round((mondayOf(now).getTimeInMillis() - mondayOf(start).getTimeInMillis()) / 86400000.0);
        return (int) Math.floor(diffDays / 7.0) + 1;
    }

    private static int toMinutes(String hhmm) {
        if (hhmm == null) return 0;
        String[] p = hhmm.split(":");
        if (p.length < 2) return 0;
        try {
            return Integer.parseInt(p[0]) * 60 + Integer.parseInt(p[1]);
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private static List<TimedCourse> todayCourses(JSONArray courses, JSONArray periods, int week, int wd) {
        List<TimedCourse> list = new ArrayList<>();
        if (courses == null || periods == null || periods.length() == 0) return list;
        for (int i = 0; i < courses.length(); i++) {
            JSONObject c = courses.optJSONObject(i);
            if (c == null || c.optInt("weekday", 0) != wd) continue;
            JSONArray weeks = c.optJSONArray("weeks");
            boolean inWeek = false;
            if (weeks != null) {
                for (int w = 0; w < weeks.length(); w++) {
                    if (weeks.optInt(w, -1) == week) {
                        inWeek = true;
                        break;
                    }
                }
            }
            if (!inWeek) continue;
            int sIdx = Math.max(0, c.optInt("start", 1) - 1);
            int eIdx = Math.min(periods.length() - 1, Math.max(sIdx, c.optInt("end", sIdx + 1) - 1));
            JSONObject ps = periods.optJSONObject(sIdx);
            JSONObject pe = periods.optJSONObject(eIdx);
            if (ps == null || pe == null) continue;
            TimedCourse tc = new TimedCourse();
            tc.name = c.optString("name", "");
            tc.room = c.optString("room", "");
            tc.startStr = ps.optString("start", "08:00");
            tc.endStr = pe.optString("end", "08:45");
            tc.startMin = toMinutes(tc.startStr);
            tc.endMin = toMinutes(tc.endStr);
            list.add(tc);
        }
        Collections.sort(list, Comparator.comparingInt(a -> a.startMin));
        return list;
    }

    private static String humanMin(int mins) {
        int m = Math.max(1, mins);
        if (m < 60) return m + "分钟";
        int h = m / 60;
        int r = m % 60;
        return r > 0 ? String.format(Locale.CHINA, "%d小时%d分", h, r) : (h + "小时");
    }

    private static String statusText(List<TimedCourse> list, int nowMin) {
        if (list.isEmpty()) return "今天没课 ✨";
        for (TimedCourse tc : list) {
            if (tc.startMin <= nowMin && nowMin < tc.endMin) {
                return "正在上《" + tc.name + "》· 还有" + humanMin(tc.endMin - nowMin) + "下课";
            }
        }
        for (TimedCourse tc : list) {
            if (tc.startMin > nowMin) {
                return humanMin(tc.startMin - nowMin) + "后上《" + tc.name + "》";
            }
        }
        return "今天的课上完啦 🎉";
    }
}
