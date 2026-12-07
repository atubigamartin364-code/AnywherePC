package com.dwsetechnologies.anywherepc;

import android.Manifest;
import android.content.pm.PackageManager;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

@CapacitorPlugin(name = "StudyAlarms")
public class StudyAlarmPlugin extends Plugin {
    @PluginMethod public void requestNotifications(PluginCall call) {
        if(Build.VERSION.SDK_INT<33 || hasPermission("notifications")){
            JSObject out=new JSObject();out.put("granted",true);call.resolve(out);return;
        }
        requestPermissionForAliases(new String[]{"notifications"},call,"notificationPermissionCallback");
    }

    @PermissionCallback private void notificationPermissionCallback(PluginCall call) {
        JSObject out=new JSObject();
        boolean granted=Build.VERSION.SDK_INT<33 || hasPermission("notifications");
        out.put("granted",granted);
        out.put("state",granted?"granted":"denied");
        call.resolve(out);
    }

    @PluginMethod public void schedule(PluginCall call) {
        String id=call.getString("id"), title=call.getString("title");
        Long at=call.getLong("at");
        String repeat=call.getString("repeat","none");
        if(id==null||title==null||at==null||at<=System.currentTimeMillis()){
            call.reject("A reminder ID, title and future timestamp are required."); return;
        }
        Context c=getContext();
        c.getSharedPreferences("anywherepc_study_alarms",Context.MODE_PRIVATE)
          .edit().putString(id,title+"\n"+at+"\n"+repeat).apply();
        scheduleAlarm(c,id,title,at);
        JSObject result=new JSObject(); result.put("scheduled",true);
        call.resolve(result);
    }
    @PluginMethod public void cancel(PluginCall call) {
        String id=call.getString("id");
        if(id==null){call.reject("Reminder ID required.");return;}
        Context c=getContext();
        c.getSharedPreferences("anywherepc_study_alarms",Context.MODE_PRIVATE).edit().remove(id).apply();
        Intent i=new Intent(c,StudyAlarmReceiver.class).setData(Uri.parse("anywherepc://study-alarm/"+id));
        PendingIntent p=PendingIntent.getBroadcast(c,id.hashCode(),i,PendingIntent.FLAG_NO_CREATE|PendingIntent.FLAG_IMMUTABLE);
        if(p!=null){((AlarmManager)c.getSystemService(Context.ALARM_SERVICE)).cancel(p);p.cancel();}
        JSObject result=new JSObject();result.put("cancelled",true);call.resolve(result);
    }
    static void scheduleAlarm(Context c,String id,String title,long at) {
        Intent i=new Intent(c,StudyAlarmReceiver.class).setData(Uri.parse("anywherepc://study-alarm/"+id));
        i.putExtra("title",title);i.putExtra("id",id);
        PendingIntent p=PendingIntent.getBroadcast(c,id.hashCode(),i,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        AlarmManager am=(AlarmManager)c.getSystemService(Context.ALARM_SERVICE);
        if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.M)am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,p);
        else am.set(AlarmManager.RTC_WAKEUP,at,p);
    }
    static void restore(Context c) {
        android.content.SharedPreferences prefs=c.getSharedPreferences("anywherepc_study_alarms",Context.MODE_PRIVATE);
        for(String id:prefs.getAll().keySet()){
            String v=prefs.getString(id,null);if(v==null)continue;
            String[] parts=v.split("\\n",-1);if(parts.length<2)continue;
            try{long at=Long.parseLong(parts[1]);if(at>System.currentTimeMillis())scheduleAlarm(c,id,parts[0],at);}
            catch(NumberFormatException ignored){}
        }
    }
}