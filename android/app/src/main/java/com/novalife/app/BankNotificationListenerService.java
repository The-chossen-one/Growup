package com.novalife.app;

import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.lang.ref.WeakReference;
import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Read-only bank and e-wallet notification observer for NovaLife.
 * Strictly enforces a package allowlist, drops all OTP/security messages,
 * performs zero network I/O, and keeps a small local private queue.
 */
public class BankNotificationListenerService extends NotificationListenerService {

    private static final String PREFS_NAME = "novalife_bank_notif_queue";
    private static final String KEY_ENABLED = "listening_enabled";
    private static final String KEY_QUEUE = "pending_items";
    private static final int MAX_QUEUE_SIZE = 100;
    private static final int MAX_TEXT_LEN = 400;

    private static final Object QUEUE_LOCK = new Object();
    private static WeakReference<BankNotificationPlugin> livePluginRef = new WeakReference<>(null);

    private static final Map<String, String> ALLOWED_PACKAGES;
    private static final String[] OTP_BLOCK_KEYWORDS = new String[] {
        "otp", "smart otp", "soft otp", "mã xác thực", "ma xac thuc",
        "mã pin", "ma pin", "mật khẩu", "mat khau", "password",
        "verification code", "cvv", "mã kích hoạt", "ma kich hoat",
        "mã bảo mật", "ma bao mat"
    };
    private static final String[] MOVEMENT_HINTS = new String[] {
        "vnd", "vnđ", "đ", "số dư", "so du", "sd ", "sd:", "+", "-",
        "thanh toán", "thanh toan", "chuyển khoản", "chuyen khoan",
        "nhận được", "nhan duoc", "nhận tiền", "nhan tien",
        "biến động", "bien dong", "giao dịch", "giao dich"
    };

    static {
        Map<String, String> map = new HashMap<>();
        map.put("com.VCB", "Vietcombank");
        map.put("vn.com.techcombank.bb.app", "Techcombank");
        map.put("com.mbmobile", "MB Bank");
        map.put("mobile.acb.com.vn", "ACB");
        map.put("com.vnpay.bidv", "BIDV");
        map.put("com.tpb.mb.gprsandroid", "TPBank");
        map.put("com.vnpay.vpbankonline", "VPBank");
        map.put("com.vietinbank.ipay", "VietinBank");
        map.put("com.vnpay.Agribank3g", "Agribank");
        map.put("com.sacombank.ewallet", "Sacombank");
        map.put("com.sacombank.mbanking", "Sacombank");
        map.put("com.vib.myvib2", "VIB");
        map.put("xyz.be.cake", "Cake");
        map.put("com.mservice.momotransfer", "MoMo");
        map.put("vn.com.vng.zalopay", "ZaloPay");
        map.put("com.bplus.vtpay", "Viettel Money");
        map.put("com.airpay.android", "ShopeePay");
        map.put("com.vnpay.vnpaywallet", "VNPay");
        ALLOWED_PACKAGES = Collections.unmodifiableMap(map);
    }

    public static synchronized void setLivePlugin(BankNotificationPlugin plugin) {
        livePluginRef = new WeakReference<>(plugin);
    }

    private static synchronized BankNotificationPlugin getLivePlugin() {
        return livePluginRef.get();
    }

    public static boolean isListeningEnabled(Context ctx) {
        SharedPreferences prefs = ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return prefs.getBoolean(KEY_ENABLED, false);
    }

    public static void setListeningEnabled(Context ctx, boolean enabled) {
        SharedPreferences prefs = ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putBoolean(KEY_ENABLED, enabled).apply();
    }

    public static JSONArray readPendingItems(Context ctx) {
        synchronized (QUEUE_LOCK) {
            SharedPreferences prefs = ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY_QUEUE, "[]");
            try {
                return new JSONArray(raw);
            } catch (JSONException ex) {
                return new JSONArray();
            }
        }
    }

    public static void removePendingIds(Context ctx, Set<String> ids) {
        synchronized (QUEUE_LOCK) {
            SharedPreferences prefs = ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            if (ids == null) {
                prefs.edit().putString(KEY_QUEUE, "[]").apply();
                return;
            }
            JSONArray current = readPendingItems(ctx);
            JSONArray remaining = new JSONArray();
            for (int i = 0; i < current.length(); i++) {
                JSONObject obj = current.optJSONObject(i);
                if (obj == null) continue;
                String id = obj.optString("id", "");
                if (!ids.contains(id)) {
                    remaining.put(obj);
                }
            }
            prefs.edit().putString(KEY_QUEUE, remaining.toString()).apply();
        }
    }

    private static void appendItem(Context ctx, JSONObject item) {
        synchronized (QUEUE_LOCK) {
            JSONArray current = readPendingItems(ctx);
            String newId = item.optString("id", "");
            for (int i = 0; i < current.length(); i++) {
                JSONObject existing = current.optJSONObject(i);
                if (existing != null && newId.equals(existing.optString("id", ""))) {
                    return;
                }
            }
            JSONArray next = new JSONArray();
            int start = Math.max(0, current.length() - (MAX_QUEUE_SIZE - 1));
            for (int i = start; i < current.length(); i++) {
                JSONObject obj = current.optJSONObject(i);
                if (obj != null) next.put(obj);
            }
            next.put(item);
            SharedPreferences prefs = ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putString(KEY_QUEUE, next.toString()).apply();
        }
    }

    private static boolean isOtpOrSecurityText(String lower) {
        for (String kw : OTP_BLOCK_KEYWORDS) {
            if (lower.contains(kw)) return true;
        }
        return false;
    }

    private static boolean looksLikeBalanceMovement(String lower) {
        boolean hasDigit = false;
        for (int i = 0; i < lower.length(); i++) {
            if (Character.isDigit(lower.charAt(i))) {
                hasDigit = true;
                break;
            }
        }
        if (!hasDigit) return false;
        for (String hint : MOVEMENT_HINTS) {
            if (lower.contains(hint)) return true;
        }
        return false;
    }

    private static String sanitizeSingleLine(String raw) {
        if (raw == null) return "";
        String cleaned = raw.replaceAll("[\\p{Cntrl}\\r\\n]+", " ").replaceAll("\\s+", " ").trim();
        return cleaned.length() > MAX_TEXT_LEN ? cleaned.substring(0, MAX_TEXT_LEN) : cleaned;
    }

    private static String readExtraString(Bundle extras, String key) {
        if (extras == null) return "";
        CharSequence cs = extras.getCharSequence(key);
        return cs != null ? cs.toString() : "";
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.isOngoing() || !isListeningEnabled(this)) return;
        String pkg = sbn.getPackageName();
        String institution = ALLOWED_PACKAGES.get(pkg);
        if (institution == null) return;

        Notification notif = sbn.getNotification();
        if (notif == null || notif.extras == null) return;

        String title = sanitizeSingleLine(readExtraString(notif.extras, Notification.EXTRA_TITLE));
        String bigText = readExtraString(notif.extras, Notification.EXTRA_BIG_TEXT);
        String bodyRaw = !bigText.isEmpty() ? bigText : readExtraString(notif.extras, Notification.EXTRA_TEXT);
        String body = sanitizeSingleLine(bodyRaw);
        String combined = sanitizeSingleLine(title.isEmpty() ? body : (body.isEmpty() ? title : title + " - " + body));
        if (combined.length() < 8) return;

        String lower = combined.toLowerCase(Locale.ROOT);
        if (isOtpOrSecurityText(lower) || !looksLikeBalanceMovement(lower)) return;

        long postTime = sbn.getPostTime() > 0 ? sbn.getPostTime() : System.currentTimeMillis();
        String id = pkg + ":" + postTime + ":" + Integer.toHexString(combined.hashCode());
        try {
            JSONObject item = new JSONObject();
            item.put("id", id);
            item.put("packageName", pkg);
            item.put("institution", institution);
            item.put("title", title);
            item.put("text", combined);
            item.put("postedAt", postTime);
            appendItem(this, item);
            BankNotificationPlugin plugin = getLivePlugin();
            if (plugin != null) {
                plugin.emitLiveNotification(item);
            }
        } catch (JSONException ignored) {
            // Skip malformed JSON item safely
        }
    }
}
