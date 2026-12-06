package com.dwsetechnologies.anywherepc;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Intent;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
/** Requests device-admin activation only after a user action in the app. */
@CapacitorPlugin(name = "DeviceAdmin")
public class DeviceAdminPlugin extends Plugin {
 @PluginMethod public void requestAdminAccess(PluginCall call) {
  ComponentName receiver = new ComponentName(getContext(), AnywherePCAdminReceiver.class);
  DevicePolicyManager dpm = (DevicePolicyManager)getContext().getSystemService(getContext().DEVICE_POLICY_SERVICE);
  if (dpm != null && dpm.isAdminActive(receiver)) {
   call.resolve(new com.getcapacitor.JSObject().put("active", true)); return;
  }
  Intent intent = new Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN);
  intent.putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, receiver);
  intent.putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION,
    "Allow AnywherePC to lock this device when you request it. A remote wipe request always requires confirmation on this device.");
  getActivity().startActivity(intent);
  call.resolve(new com.getcapacitor.JSObject().put("active", false).put("requested", true));
 }
}
