// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.gilboyjohn.corecut.touch;

import android.app.Activity;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.InstallStateUpdatedListener;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.InstallStatus;
import com.google.android.play.core.install.model.UpdateAvailability;
import java.util.UUID;
import org.json.JSONException;
import org.json.JSONObject;

/** Play owns consent, download and installation. Only a user action can request restart. */
final class MobileUpdates {
    private static MobileUpdates instance;
    static MobileUpdates get(Context context) {
        if(instance==null) instance=new MobileUpdates(AppUpdateManagerFactory.create(context.getApplicationContext()));
        return instance;
    }

    private final AppUpdateManager manager;
    private final Handler main=new Handler(Looper.getMainLooper());
    private Editor screen;
    private int generation, code, dismissed=-1;
    private String state="idle", token;
    private long received, size;
    private boolean completing;
    private final InstallStateUpdatedListener listener=event->{
        if(screen!=null && screen.getPackageName().equals(event.packageName())) {
            generation++;
            progress(event.installStatus(),event.bytesDownloaded(),event.totalBytesToDownload());
        }
    };

    MobileUpdates(AppUpdateManager manager) { this.manager=manager; }

    void attach(Editor activity) {
        if(screen==activity) { emit(false); return; }
        if(screen!=null) detach(screen);
        screen=activity;
        manager.registerListener(listener);
        emit(false);
        if(!completing) inspect(false,false);
    }
    void detach(Editor activity) {
        if(activity!=screen) return;
        manager.unregisterListener(listener);
        screen=null;
        token=null;
        generation++;
    }
    private void emit(boolean prompt) {
        if(screen==null) return;
        try {
            JSONObject packet=new JSONObject().put("state",state).put("code",code)
                    .put("size",size).put("received",received).put("prompt",prompt && dismissed!=code);
            screen.send("update:"+packet);
        } catch(JSONException impossible) { throw new IllegalStateException(impossible); }
    }
    private void show(String status) {
        state=status;
        if(!"ready".equals(status)) token=null;
        emit("ready".equals(status));
    }
    private void progress(int status,long bytes,long total) {
        received=bytes;
        size=total;
        switch(status) {
            case InstallStatus.PENDING:
            case InstallStatus.DOWNLOADING: show("downloading"); break;
            case InstallStatus.DOWNLOADED: if(!completing) show("ready"); break;
            case InstallStatus.INSTALLING: show("installing"); break;
            case InstallStatus.INSTALLED: completing=false; show("current"); break;
            case InstallStatus.CANCELED: completing=false; show("cancelled"); break;
            default: completing=false; show("error");
        }
    }
    private void inspect(boolean manual, boolean start) {
        int id=++generation;
        int expected=code;
        if(manual) show("checking");
        manager.getAppUpdateInfo().addOnCompleteListener(result->{
            if(id!=generation || screen==null) return;
            if(!result.isSuccessful()) { show("error"); return; }
            AppUpdateInfo info=result.getResult();
            if(!screen.getPackageName().equals(info.packageName())) { show("error"); return; }
            int availability=info.updateAvailability();
            if(availability==UpdateAvailability.UPDATE_NOT_AVAILABLE) { show("current"); return; }
            if(availability!=UpdateAvailability.UPDATE_AVAILABLE &&
                    availability!=UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS) {
                show("error"); return;
            }
            code=info.availableVersionCode();
            int status=info.installStatus();
            if(status==InstallStatus.PENDING || status==InstallStatus.DOWNLOADING
                    || status==InstallStatus.DOWNLOADED || status==InstallStatus.INSTALLING) {
                progress(info.installStatus(),info.bytesDownloaded(),info.totalBytesToDownload());
                return;
            }
            AppUpdateOptions options=AppUpdateOptions.defaultOptions(AppUpdateType.FLEXIBLE);
            if(!info.isUpdateTypeAllowed(options)) { show("store"); return; }
            // Each Play offer is single-use. A newer offer needs another explicit tap.
            if(!start || expected!=code || !screen.canUpdate()) { show("available"); return; }
            show("consent");
            manager.startUpdateFlow(info,screen,options).addOnCompleteListener(flow->{
                if(id!=generation || screen==null) return; // onResume re-queries Play.
                if(!flow.isSuccessful()) { show("error"); return; }
                if(flow.getResult()==Activity.RESULT_OK) inspect(false,false);
                else show(flow.getResult()==Activity.RESULT_CANCELED?"cancelled":"error");
            });
        });
    }

    private void restart() {
        if(!"ready".equals(state) || token!=null || !screen.canUpdate()) { emit(false); return; }
        String challenge=UUID.randomUUID().toString();
        token=challenge;
        screen.send("update:{\"token\":\""+challenge+"\",\"code\":"+code+"}");
        main.postDelayed(()->{
            if(challenge.equals(token)) { token=null; emit(false); }
        },10000);
    }
    void receive(Editor actor,String command) {
        if(actor!=screen || completing) return;
        try {
            JSONObject request=new JSONObject(command);
            String action=request.getString("action");
            if("state".equals(action)) { emit(false); return; }
            if("later".equals(action)) { dismissed=code; token=null; return; }
            if("safe".equals(action)) {
                if(token==null || !token.equals(request.optString("token"))) return;
                token=null;
                if(!request.optBoolean("ready") || !screen.canUpdate() || !"ready".equals(state)) {
                    emit(false); return;
                }
                generation++;
                completing=true;
                show("installing");
                manager.completeUpdate().addOnFailureListener(error->{
                    completing=false;
                    show("error");
                });
                return;
            }
            if(token!=null || "consent".equals(state) || "installing".equals(state)
                    || "checking".equals(state) || "downloading".equals(state)) return;
            if("check".equals(action)) inspect(true,false);
            if("download".equals(action) && "available".equals(state)) inspect(true,true);
            if("install".equals(action)) restart();
        } catch(JSONException malformed) { /* No free-form commands. */ }
    }
}
