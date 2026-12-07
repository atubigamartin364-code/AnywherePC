package com.dwsetechnologies.anywherepc;

import android.app.AppOpsManager;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.app.usage.UsageEvents;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Process;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.*;

@CapacitorPlugin(name = "UsageHistory")
public class UsageHistoryPlugin extends Plugin {
    private boolean hasUsageAccess() {
        AppOpsManager appOps=(AppOpsManager)getContext().getSystemService(Context.APP_OPS_SERVICE);
        int mode=appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS,Process.myUid(),getContext().getPackageName());
        return mode==AppOpsManager.MODE_ALLOWED;
    }

    @PluginMethod public void permissionStatus(PluginCall call) {
        JSObject out=new JSObject();out.put("granted",hasUsageAccess());call.resolve(out);
    }

    @PluginMethod public void requestAccess(PluginCall call) {
        try {
            Intent intent=new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
            intent.setData(Uri.parse("package:"+getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject out=new JSObject();out.put("opened",true);call.resolve(out);
        } catch(Exception e) { call.reject("Could not open Usage Access settings.",e); }
    }

    @PluginMethod public void getSummary(PluginCall call) {
        if(!hasUsageAccess()){call.reject("Grant Usage Access in Android Settings first.");return;}
        int days=call.getInt("days",1);
        if(days<1)days=1;if(days>7)days=7;
        long end=System.currentTimeMillis(),start=end-days*86400000L;
        UsageStatsManager manager=(UsageStatsManager)getContext().getSystemService(Context.USAGE_STATS_SERVICE);
        List<UsageStats> stats=manager.queryUsageStats(UsageStatsManager.INTERVAL_DAILY,start,end);
        Map<String,long[]> totals=new HashMap<>();
        if(stats!=null)for(UsageStats item:stats){
            String pkg=item.getPackageName();
            if(pkg==null||pkg.equals(getContext().getPackageName()))continue;
            long[] row=totals.get(pkg);
            if(row==null){row=new long[]{0,0};totals.put(pkg,row);}
            row[0]+=item.getTotalTimeInForeground();
            row[1]=Math.max(row[1],item.getLastTimeUsed());
        }
        PackageManager pm=getContext().getPackageManager();
        List<Map.Entry<String,long[]>> entries=new ArrayList<>(totals.entrySet());
        for(Iterator<Map.Entry<String,long[]>> it=entries.iterator();it.hasNext();){
            if(it.next().getValue()[0]<60000L)it.remove();
        }
        Collections.sort(entries,(a,b)->Long.compare(b.getValue()[0],a.getValue()[0]));
        JSArray apps=new JSArray();
        for(int i=0;i<Math.min(40,entries.size());i++){
            Map.Entry<String,long[]> e=entries.get(i);
            String label=appLabel(pm,e.getKey());
            JSObject app=new JSObject();app.put("app",label);app.put("package",e.getKey());
            app.put("foreground_ms",e.getValue()[0]);app.put("last_used_at",e.getValue()[1]);apps.put(app);
        }
        JSObject result=new JSObject();result.put("days",days);result.put("period_start",start);
        result.put("period_end",end);result.put("apps",apps);call.resolve(result);
    }

    /** Recent foreground/background transitions. Requires the owner to grant Android Usage Access. */
    @PluginMethod public void getEvents(PluginCall call) {
        if(!hasUsageAccess()){call.reject("Grant Usage Access in Android Settings first.");return;}
        int hours=call.getInt("hours",24);
        if(hours<1)hours=1;if(hours>72)hours=72;
        long end=System.currentTimeMillis(),start=end-hours*3600000L;
        UsageStatsManager manager=(UsageStatsManager)getContext().getSystemService(Context.USAGE_STATS_SERVICE);
        UsageEvents usageEvents=manager.queryEvents(start,end);
        JSArray rows=new JSArray();
        if(usageEvents==null){JSObject out=new JSObject();out.put("events",rows);out.put("period_start",start);out.put("period_end",end);call.resolve(out);return;}
        PackageManager pm=getContext().getPackageManager();
        UsageEvents.Event event=new UsageEvents.Event();
        int count=0;
        while(usageEvents.hasNextEvent()&&count<1000){
            usageEvents.getNextEvent(event);
            int type=event.getEventType();
            String kind=null;
            if(type==UsageEvents.Event.MOVE_TO_FOREGROUND || (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && type==UsageEvents.Event.ACTIVITY_RESUMED)) kind="app_opened";
            else if(type==UsageEvents.Event.MOVE_TO_BACKGROUND || (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && type==UsageEvents.Event.ACTIVITY_PAUSED)) kind="app_closed";
            if(kind==null)continue;
            String pkg=event.getPackageName();
            if(pkg==null||pkg.equals(getContext().getPackageName()))continue;
            JSObject row=new JSObject();
            row.put("event_type",kind);
            row.put("package",pkg);
            row.put("app",appLabel(pm,pkg));
            row.put("timestamp",event.getTimeStamp());
            rows.put(row);count++;
        }
        JSObject out=new JSObject();out.put("events",rows);out.put("period_start",start);out.put("period_end",end);call.resolve(out);
    }

    /** Reopen an installed app; restoring its internal screen/state remains app-dependent. */
    @PluginMethod public void launchApp(PluginCall call) {
        String packageName=call.getString("packageName");
        if(packageName==null||packageName.trim().isEmpty()){call.reject("Application package is required.");return;}
        try{
            Intent launch=getContext().getPackageManager().getLaunchIntentForPackage(packageName);
            if(launch==null){call.reject("This application cannot be launched from AnywherePC.");return;}
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(launch);
            JSObject out=new JSObject();out.put("opened",true);call.resolve(out);
        }catch(Exception e){call.reject("Could not reopen this application.",e);}
    }

    private String appLabel(PackageManager pm,String packageName){
        try{ApplicationInfo info=pm.getApplicationInfo(packageName,0);return pm.getApplicationLabel(info).toString();}
        catch(Exception ignored){return packageName;}
    }
}
