package com.dwsetechnologies.anywherepc;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;

@CapacitorPlugin(name="DeviceRecovery",permissions={
 @Permission(alias="fine",strings={Manifest.permission.ACCESS_FINE_LOCATION}),
 @Permission(alias="coarse",strings={Manifest.permission.ACCESS_COARSE_LOCATION}),
 @Permission(alias="scan",strings={Manifest.permission.BLUETOOTH_SCAN}),
 @Permission(alias="advertise",strings={Manifest.permission.BLUETOOTH_ADVERTISE}),
 @Permission(alias="connect",strings={Manifest.permission.BLUETOOTH_CONNECT})
})
public class DeviceRecoveryPlugin extends Plugin {
 @PluginMethod public void startRecovery(PluginCall call){
  boolean location=call.getBoolean("locationEnabled",false),ble=call.getBoolean("bleEnabled",false),encounterLocation=call.getBoolean("encounterLocationEnabled",false);
  if(!location&&!ble){call.reject("Enable at least one recovery feature.");return;}
  java.util.ArrayList<String> needed=new java.util.ArrayList<>();
  if((location||encounterLocation)&&!hasPermission("fine")&&!hasPermission("coarse")){needed.add("fine");needed.add("coarse");}
  if(ble&&Build.VERSION.SDK_INT<31&&!hasPermission("fine")&&!hasPermission("coarse")){needed.add("fine");needed.add("coarse");}
  if(ble&&Build.VERSION.SDK_INT>=31){
   if(!hasPermission("scan"))needed.add("scan");
   if(!hasPermission("advertise"))needed.add("advertise");
   if(!hasPermission("connect"))needed.add("connect");
  }
  if(!needed.isEmpty()){requestPermissionForAliases(needed.toArray(new String[0]),call,"recoveryPermissionCallback");return;}
  launch(call,location,ble,encounterLocation);
 }
 @PermissionCallback private void recoveryPermissionCallback(PluginCall call){
  boolean location=call.getBoolean("locationEnabled",false),ble=call.getBoolean("bleEnabled",false),encounterLocation=call.getBoolean("encounterLocationEnabled",false);
  if((location||encounterLocation)&&!hasPermission("fine")&&!hasPermission("coarse")){call.reject("Location permission denied.");return;}
  if(ble&&Build.VERSION.SDK_INT<31&&!hasPermission("fine")&&!hasPermission("coarse")){call.reject("Android location permission is required by this Android version to scan Bluetooth devices; location sharing remains disabled.");return;}
  if(ble&&Build.VERSION.SDK_INT>=31&&(!hasPermission("scan")||!hasPermission("advertise")||!hasPermission("connect"))){call.reject("Bluetooth permission denied.");return;}
  launch(call,location,ble,encounterLocation);
 }
 private void launch(PluginCall call,boolean location,boolean ble,boolean encounterLocation){
  try{
   String requested=call.getString("deviceId","");
   org.json.JSONObject saved=DeviceCredentialStore.load(getContext());
   if(saved==null||!requested.equals(saved.optString("device_id")))throw new IllegalStateException("Selected device is not the registered device on this phone.");
   Intent i=new Intent(getContext(),DeviceRecoveryService.class).putExtra("location_enabled",location).putExtra("ble_enabled",ble).putExtra("encounter_location_enabled",encounterLocation);
   ContextCompat.startForegroundService(getContext(),i);
   JSObject out=new JSObject();out.put("started",true);out.put("locationEnabled",location);out.put("bleEnabled",ble);out.put("encounterLocationEnabled",encounterLocation);call.resolve(out);
  }catch(Exception e){call.reject("Could not start recovery: "+e.getMessage());}
 }
 @PluginMethod public void stopRecovery(PluginCall call){
  Intent i=new Intent(getContext(),DeviceRecoveryService.class).setAction("STOP");getContext().startService(i);
  JSObject out=new JSObject();out.put("stopped",true);call.resolve(out);
 }
}