package com.lovedaily.timetable;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Bundle;
import android.util.Base64;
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

    public static final String ACTION_REFRESH = "com.lovedaily.timetable.ACTION_WIDGET_REFRESH";
    private static final String[] WEEKDAYS = {"周一", "周二", "周三", "周四", "周五", "周六", "周日"};

    private static class TimedCourse {
        String name;
        String room;
        int startSection;
        int endSection;
        int startMin;
        int endMin;
        String startStr;
        String endStr;
    }

    private static class PersonDigest {
        String tag;
        String summary;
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
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        if (ACTION_REFRESH.equals(action)
            || Intent.ACTION_DATE_CHANGED.equals(action)
            || Intent.ACTION_TIME_CHANGED.equals(action)
            || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            updateAll(context);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            updateWidget(context, appWidgetManager, id);
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions);
        updateWidget(context, appWidgetManager, appWidgetId);
    }

    private static void updateWidget(Context context, AppWidgetManager mgr, int widgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_timetable);

        Intent launch = new Intent(context, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent launchPi = PendingIntent.getActivity(
            context, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, launchPi);

        Intent refreshIntent = new Intent(context, TimetableWidgetProvider.class);
        refreshIntent.setAction(ACTION_REFRESH);
        PendingIntent refreshPi = PendingIntent.getBroadcast(
            context, 1, refreshIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_btn_refresh, refreshPi);

        Bundle opts = mgr.getAppWidgetOptions(widgetId);
        int minH = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 165) : 165;
        int maxRows = (minH > 0 && minH < 140) ? 2 : 3;

        Calendar now = Calendar.getInstance();
        int month = now.get(Calendar.MONTH) + 1;
        int day = now.get(Calendar.DAY_OF_MONTH);
        int wd = weekdayOf(now);
        int nowMin = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);

        Calendar tomorrow = (Calendar) now.clone();
        tomorrow.add(Calendar.DAY_OF_MONTH, 1);
        int tomWd = weekdayOf(tomorrow);

        SharedPreferences prefs = context.getSharedPreferences(WidgetBridgePlugin.PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(WidgetBridgePlugin.KEY_SNAPSHOT, null);

        if (raw == null || raw.isEmpty()) {
            bindAvatar(views, null, "🐰", R.id.widget_me_avatar_img, R.id.widget_me_avatar_txt);
            bindAvatar(views, null, "🐻", R.id.widget_ta_avatar_img, R.id.widget_ta_avatar_txt);
            bindAvatar(views, null, "🐰", R.id.widget_me_card_img, R.id.widget_me_card_emoji);
            bindAvatar(views, null, "🐻", R.id.widget_ta_card_img, R.id.widget_ta_card_emoji);
            views.setTextViewText(R.id.widget_date, month + "月" + day + "日 " + WEEKDAYS[wd - 1]);
            views.setViewVisibility(R.id.widget_milestone, View.GONE);
            views.setTextViewText(R.id.widget_me_name, "我");
            views.setTextViewText(R.id.widget_me_tag, "待同步");
            views.setTextViewText(R.id.widget_me_status, "点此打开导入课表");
            views.setTextViewText(R.id.widget_ta_name, "另一半");
            views.setTextViewText(R.id.widget_ta_tag, "未配对");
            views.setTextViewText(R.id.widget_ta_status, "配对后同步 TA 课表");
            views.setTextViewText(R.id.widget_section_title, "💗 恋爱课表");
            views.setTextViewText(R.id.widget_section_meta, "点击打开 ›");
            showEmptyCard(views, "✨ 打开 App 即可自动同步课表", "支持查看我与 TA 的实时上课状态和明日预告");
            mgr.updateAppWidget(widgetId, views);
            return;
        }

        try {
            JSONObject snap = new JSONObject(raw);
            String meName = snap.optString("meName", "我");
            String meAvatar = snap.optString("meAvatar", "🐰");
            Bitmap meBmp = decodeAvatar(snap.optString("meAvatarPng", ""));
            bindAvatar(views, meBmp, meAvatar, R.id.widget_me_avatar_img, R.id.widget_me_avatar_txt);
            bindAvatar(views, meBmp, meAvatar, R.id.widget_me_card_img, R.id.widget_me_card_emoji);

            String taName = snap.optString("taName", "TA");
            String taAvatar = snap.optString("taAvatar", "🐻");
            Bitmap taBmp = decodeAvatar(snap.optString("taAvatarPng", ""));
            bindAvatar(views, taBmp, taAvatar, R.id.widget_ta_avatar_img, R.id.widget_ta_avatar_txt);
            bindAvatar(views, taBmp, taAvatar, R.id.widget_ta_card_img, R.id.widget_ta_card_emoji);

            String meTermStart = snap.optString("meTermStart", "");
            int meWeek = weekOf(meTermStart, now);
            int meTomWeek = weekOf(meTermStart, tomorrow);
            String weekLabel = meWeek >= 1 ? (" · 第" + meWeek + "周") : "";
            views.setTextViewText(R.id.widget_date, month + "/" + day + " " + WEEKDAYS[wd - 1] + weekLabel);

            // 纪念日徽章
            String msText = formatMilestone(
                snap.optString("milestoneId", ""),
                snap.optString("milestoneTitle", ""),
                snap.optString("milestoneDate", ""),
                now
            );
            if (msText != null) {
                views.setViewVisibility(R.id.widget_milestone, View.VISIBLE);
                views.setTextViewText(R.id.widget_milestone, msText);
            } else {
                views.setViewVisibility(R.id.widget_milestone, View.GONE);
            }

            JSONArray meCoursesArr = snap.optJSONArray("meCourses");
            JSONArray mePeriodsArr = snap.optJSONArray("mePeriods");
            List<TimedCourse> myToday = coursesOnDay(meCoursesArr, mePeriodsArr, meWeek, wd);
            List<TimedCourse> myTomorrow = coursesOnDay(meCoursesArr, mePeriodsArr, meTomWeek, tomWd);

            PersonDigest myDigest = buildDigest(myToday, myTomorrow, nowMin);
            views.setTextViewText(R.id.widget_me_name, meName);
            views.setTextViewText(R.id.widget_me_tag, myDigest.tag);
            views.setTextViewText(R.id.widget_me_status, myDigest.summary);

            boolean hasPartner = snap.optBoolean("hasPartner", false);
            List<TimedCourse> taTomorrow = new ArrayList<>();
            if (hasPartner) {
                String taTermStart = snap.optString("taTermStart", meTermStart);
                int taWeek = weekOf(taTermStart, now);
                int taTomWeek = weekOf(taTermStart, tomorrow);
                JSONArray taCoursesArr = snap.optJSONArray("taCourses");
                JSONArray taPeriodsArr = snap.optJSONArray("taPeriods");
                List<TimedCourse> taToday = coursesOnDay(taCoursesArr, taPeriodsArr, taWeek, wd);
                taTomorrow = coursesOnDay(taCoursesArr, taPeriodsArr, taTomWeek, tomWd);
                PersonDigest taDigest = buildDigest(taToday, taTomorrow, nowMin);
                views.setTextViewText(R.id.widget_ta_name, taName);
                views.setTextViewText(R.id.widget_ta_tag, taDigest.tag);
                views.setTextViewText(R.id.widget_ta_status, taDigest.summary);
            } else {
                views.setTextViewText(R.id.widget_ta_name, "另一半");
                views.setTextViewText(R.id.widget_ta_tag, "未配对");
                views.setTextViewText(R.id.widget_ta_status, "去「我的」输入配对码 💞");
            }

            // 筛选今天尚未结束的课程
            List<TimedCourse> myUpcoming = new ArrayList<>();
            for (TimedCourse tc : myToday) {
                if (tc.endMin > nowMin) myUpcoming.add(tc);
            }

            if (!myUpcoming.isEmpty()) {
                // 1. 今天还有未上完的课 -> 展示今日待上
                views.setTextViewText(R.id.widget_section_title, "📖 我的今日待上课程");
                views.setTextViewText(R.id.widget_section_meta, "剩 " + myUpcoming.size() + " 节 ›");
                String oneRowHint = myUpcoming.size() == 1
                    ? (hasPartner && !taTomorrow.isEmpty()
                        ? ("✨ 上完这节今日就结课啦 · 明早记得看明日安排")
                        : "✨ 上完这节今天的课就全部结束啦 🎉")
                    : null;
                showCourseRows(views, myUpcoming, maxRows, true, nowMin, oneRowHint);
            } else if (!myTomorrow.isEmpty()) {
                // 2. 今天已全部上完或今天没课，但明天有课 -> 自动切换明日课表预告！
                String prefix = !myToday.isEmpty()
                    ? ("🌙 今日" + myToday.size() + "节课已上完 · 明日" + WEEKDAYS[tomWd - 1] + "预告")
                    : ("✨ 今天没课 · 明日" + WEEKDAYS[tomWd - 1] + "预告");
                views.setTextViewText(R.id.widget_section_title, prefix);
                views.setTextViewText(R.id.widget_section_meta, "共 " + myTomorrow.size() + " 节 ›");
                String oneRowHint = myTomorrow.size() == 1
                    ? (hasPartner
                        ? ("💞 明天只有 1 节课 · " + taName + (taTomorrow.isEmpty() ? "明天也没课 ✨" : ("明天有 " + taTomorrow.size() + " 节课")))
                        : "✨ 明天只有这 1 节课，轻松的一天")
                    : null;
                showCourseRows(views, myTomorrow, maxRows, false, nowMin, oneRowHint);
            } else if (hasPartner && !taTomorrow.isEmpty()) {
                // 3. 我今明都没课，但 TA 明天有课 -> 贴心展示 TA 的明日课表
                String prefix = !myToday.isEmpty()
                    ? ("🌙 今日已上完且明天你没课 · " + taName + "明日课表")
                    : ("💞 今明你都没课 · " + taName + "明日" + WEEKDAYS[tomWd - 1] + "课表");
                views.setTextViewText(R.id.widget_section_title, prefix);
                views.setTextViewText(R.id.widget_section_meta, taName + " " + taTomorrow.size() + " 节 ›");
                String oneRowHint = taTomorrow.size() == 1
                    ? ("💗 " + taName + "明天也只有这 1 节课，下课就能约会啦")
                    : null;
                showCourseRows(views, taTomorrow, maxRows, false, nowMin, oneRowHint);
            } else {
                // 4. 今明双方都没课 -> 温馨双人自由日卡片 + 下一节课预告
                String prefix = !myToday.isEmpty()
                    ? ("🌙 今日 " + myToday.size() + " 节课已全部上完")
                    : "✨ 今日无课 · 自由时光";
                views.setTextViewText(R.id.widget_section_title, prefix);
                views.setTextViewText(R.id.widget_section_meta, "全周课表 ›");
                String big = hasPartner
                    ? ("🎉 明天你和 " + taName + " 都没课，约会日预备 💕")
                    : "🎉 明天也没有课，好好享受自由时光 ✨";
                String nextInfo = findNextCourseHint(meCoursesArr, mePeriodsArr, meTermStart, now);
                showEmptyCard(views, big, nextInfo != null ? nextInfo : "点击卡片查看完整周课表 ›");
            }
        } catch (Exception e) {
            views.setTextViewText(R.id.widget_section_title, "💗 恋爱课表");
            views.setTextViewText(R.id.widget_section_meta, "点击刷新 ›");
            showEmptyCard(views, "点击打开 App 刷新桌面课表", "课表与情侣状态将自动同步");
        }

        mgr.updateAppWidget(widgetId, views);
    }

    private static void bindAvatar(RemoteViews views, Bitmap bmp, String fallbackEmoji, int imgId, int txtId) {
        if (bmp != null) {
            views.setViewVisibility(imgId, View.VISIBLE);
            views.setViewVisibility(txtId, View.GONE);
            views.setImageViewBitmap(imgId, bmp);
        } else {
            views.setViewVisibility(imgId, View.GONE);
            views.setViewVisibility(txtId, View.VISIBLE);
            views.setTextViewText(txtId, (fallbackEmoji == null || fallbackEmoji.isEmpty()) ? "🐰" : fallbackEmoji);
        }
    }

    private static Bitmap decodeAvatar(String b64) {
        if (b64 == null || b64.isEmpty()) return null;
        try {
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        } catch (Exception e) {
            return null;
        }
    }

    private static void showCourseRows(
        RemoteViews views,
        List<TimedCourse> list,
        int maxRows,
        boolean checkActive,
        int nowMin,
        String singleRowHint
    ) {
        views.setViewVisibility(R.id.widget_empty_box, View.GONE);
        views.setViewVisibility(R.id.widget_rows_box, View.VISIBLE);
        int[] rowIds = {R.id.widget_row_1, R.id.widget_row_2, R.id.widget_row_3};
        int[] timeIds = {R.id.widget_time_1, R.id.widget_time_2, R.id.widget_time_3};
        int[] nameIds = {R.id.widget_name_1, R.id.widget_name_2, R.id.widget_name_3};
        int[] roomIds = {R.id.widget_room_1, R.id.widget_room_2, R.id.widget_room_3};

        int shown = Math.min(list.size(), maxRows);
        for (int i = 0; i < 3; i++) {
            if (i < shown) {
                TimedCourse tc = list.get(i);
                views.setViewVisibility(rowIds[i], View.VISIBLE);
                boolean active = checkActive && tc.startMin <= nowMin && nowMin < tc.endMin;
                views.setTextViewText(timeIds[i], (active ? "上课中 " : "") + tc.startStr + "-" + tc.endStr);
                views.setTextViewText(nameIds[i], tc.name);
                String roomLabel = (tc.room != null && !tc.room.isEmpty())
                    ? tc.room
                    : (tc.startSection + "-" + tc.endSection + "节");
                views.setTextViewText(roomIds[i], roomLabel);
            } else {
                views.setViewVisibility(rowIds[i], View.GONE);
            }
        }

        if (list.size() > maxRows) {
            views.setViewVisibility(R.id.widget_sub_hint, View.VISIBLE);
            views.setTextViewText(R.id.widget_sub_hint, "还有 " + (list.size() - maxRows) + " 节课，点此查看完整课表 ›");
        } else if (shown == 1 && singleRowHint != null) {
            views.setViewVisibility(R.id.widget_sub_hint, View.VISIBLE);
            views.setTextViewText(R.id.widget_sub_hint, singleRowHint);
        } else {
            views.setViewVisibility(R.id.widget_sub_hint, View.GONE);
        }
    }

    private static void showEmptyCard(RemoteViews views, String title, String sub) {
        views.setViewVisibility(R.id.widget_rows_box, View.GONE);
        views.setViewVisibility(R.id.widget_empty_box, View.VISIBLE);
        views.setTextViewText(R.id.widget_empty, title);
        views.setTextViewText(R.id.widget_empty_sub, sub);
    }

    private static PersonDigest buildDigest(List<TimedCourse> today, List<TimedCourse> tomorrow, int nowMin) {
        PersonDigest d = new PersonDigest();
        for (TimedCourse tc : today) {
            if (tc.startMin <= nowMin && nowMin < tc.endMin) {
                d.tag = "上课中";
                d.summary = "《" + tc.name + "》" + humanMin(tc.endMin - nowMin) + "下课";
                return d;
            }
        }
        for (TimedCourse tc : today) {
            if (tc.startMin > nowMin) {
                int diff = tc.startMin - nowMin;
                d.tag = diff <= 45 ? "即将上课" : "待上课";
                d.summary = (diff <= 90 ? (humanMin(diff) + "后") : tc.startStr) + "《" + tc.name + "》";
                return d;
            }
        }
        if (!today.isEmpty()) {
            d.tag = "已结课";
            if (!tomorrow.isEmpty()) {
                d.summary = "今日已完 · 明" + tomorrow.get(0).startStr + "有课";
            } else {
                d.summary = "今日" + today.size() + "节完 · 明天没课 ✨";
            }
            return d;
        }
        d.tag = "今日无课";
        if (!tomorrow.isEmpty()) {
            d.summary = "自由一天 · 明有" + tomorrow.size() + "节课";
        } else {
            d.summary = "今明都没课 🎉";
        }
        return d;
    }

    private static String formatMilestone(String id, String title, String dateStr, Calendar now) {
        if (dateStr == null || !dateStr.matches("\\d{4}-\\d{2}-\\d{2}")) return null;
        try {
            String[] p = dateStr.split("-");
            Calendar target = Calendar.getInstance();
            target.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2]), 0, 0, 0);
            target.set(Calendar.MILLISECOND, 0);

            Calendar today0 = (Calendar) now.clone();
            today0.set(Calendar.HOUR_OF_DAY, 0);
            today0.set(Calendar.MINUTE, 0);
            today0.set(Calendar.SECOND, 0);
            today0.set(Calendar.MILLISECOND, 0);

            long diff = Math.round((today0.getTimeInMillis() - target.getTimeInMillis()) / 86400000.0);
            String cleanTitle = (title == null || title.isEmpty()) ? "纪念日" : title;
            if (cleanTitle.length() > 6) cleanTitle = cleanTitle.substring(0, 6);
            if (diff >= 0) {
                String label = "together".equals(id) ? "在一起" : cleanTitle;
                return "💖 " + label + " " + (diff + 1) + "天";
            } else {
                return "💖 距" + cleanTitle + " " + (-diff) + "天";
            }
        } catch (Exception e) {
            return null;
        }
    }

    private static String findNextCourseHint(JSONArray courses, JSONArray periods, String termStart, Calendar now) {
        if (courses == null || courses.length() == 0) return null;
        for (int offset = 2; offset <= 7; offset++) {
            Calendar c = (Calendar) now.clone();
            c.add(Calendar.DAY_OF_MONTH, offset);
            int w = weekOf(termStart, c);
            int d = weekdayOf(c);
            List<TimedCourse> list = coursesOnDay(courses, periods, w, d);
            if (!list.isEmpty()) {
                TimedCourse first = list.get(0);
                return "下一节课：" + WEEKDAYS[d - 1] + " " + first.startStr + "《" + first.name + "》";
            }
        }
        return null;
    }

    private static int weekdayOf(Calendar cal) {
        int dow = cal.get(Calendar.DAY_OF_WEEK);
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

    private static List<TimedCourse> coursesOnDay(JSONArray courses, JSONArray periods, int week, int wd) {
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
            int sSec = Math.max(1, c.optInt("start", 1));
            int eSec = Math.max(sSec, c.optInt("end", sSec));
            int sIdx = Math.min(periods.length() - 1, sSec - 1);
            int eIdx = Math.min(periods.length() - 1, eSec - 1);
            JSONObject ps = periods.optJSONObject(sIdx);
            JSONObject pe = periods.optJSONObject(eIdx);
            if (ps == null || pe == null) continue;
            TimedCourse tc = new TimedCourse();
            tc.name = c.optString("name", "");
            tc.room = c.optString("room", "");
            tc.startSection = sSec;
            tc.endSection = eSec;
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
        if (m < 60) return m + "分";
        int h = m / 60;
        int r = m % 60;
        return r > 0 ? String.format(Locale.CHINA, "%d小时%d分", h, r) : (h + "小时");
    }
}
