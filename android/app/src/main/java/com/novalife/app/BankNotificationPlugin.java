package com.novalife.app;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "BankNotification")
public class BankNotificationPlugin extends Plugin {

    @Override
    public void load() {
        super.load();
        BankNotificationListenerService.setLivePlugin(this);
    }

    @Override
    protected void handleOnDestroy() {
        BankNotificationListenerService.setLivePlugin(null);
        super.handleOnDestroy();
    }

    void emitLiveNotification(JSONObject item) {
        if (item == null) return;
        JSObject payload = new JSObject();
        payload.put("id", item.optString("id", ""));
        payload.put("packageName", item.optString("packageName", ""));
        payload.put("institution", item.optString("institution", ""));
        payload.put("title", item.optString("title", ""));
        payload.put("text", item.optString("text", ""));
        payload.put("postedAt", item.optLong("postedAt", System.currentTimeMillis()));
        notifyListeners("bankNotification", payload);
    }

    @PluginMethod
    public void isPermissionGranted(PluginCall call) {
        Context ctx = getContext();
        Set<String> enabled = NotificationManagerCompat.getEnabledListenerPackages(ctx);
        boolean granted = enabled != null && enabled.contains(ctx.getPackageName());
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void openPermissionSettings(PluginCall call) {
        Context ctx = getContext();
        Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(intent);
        } catch (Exception ex) {
            Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            fallback.setData(Uri.fromParts("package", ctx.getPackageName(), null));
            fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(fallback);
        }
        JSObject ret = new JSObject();
        ret.put("opened", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void openAppDetailsSettings(PluginCall call) {
        Context ctx = getContext();
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
        intent.setData(Uri.fromParts("package", ctx.getPackageName(), null));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(intent);
        JSObject ret = new JSObject();
        ret.put("opened", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void getListeningEnabled(PluginCall call) {
        boolean enabled = BankNotificationListenerService.isListeningEnabled(getContext());
        JSObject ret = new JSObject();
        ret.put("enabled", enabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void setListeningEnabled(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        BankNotificationListenerService.setListeningEnabled(getContext(), enabled);
        JSObject ret = new JSObject();
        ret.put("enabled", enabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void getPendingNotifications(PluginCall call) {
        JSONArray raw = BankNotificationListenerService.readPendingItems(getContext());
        JSArray items = new JSArray();
        for (int i = 0; i < raw.length(); i++) {
            JSONObject obj = raw.optJSONObject(i);
            if (obj != null) {
                items.put(obj);
            }
        }
        JSObject ret = new JSObject();
        ret.put("items", items);
        call.resolve(ret);
    }

    @PluginMethod
    public void clearPendingNotifications(PluginCall call) {
        JSArray idsArr = call.getArray("ids");
        if (idsArr != null) {
            Set<String> idSet = new HashSet<>();
            for (int i = 0; i < idsArr.length(); i++) {
                String val = idsArr.optString(i, "");
                if (!val.isEmpty()) idSet.add(val);
            }
            BankNotificationListenerService.removePendingIds(getContext(), idSet);
        } else {
            BankNotificationListenerService.removePendingIds(getContext(), null);
        }
        JSObject ret = new JSObject();
        ret.put("cleared", true);
        call.resolve(ret);
    }
}
