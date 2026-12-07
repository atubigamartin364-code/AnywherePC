package com.dwsetechnologies.anywherepc;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

public final class StudyAlarmReceiver extends BroadcastReceiver {
    private static final String CHANNEL="anywherepc_study";
    @Override public void onReceive(Context context,Intent intent){
        if(intent==null)return;
        String title=intent.getStringExtra("title");
        if(title==null)title="AnywherePC study reminder";
        NotificationManager nm=(NotificationManager)context.getSystemService(Context.NOTIFICATION_SERVICE);
        if(Build.VERSION.SDK_INT>=26)nm.createNotificationChannel(new NotificationChannel(CHANNEL,"Study and submission alarms",NotificationManager.IMPORTANCE_HIGH));
        Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(context,CHANNEL):new Notification.Builder(context);
        Notification n=b.setSmallIcon(context.getApplicationInfo().icon).setContentTitle("AnywherePC reminder").setContentText(title).setAutoCancel(true).setCategory(Notification.CATEGORY_REMINDER).build();
        try{nm.notify(("anywherepc-"+intent.getStringExtra("id")).hashCode(),n);}catch(SecurityException ignored){}
        String id=intent.getStringExtra("id");
        if(id!=null){
            android.content.SharedPreferences prefs=context.getSharedPreferences("anywherepc_study_alarms",Context.MODE_PRIVATE);
            String saved=prefs.getString(id,null);
            if(saved!=null){String[] parts=saved.split("\\n",-1);if(parts.length>=3){
                try{long old=Long.parseLong(parts[1]);long step="daily".equals(parts[2])?86400000L:("weekly".equals(parts[2])?604800000L:0L);
                    if(step>0){long next=old+step; prefs.edit().putString(id,parts[0]+"\\n"+next+"\\n"+parts[2]).apply();StudyAlarmPlugin.scheduleAlarm(context,id,parts[0],next);}
                    else prefs.edit().remove(id).apply();
                }catch(NumberFormatException ignored){}
            }else prefs.edit().remove(id).apply();}}
        }
    }
}