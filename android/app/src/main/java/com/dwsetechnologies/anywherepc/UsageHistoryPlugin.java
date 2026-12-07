package com.dwsetechnologies.anywherepc;

import android.app.AppOpsManager;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Process;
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
        Collections.sort(entries,new Comparator<Map.Entry<String,long[]>>(){
            @Override public int compare(Map.Entry<String,long[]> a,Map.Entry<String,long[]> b){
                return Long.compare(b.getValue()[0],a.getValue()[0]);
            }
        });
        JSArray apps=new JSArray();
        for(int i=0;i<Math.min(40,entries.size());i++){
            Map.Entry<String,long[]> e=entries.get(i);
            String label=e.getKey();
            try{ApplicationInfo info=pm.getApplicationInfo(e.getKey(),0);label=pm.getApplicationLabel(info).toString();}catch(Exception ignored){}
            JSObject app=new JSObject();app.put("app",label);app.put("package",e.getKey());
            app.put("foreground_ms",e.getValue()[0]);app.put("last_used_at",e.getValue()[1]);apps.put(app);
        }
        JSObject result=new JSObject();result.put("days",days);result.put("period_start",start);
        result.put("period_end",end);result.put("apps",apps);call.resolve(result);
    }
}