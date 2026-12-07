package com.dwsetechnologies.anywherepc;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Intent;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
@CapacitorPlugin(name = "DeviceAdmin")
public class DeviceAdminPlugin extends Plugin {
 @PluginMethod public void getAdminStatus(PluginCall call) {\n  ComponentName receiver = new ComponentName(getContext(), AnywherePCAdminReceiver.class);\n  DevicePolicyManager dpm = (DevicePolicyManager)getContext().getSystemService(getContext().DEVICE_POLICY_SERVICE);\n  com.getcapacitor.JSObject result = new com.getcapacitor.JSObject();\n  boolean active = dpm != null && dpm.isAdminActive(receiver);\n  result.put("active", active);\n  result.put("status", active ? "enabled" : "not_enabled");\n  call.resolve(result);\n }\n @PluginMethod public void requestAdminAccess(PluginCall call) {
  ComponentName receiver = new ComponentName(getContext(), AnywherePCAdminReceiver.class);
  DevicePolicyManager dpm = (DevicePolicyManager)getContext().getSystemService(getContext().DEVICE_POLICY_SERVICE);
  if (dpm != null && dpm.isAdminActive(receiver)) { com.getcapacitor.JSObject result = new com.getcapacitor.JSObject(); result.put("active", true); result.put("status", "enabled"); call.resolve(result); return; }
  Intent intent = new Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN);
  intent.putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, receiver);
  intent.putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION,
   "Allow AnywherePC to lock this device when you request it. A remote wipe request always requires confirmation on this device.");
  getActivity().startActivity(intent);
  call.resolve();
 }
}