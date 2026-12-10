package com.dwsetechnologies.anywherepc;

import android.app.*;
import android.annotation.SuppressLint;
import android.bluetooth.*;
import android.bluetooth.le.*;
import android.content.*;
import android.location.*;
import android.os.*;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import java.io.*;
import java.net.*;
import java.util.*;
import org.json.*;

/**
 * Owner-started recovery session. It visibly advertises a rotating ephemeral BLE
 * identifier, scans only the AnywherePC service UUID, and records consented location.
 */
public class DeviceRecoveryService extends Service {
  private static final String TAG="AnywherePCRecovery";
  private static final String CHANNEL="anywherepc_recovery";
  private static final int NOTIFY_ID=2190;
  private static final UUID SERVICE_UUID=UUID.fromString("c91b0001-7d2a-4f60-9a2c-41504e575043");
  private final Handler handler=new Handler(Looper.getMainLooper());
  private BluetoothLeAdvertiser advertiser;
  private BluetoothLeScanner scanner;
  private AdvertiseCallback advertiseCallback;
  private ScanCallback scanCallback;
  private LocationManager locations;
  private LocationListener locationListener;
  private String deviceId;
  private String token;
  private String base;
  private String anon;
  private boolean locationEnabled;
  private boolean bleEnabled;
  private boolean encounterLocationEnabled;
  private Location lastLocation;
  private boolean running;
  private String beaconHash="";
  private final java.util.Map<String,Long> seenBeacons=new java.util.HashMap<>();
  private final java.util.concurrent.atomic.AtomicBoolean locationFlushRunning=new java.util.concurrent.atomic.AtomicBoolean(false);
  private final java.util.concurrent.atomic.AtomicBoolean bleFlushRunning=new java.util.concurrent.atomic.AtomicBoolean(false);
  private Runnable rotateTask;
  private Runnable flushTask;

  @Override public void onCreate(){super.onCreate();createChannel();}
  private void createChannel(){
    if(Build.VERSION.SDK_INT>=26){
      NotificationChannel c=new NotificationChannel(CHANNEL,"AnywherePC lost-device recovery",NotificationManager.IMPORTANCE_LOW);
      c.setDescription("Visible notification while owner-enabled location and Bluetooth recovery are running.");
      getSystemService(NotificationManager.class).createNotificationChannel(c);
    }
  }
  @Override public int onStartCommand(Intent intent,int flags,int startId){
    if(intent!=null && "STOP".equals(intent.getAction())){stopRecovery();stopSelf();return START_NOT_STICKY;}
    if(running)stopRecovery();
    try{
      JSONObject creds=DeviceCredentialStore.load(this);
      if(creds==null)throw new IllegalStateException("Register this phone and start monitoring first.");
      deviceId=creds.getString("device_id");token=creds.getString("device_token");
      base=creds.getString("supabase_url").replaceAll("/+$","");anon=creds.getString("anon_key");
      locationEnabled=intent!=null&&intent.getBooleanExtra("location_enabled",false);
      bleEnabled=intent!=null&&intent.getBooleanExtra("ble_enabled",false);
      encounterLocationEnabled=intent!=null&&intent.getBooleanExtra("encounter_location_enabled",false);
      if(!locationEnabled&&!bleEnabled)throw new IllegalArgumentException("Choose location sharing or Bluetooth recovery.");
      if(Build.VERSION.SDK_INT>=29) startForeground(NOTIFY_ID,notification(),
        foregroundServiceTypes());
      else startForeground(NOTIFY_ID,notification());
      running=true;
      if(locationEnabled||encounterLocationEnabled){try{startLocation();}catch(Exception locationError){locationEnabled=false;encounterLocationEnabled=false;Log.w(TAG,"Location recovery unavailable; Bluetooth may continue.",locationError);}}
      if(bleEnabled){try{startBle();}catch(Exception bleError){bleEnabled=false;Log.w(TAG,"Bluetooth recovery unavailable; location may continue.",bleError);}}
      if(!locationEnabled&&!encounterLocationEnabled&&!bleEnabled){stopRecovery();stopSelf();return START_NOT_STICKY;}
      if(Build.VERSION.SDK_INT>=29)startForeground(NOTIFY_ID,notification(),foregroundServiceTypes());
      NotificationManager nm=(NotificationManager)getSystemService(NOTIFICATION_SERVICE);
      if(nm!=null)nm.notify(NOTIFY_ID,notification());
      scheduleFlush();
    }catch(Exception e){Log.e(TAG,"Recovery could not start",e);stopSelf();}
    return START_NOT_STICKY;
  }
  private int foregroundServiceTypes(){
    int type=0;
    if(locationEnabled||encounterLocationEnabled)type|=android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION;
    if(bleEnabled)type|=android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE;
    return type;
  }
  private Notification notification(){
    Intent stop=new Intent(this,DeviceRecoveryService.class).setAction("STOP");
    int flags=PendingIntent.FLAG_UPDATE_CURRENT|(Build.VERSION.SDK_INT>=23?PendingIntent.FLAG_IMMUTABLE:0);
    PendingIntent stopPi=PendingIntent.getService(this,2191,stop,flags);
    Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(this,CHANNEL):new Notification.Builder(this);
    return b.setSmallIcon(R.drawable.anywherepc_status_icon).setContentTitle("AnywherePC recovery is active")
      .setContentText((locationEnabled?"Owner-approved location":encounterLocationEnabled?"GPS context for BLE encounters":"")+((locationEnabled||encounterLocationEnabled)&&bleEnabled?" + ":"")+(bleEnabled?"Bluetooth encounter scanning":""))
      .setOngoing(true).addAction(android.R.drawable.ic_media_pause,"Stop recovery",stopPi).build();
  }
  private void startLocation(){
    if(checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)!=android.content.pm.PackageManager.PERMISSION_GRANTED &&
       checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION)!=android.content.pm.PackageManager.PERMISSION_GRANTED)
      throw new SecurityException("Location permission is missing.");
    locations=(LocationManager)getSystemService(LOCATION_SERVICE);
    locationListener=new LocationListener(){
      @Override public void onLocationChanged(Location l){saveLocation(l);}
      @Override public void onProviderDisabled(String p){}
      @Override public void onProviderEnabled(String p){}
      @Override public void onStatusChanged(String p,int s,Bundle b){}
    };
    boolean fine=checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)==android.content.pm.PackageManager.PERMISSION_GRANTED;
    String provider=fine&&locations.isProviderEnabled(LocationManager.GPS_PROVIDER)?LocationManager.GPS_PROVIDER:LocationManager.NETWORK_PROVIDER;
    locations.requestLocationUpdates(provider,60000L,15f,locationListener,Looper.getMainLooper());
    Location last=locations.getLastKnownLocation(provider);if(last!=null)saveLocation(last);
  }
  private void saveLocation(Location l){
    try{
      long age=Math.abs(System.currentTimeMillis()-l.getTime());
      if(age>600000L || !l.hasAccuracy() || l.getAccuracy()>5000f){
        Log.i(TAG,"Ignoring stale or imprecise recovery location; enable Precise location and GPS.");
        return;
      }
      lastLocation=l;
      if(!locationEnabled)return;
      JSONObject item=new JSONObject();item.put("device_id",deviceId);item.put("latitude",l.getLatitude());item.put("longitude",l.getLongitude());
      item.put("accuracy_m",l.hasAccuracy()?l.getAccuracy():JSONObject.NULL);java.text.SimpleDateFormat stamp=new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",java.util.Locale.US);stamp.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));item.put("captured_at",stamp.format(new java.util.Date(l.getTime())));
      SharedPreferences p=getSharedPreferences("anywherepc_recovery_queue",MODE_PRIVATE);
      JSONArray q=new JSONArray(p.getString("locations","[]"));q.put(item);
      while(q.length()>100)q.remove(0);
      p.edit().putString("locations",q.toString()).apply();
      flushLocationsAsync();
    }catch(Exception e){Log.w(TAG,"Could not queue location",e);}
  }
  @SuppressLint("MissingPermission")
  private void startBle(){
    if(Build.VERSION.SDK_INT>=31 &&
      (checkSelfPermission(android.Manifest.permission.BLUETOOTH_ADVERTISE)!=android.content.pm.PackageManager.PERMISSION_GRANTED ||
       checkSelfPermission(android.Manifest.permission.BLUETOOTH_SCAN)!=android.content.pm.PackageManager.PERMISSION_GRANTED ||
       checkSelfPermission(android.Manifest.permission.BLUETOOTH_CONNECT)!=android.content.pm.PackageManager.PERMISSION_GRANTED))
      throw new SecurityException("Bluetooth permissions are missing.");
    BluetoothManager manager=(BluetoothManager)getSystemService(BLUETOOTH_SERVICE);
    BluetoothAdapter adapter=manager==null?null:manager.getAdapter();
    if(adapter==null||!adapter.isEnabled())throw new IllegalStateException("Turn Bluetooth on to enable nearby recovery.");
    advertiser=adapter.getBluetoothLeAdvertiser();scanner=adapter.getBluetoothLeScanner();
    if(advertiser==null||scanner==null)throw new IllegalStateException("This phone does not support BLE advertising and scanning.");
    rotateBeacon();
    scanCallback=new ScanCallback(){
      @Override public void onScanResult(int callbackType,ScanResult result){
        byte[] data=result.getScanRecord()==null?null:result.getScanRecord().getServiceData(new ParcelUuid(SERVICE_UUID));
        if(data==null||data.length!=16)return;
        String observed=hex(data);
        if(observed.equals(beaconHash))return;
        long now=System.currentTimeMillis(),last=seenBeacons.containsKey(observed)?seenBeacons.get(observed):0L;
        if(now-last<30000L)return;
        seenBeacons.put(observed,now);
        if(seenBeacons.size()>500)seenBeacons.clear();
        JSONObject body=new JSONObject();
        try{body.put("action","encounter");body.put("device_id",deviceId);body.put("beacon_hash",observed);body.put("rssi",result.getRssi());body.put("detected_at",utcStamp(now));
          if(encounterLocationEnabled&&lastLocation!=null){body.put("latitude",lastLocation.getLatitude());body.put("longitude",lastLocation.getLongitude());body.put("accuracy_m",lastLocation.hasAccuracy()?lastLocation.getAccuracy():JSONObject.NULL);}
        }
        catch(Exception ignored){return;}
        queueBleOperation(body);
      }
      @Override public void onScanFailed(int error){Log.w(TAG,"BLE scan failed: "+error);}
    };
    ScanFilter filter=new ScanFilter.Builder().setServiceUuid(new ParcelUuid(SERVICE_UUID)).build();
    scanner.startScan(Collections.singletonList(filter),new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_POWER).build(),scanCallback);
    rotateTask=new Runnable(){public void run(){if(!running)return;rotateBeacon();handler.postDelayed(this,120000L);}};
    handler.postDelayed(rotateTask,120000L);
  }
  @SuppressLint("MissingPermission")
  private void rotateBeacon(){
    try{
      if(advertiser==null)return;
      if(advertiseCallback!=null){try{advertiser.stopAdvertising(advertiseCallback);}catch(Exception ignored){}}
      byte[] raw=new byte[16];new java.security.SecureRandom().nextBytes(raw);beaconHash=hex(raw);
      JSONObject body=new JSONObject();body.put("action","publish");body.put("device_id",deviceId);body.put("beacon_hash",beaconHash);body.put("ttl_minutes",1440);body.put("published_at",utcStamp(System.currentTimeMillis()));
      queueBleOperation(body);
      AdvertiseSettings settings=new AdvertiseSettings.Builder().setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_POWER)
        .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_LOW).setConnectable(true).setTimeout(0).build();
      // Keep the 128-bit service UUID in the primary packet and put the 16-byte
      // rotating identifier in the scan response to stay within legacy 31-byte limits.
      AdvertiseData data=new AdvertiseData.Builder().addServiceUuid(new ParcelUuid(SERVICE_UUID))
        .setIncludeDeviceName(false).build();
      AdvertiseData response=new AdvertiseData.Builder()
        .addServiceData(new ParcelUuid(SERVICE_UUID),raw).setIncludeDeviceName(false).build();
      advertiseCallback=new AdvertiseCallback(){
        @Override public void onStartSuccess(AdvertiseSettings s){Log.i(TAG,"Rotating recovery beacon active");}
        @Override public void onStartFailure(int e){Log.w(TAG,"BLE advertise failed: "+e);}
      };
      advertiser.startAdvertising(settings,data,response,advertiseCallback);
    }catch(Exception e){Log.w(TAG,"Beacon rotation failed",e);}
  }
  private void scheduleFlush(){
    flushTask=new Runnable(){public void run(){if(!running)return;flushLocationsAsync();flushBleOperationsAsync();handler.postDelayed(this,60000L);}};
    handler.postDelayed(flushTask,60000L);
  }
  private synchronized void queueBleOperation(JSONObject operation){
    try{
      SharedPreferences p=getSharedPreferences("anywherepc_recovery_queue",MODE_PRIVATE);
      JSONArray q=new JSONArray(p.getString("ble_ops","[]"));q.put(operation);
      while(q.length()>300)q.remove(0);
      p.edit().putString("ble_ops",q.toString()).apply();
      flushBleOperationsAsync();
    }catch(Exception e){Log.w(TAG,"Could not queue BLE recovery report",e);}
  }
  private void flushLocationsAsync(){
    if(!locationFlushRunning.compareAndSet(false,true))return;
    new Thread(()->{try{flushLocations();}finally{locationFlushRunning.set(false);}},"AnywherePC-LocationUpload").start();
  }
  private void flushBleOperationsAsync(){
    if(!bleFlushRunning.compareAndSet(false,true))return;
    new Thread(()->{try{flushBleOperations();}finally{bleFlushRunning.set(false);}},"AnywherePC-BLEUpload").start();
  }
  private synchronized void flushBleOperations(){
    try{
      SharedPreferences p=getSharedPreferences("anywherepc_recovery_queue",MODE_PRIVATE);
      JSONArray q=new JSONArray(p.getString("ble_ops","[]"));if(q.length()==0)return;
      JSONArray remaining=new JSONArray();
      for(int i=0;i<q.length();i++){
        JSONObject operation=q.getJSONObject(i);
        if(i>=20){remaining.put(operation);continue;}
        if(operation.has("latitude")&&!operation.has("area_name")){
          String area=resolveAreaName(operation.optDouble("latitude"),operation.optDouble("longitude"));
          if(area!=null&&!area.isEmpty())operation.put("area_name",area);
        }
        if(!post("/functions/v1/device-ble-recovery",operation))remaining.put(operation);
      }
      p.edit().putString("ble_ops",remaining.toString()).apply();
    }catch(Exception e){Log.w(TAG,"BLE recovery queue flush failed",e);}
  }
  private synchronized void flushLocations(){
    try{
      SharedPreferences p=getSharedPreferences("anywherepc_recovery_queue",MODE_PRIVATE);
      JSONArray q=new JSONArray(p.getString("locations","[]"));if(q.length()==0)return;
      JSONArray remaining=new JSONArray();
      for(int i=0;i<q.length();i++){
        JSONObject item=q.getJSONObject(i);
        if(i>=10){remaining.put(item);continue;}
        JSONObject payload=new JSONObject(item.toString());
        if(!payload.has("area_name")){
          try{
            Geocoder geocoder=new Geocoder(this,java.util.Locale.getDefault());
            List<Address> addresses=geocoder.getFromLocation(payload.getDouble("latitude"),payload.getDouble("longitude"),1);
            if(addresses!=null&&!addresses.isEmpty()){
              Address a=addresses.get(0);java.util.LinkedHashSet<String> parts=new java.util.LinkedHashSet<>();
              String[] candidates={a.getSubLocality(),a.getLocality(),a.getSubAdminArea(),a.getAdminArea(),a.getCountryName()};
              for(String part:candidates)if(part!=null&&!part.trim().isEmpty())parts.add(part.trim());
              if(!parts.isEmpty()){String area=android.text.TextUtils.join(", ",parts);payload.put("area_name",area);item.put("area_name",area);}
            }
          }catch(Exception geocodeError){Log.d(TAG,"Area-name lookup unavailable; coordinates will still be saved.");}
        }
        if(!post("/functions/v1/device-location-report",payload))remaining.put(item);
      }
      p.edit().putString("locations",remaining.toString()).apply();
    }catch(Exception e){Log.w(TAG,"Offline location queue flush failed",e);}
  }
  private String resolveAreaName(double latitude,double longitude){
    try{
      Geocoder geocoder=new Geocoder(this,java.util.Locale.getDefault());
      List<Address> addresses=geocoder.getFromLocation(latitude,longitude,1);
      if(addresses==null||addresses.isEmpty())return null;
      Address a=addresses.get(0);java.util.LinkedHashSet<String> parts=new java.util.LinkedHashSet<>();
      String[] candidates={a.getSubLocality(),a.getLocality(),a.getSubAdminArea(),a.getAdminArea(),a.getCountryName()};
      for(String part:candidates)if(part!=null&&!part.trim().isEmpty())parts.add(part.trim());
      return parts.isEmpty()?null:android.text.TextUtils.join(", ",parts);
    }catch(Exception e){return null;}
  }
  private boolean post(String path,JSONObject body){
    HttpURLConnection c=null;
    try{
      c=(HttpURLConnection)new URL(base+path).openConnection();c.setRequestMethod("POST");c.setConnectTimeout(8000);c.setReadTimeout(10000);c.setDoOutput(true);
      c.setRequestProperty("Content-Type","application/json");c.setRequestProperty("apikey",anon);c.setRequestProperty("Authorization","Bearer "+token);
      byte[] bytes=body.toString().getBytes("UTF-8");c.setFixedLengthStreamingMode(bytes.length);
      try(OutputStream out=c.getOutputStream()){out.write(bytes);}int code=c.getResponseCode();
      InputStream in=code>=200&&code<300?c.getInputStream():c.getErrorStream();
      StringBuilder response=new StringBuilder();
      if(in!=null){try(BufferedReader reader=new BufferedReader(new InputStreamReader(in,"UTF-8"))){String line;while((line=reader.readLine())!=null)response.append(line);}}
      if(code==400)return true; // Invalid payload cannot become valid by retrying.\n      if(code==401||code==403||code==404)return false; // Keep queued reports through auth or endpoint failures.
      if(code<200||code>=300)return false;
      if("encounter".equals(body.optString("action"))){
        try{JSONObject parsed=new JSONObject(response.toString());if(parsed.has("matched")&&!parsed.optBoolean("matched"))return false;}catch(Exception ignored){}
      }
      return true;
    }catch(Exception e){return false;}finally{if(c!=null)c.disconnect();}
  }
  private static String utcStamp(long millis){java.text.SimpleDateFormat f=new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",java.util.Locale.US);f.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));return f.format(new java.util.Date(millis));}
  private static String hex(byte[] a){StringBuilder s=new StringBuilder();for(byte b:a)s.append(String.format(java.util.Locale.US,"%02x",b&255));return s.toString();}
  @SuppressLint("MissingPermission")
  private void stopRecovery(){
    running=false;if(rotateTask!=null)handler.removeCallbacks(rotateTask);if(flushTask!=null)handler.removeCallbacks(flushTask);
    try{if(locations!=null&&locationListener!=null)locations.removeUpdates(locationListener);}catch(Exception ignored){}
    try{if(scanner!=null&&scanCallback!=null)scanner.stopScan(scanCallback);}catch(Exception ignored){}
    try{if(advertiser!=null&&advertiseCallback!=null)advertiser.stopAdvertising(advertiseCallback);}catch(Exception ignored){}
    if(Build.VERSION.SDK_INT>=24)stopForeground(STOP_FOREGROUND_REMOVE);else stopForeground(true);
  }
  @Override public void onDestroy(){stopRecovery();super.onDestroy();}
  @Override public IBinder onBind(Intent i){return null;}
}