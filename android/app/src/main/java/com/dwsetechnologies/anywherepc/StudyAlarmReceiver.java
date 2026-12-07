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
    }
}