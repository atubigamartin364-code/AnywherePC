package com.dwsetechnologies.anywherepc;
import android.app.admin.DeviceAdminReceiver;
import android.content.Context;
import android.content.Intent;
import android.widget.Toast;
/** Explicitly user-enabled administrator for owner-requested lock and confirmed wipe actions. */
public class AnywherePCAdminReceiver extends DeviceAdminReceiver {
 @Override public void onEnabled(Context context, Intent intent) {
  Toast.makeText(context,"AnywherePC device administration enabled.",Toast.LENGTH_SHORT).show();
 }
 @Override public void onDisabled(Context context, Intent intent) {
  Toast.makeText(context,"AnywherePC device administration disabled.",Toast.LENGTH_SHORT).show();
 }
}
