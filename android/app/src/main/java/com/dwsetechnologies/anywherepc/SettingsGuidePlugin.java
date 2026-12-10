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
 case "security":i=new Intent(Settings.ACTION_SECURITY_SETTINGS);break;
 case "usage":i=new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);break;
 case "notifications":i=new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);i.putExtra(Settings.EXTRA_APP_PACKAGE,getContext().getPackageName());break;
 case "battery":i=new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);break;
 case "location":case "camera":case "app":default:i=new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);i.setData(Uri.fromParts("package",getContext().getPackageName(),null));break;}
 i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);getContext().startActivity(i);JSObject r=new JSObject();r.put("opened",true);r.put("setting",kind);call.resolve(r);
 }catch(Exception e){call.reject("Could not open the requested phone settings. Follow the settings path shown in AnywherePC.",e);}}
 @PluginMethod public void savePdf(PluginCall call) {
  try {
   String encoded=call.getString("base64"),name=call.getString("fileName","AnywherePC-Document.pdf");
   if(encoded==null||encoded.isEmpty())throw new IllegalArgumentException("PDF data is missing.");
   name=name.replaceAll("[^A-Za-z0-9._-]","_");if(!name.toLowerCase().endsWith(".pdf"))name+=".pdf";
   byte[] data=Base64.decode(encoded,Base64.DEFAULT);String savedUri;
   if(Build.VERSION.SDK_INT>=29){
    ContentValues values=new ContentValues();values.put(MediaStore.Downloads.DISPLAY_NAME,name);values.put(MediaStore.Downloads.MIME_TYPE,"application/pdf");values.put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/AnywherePC");values.put(MediaStore.Downloads.IS_PENDING,1);
    Uri uri=getContext().getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,values);if(uri==null)throw new java.io.IOException("Could not create the PDF in Downloads.");
    try(OutputStream out=getContext().getContentResolver().openOutputStream(uri)){if(out==null)throw new java.io.IOException("Could not open the saved PDF.");out.write(data);}
    values.clear();values.put(MediaStore.Downloads.IS_PENDING,0);getContext().getContentResolver().update(uri,values,null,null);savedUri=uri.toString();
   }else{
    File dir=new File(getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS),"AnywherePC");if(!dir.exists()&&!dir.mkdirs())throw new java.io.IOException("Could not create the app Downloads folder.");
    File file=new File(dir,name);try(FileOutputStream out=new FileOutputStream(file)){out.write(data);}savedUri=file.getAbsolutePath();
   }
   JSObject result=new JSObject();result.put("saved",true);result.put("fileName",name);result.put("uri",savedUri);call.resolve(result);
  }catch(Exception e){call.reject("Could not save the PDF to this device: "+e.getMessage(),e);}
 }
}