package com.dwsetechnologies.anywherepc;
import android.Manifest;import android.content.Intent;import android.net.Uri;import android.provider.Settings;import android.os.Build;import android.os.Environment;import android.util.Base64;import android.content.ContentValues;import android.provider.MediaStore;import java.io.File;import java.io.FileOutputStream;import java.io.OutputStream;import com.getcapacitor.*;import com.getcapacitor.annotation.*;
@CapacitorPlugin(name="SettingsGuide",permissions={@Permission(alias="camera",strings={Manifest.permission.CAMERA})})
public final class SettingsGuidePlugin extends Plugin {
 @PluginMethod public void requestCameraPermission(PluginCall call){if(getPermissionState("camera")==PermissionState.GRANTED){JSObject r=new JSObject();r.put("granted",true);call.resolve(r);return;}requestPermissionForAlias("camera",call,"cameraPermissionResult");}
 @PermissionCallback private void cameraPermissionResult(PluginCall call){boolean ok=getPermissionState("camera")==PermissionState.GRANTED;JSObject r=new JSObject();r.put("granted",ok);r.put("permanentlyDenied",getPermissionState("camera")==PermissionState.DENIED);call.resolve(r);}
 @PluginMethod public void openAppSettings(PluginCall call){openSettingIntent(call,"app");}
 @PluginMethod public void openDeviceSetting(PluginCall call){openSettingIntent(call,call.getString("setting","app"));}
 private void openSettingIntent(PluginCall call,String kind){try{Intent i;switch(kind){
 case "bluetooth":i=new Intent(Settings.ACTION_BLUETOOTH_SETTINGS);break;
 case "usage":i=new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);break;
 case "notifications":i=new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);i.putExtra(Settings.EXTRA_APP_PACKAGE,getContext().getPackageName());break;
 case "battery":i=new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);break;
 case "location":case "camera":case "app":default:i=new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);i.setData(Uri.fromParts("package",getContext().getPackageName(),null));break;}
 i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);getContext().startActivity(i);JSObject r=new JSObject();r.put("opened",true);r.put("setting",kind);call.resolve(r);
 }catch(Exception e){call.reject("Could not open the requested phone settings. Follow the settings path shown in AnywherePC.",e);}}
}