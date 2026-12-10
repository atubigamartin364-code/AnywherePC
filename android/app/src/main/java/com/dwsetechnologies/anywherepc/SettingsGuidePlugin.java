package com.dwsetechnologies.anywherepc;
import android.Manifest;import android.content.Intent;import android.net.Uri;import android.provider.Settings;import com.getcapacitor.*;import com.getcapacitor.annotation.*;
@CapacitorPlugin(name="SettingsGuide",permissions={@Permission(alias="camera",strings={Manifest.permission.CAMERA})})
public final class SettingsGuidePlugin extends Plugin {
 @PluginMethod public void requestCameraPermission(PluginCall call){
  if(getPermissionState("camera")==PermissionState.GRANTED){JSObject r=new JSObject();r.put("granted",true);call.resolve(r);return;}
  requestPermissionForAlias("camera",call,"cameraPermissionResult");
 }
 @PermissionCallback private void cameraPermissionResult(PluginCall call){boolean ok=getPermissionState("camera")==PermissionState.GRANTED;JSObject r=new JSObject();r.put("granted",ok);r.put("permanentlyDenied",getPermissionState("camera")==PermissionState.DENIED);call.resolve(r);}
 @PluginMethod public void openAppSettings(PluginCall call){try{Intent i=new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);i.setData(Uri.fromParts("package",getContext().getPackageName(),null));i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);getContext().startActivity(i);JSObject r=new JSObject();r.put("opened",true);call.resolve(r);}catch(Exception e){call.reject("Could not open AnywherePC app settings.",e);}}
}