package com.dwsetechnologies.anywherepc;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.os.Bundle;
import android.widget.Toast;
/** A wipe request is never executed in the background: the person holding the device must confirm here. */
public class DeviceAdminActionActivity extends Activity {
 @Override protected void onCreate(Bundle state) {
  super.onCreate(state);
  new AlertDialog.Builder(this)
   .setTitle("AnywherePC remote wipe request")
   .setMessage("The account owner requested erasure of this device. This can permanently delete personal data. Only continue if you personally authorize erasing this device.")
   .setCancelable(false)
   .setNegativeButton("Keep my data", (d,w) -> { Toast.makeText(this,"Wipe request declined.",Toast.LENGTH_LONG).show(); finish(); })
   .setPositiveButton("ERASE THIS DEVICE", (d,w) -> performConfirmedWipe())
   .show();
 }
 private void performConfirmedWipe() {
  ComponentName receiver = new ComponentName(this, AnywherePCAdminReceiver.class);
  DevicePolicyManager dpm = (DevicePolicyManager)getSystemService(DEVICE_POLICY_SERVICE);
  if (dpm == null || !dpm.isAdminActive(receiver)) {
   new AlertDialog.Builder(this).setTitle("Device administration required")
    .setMessage("Enable AnywherePC device administration in the app first. No data has been erased.")
    .setPositiveButton("OK",(d,w)->finish()).show();
   return;
  }
  try {
   dpm.wipeData(0);
  } catch (SecurityException e) {
   new AlertDialog.Builder(this).setTitle("Wipe not permitted")
    .setMessage("Android did not authorize this wipe. This device may require fully managed device-owner provisioning. No data was erased.")
    .setPositiveButton("OK",(d,w)->finish()).show();
  }
 }
}
