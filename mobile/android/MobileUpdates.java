// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.gilboyjohn.corecut.touch;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import java.io.File;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

/** All state transitions run on the main thread. The worker receives snapshots
 * of verified metadata, never paths, URLs, APK bytes or commands from a page. */
final class MobileUpdates {
    private static MobileUpdates instance;
    static MobileUpdates get(Context ctx){
        if(instance==null)instance=new MobileUpdates(ctx.getApplicationContext());
        return instance;
    }

    private final Context app;
    private final PackageInfo installed;
    private final SharedPreferences prefs;
    private final Handler main=new Handler(Looper.getMainLooper());
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private Editor screen;
    private UpdateFeed offer;
    private Runnable finishJob;
    private volatile int generation;
    private long received;
    private String state="idle",message="",token;
    private boolean permission,automatic,loading,staging,firstLaunch=true;
    private final Runnable resume=this::resume;
    private final Runnable poll=this::poll;

    private MobileUpdates(Context context){
        app=context;
        installed=UpdateFeed.installed(app);
        prefs=app.getSharedPreferences("mobile.updates",Context.MODE_PRIVATE);
        String saved=prefs.getString("offer",null);
        if(saved!=null){
            try{
                String channel=prefs.getString("channel","preview");
                if(channel.equals("preview")||flag("beta")){
                    UpdateFeed prior=new UpdateFeed(saved,channel,UpdateFeed.signer(installed),app.getPackageName());
                    if(prior.code>installed.getLongVersionCode())offer=prior;
                }
            }catch(Exception bad){/* A local write was interrupted or the app signer changed. */}
        }
        if(offer==null)prefs.edit().remove("offer").apply();
        restore();
        File keep=offer==null?null:offer.file(app);
        worker.execute(()->{
            File[] files=app.getNoBackupFilesDir().listFiles();
            if(files!=null)for(File f:files){
                if(!f.equals(keep)&&f.getName().matches("update([.]part|-[0-9a-f]{64}[.]apk)"))f.delete();
            }
        });
    }

    private boolean flag(String key){return prefs.getBoolean(key,key.equals("notify"));}
    private boolean enabled(){return flag("consent")&&flag("autoCheck");}
    private String network(){return prefs.getString("network","wifi");}
    private boolean due(){
        long elapsed=System.currentTimeMillis()-prefs.getLong("last",0);
        return elapsed<0||elapsed>=UpdateJob.DAY;
    }
    private boolean present(){
        return offer!=null&&offer.file(app).length()==offer.size;
    }
    private void restore(){
        state=offer==null?"idle":present()?"ready":"available";
        received=present()?offer.size:0;
        message="";
    }
    private boolean deferred(){
        return offer!=null&&prefs.getLong("laterCode",0)==offer.code
            &&System.currentTimeMillis()<prefs.getLong("laterUntil",0);
    }
    private void emit(boolean prompt){
        if(screen==null)return;
        try{
            JSONObject json=new JSONObject().put("state",state).put("version",installed.versionName)
                .put("latest",offer==null?"":offer.version).put("size",offer==null?0:offer.size)
                .put("notes",offer==null?"":offer.notes).put("received",received)
                .put("message",message).put("network",network())
                .put("prompt",prompt&&flag("notify")&&!deferred());
            for(String key:new String[]{"decided","consent","autoCheck","autoInstall","notify","beta"})
                json.put(key,flag(key));
            screen.send("update:"+json);
        }catch(JSONException impossible){throw new IllegalStateException(impossible);}
    }
    private void fail(String explanation){
        state="error";message=explanation;emit(false);
    }

    void attach(Editor activity){
        screen=activity;
        main.removeCallbacks(resume);
        if(UpdateInstaller.active(app))state="installing";
        emit(false);
        main.postDelayed(resume,450);
    }
    void detach(Editor activity){
        if(screen!=activity)return;
        if(staging)generation++;
        screen=null;
        main.removeCallbacks(poll);
        main.removeCallbacks(resume);
        if(token!=null){token=null;restore();}
    }
    private void resume(){
        if(screen==null)return;
        if(!screen.canUpdate()){main.postDelayed(resume,1000);return;}
        if(permission){
            permission=false;
            restore();
            message=app.getPackageManager().canRequestPackageInstalls()
                ?"Permission granted. Tap Install now to continue."
                :"Installation permission was not granted. You can try again later.";
            emit(false);
            return;
        }
        if(staging||UpdateInstaller.active(app)||"installing".equals(state)){poll();return;}
        String result=UpdateInstaller.takeResult(screen);
        if(result!=null){complete(result);return;}
        if(loading||token!=null)return;
        UpdateJob.schedule(app,enabled());
        boolean initial=firstLaunch;
        firstLaunch=false;
        if(enabled()&&(initial||due()))check(false);
        else if(offer!=null&&!deferred()){restore();offerUpdate(true);}
    }
    private void done(){
        loading=false;
        Runnable f=finishJob;
        finishJob=null;
        if(f!=null)f.run();
    }
    boolean scheduled(Runnable finished){
        if(!enabled()||loading||staging||token!=null||permission||UpdateInstaller.active(app))return false;
        if(!due()&&(offer==null||present()||deferred()||!canDownload()))return false;
        finishJob=finished;
        if(due())check(false);
        else download(true);
        return true;
    }
    void stopJob(){
        if(finishJob==null)return;
        finishJob=null;
        cancelTransfer();
    }
    private void cancelTransfer(){
        generation++;
        done();
        restore();
        emit(false);
    }
    private void check(boolean manual){
        if(loading||token!=null||staging||UpdateInstaller.active(app))return;
        int seq=++generation;
        loading=true;
        state="checking";message="";emit(false);
        boolean beta=flag("beta");
        worker.execute(()->{
            try{
                UpdateFeed fresh=UpdateFeed.latest(app,installed,beta);
                main.post(()->{
                    if(seq!=generation)return;
                    // A stale mirror cannot silently replace a newer signed offer.
                    if(offer!=null&&fresh.code<offer.code){
                        done();restore();message="The update list is out of date. Try again later.";emit(false);return;
                    }
                    if(offer!=null&&!offer.sha.equals(fresh.sha))offer.file(app).delete();
                    offer=fresh.code>installed.getLongVersionCode()?fresh:null;
                    SharedPreferences.Editor saved=prefs.edit().putLong("last",System.currentTimeMillis())
                        .putString("offer",offer==null?null:fresh.envelope).putString("channel",fresh.channel);
                    if(manual)saved.remove("laterCode");
                    saved.apply();
                    restore();
                    if(offer==null){state="current";done();emit(false);return;}
                    loading=false;
                    offerUpdate(!manual);
                });
            }catch(Exception e){
                main.post(()->{
                    if(seq!=generation)return;
                    done();
                    String error=e instanceof UpdateFeed.Rejected?"The update signature or details were invalid. Nothing was installed."
                        :"Could not check for updates. Check your connection and try again.";
                    if(present()){
                        restore();message=error+" The previous verified download is still available.";emit(false);
                    }else fail(error);
                });
            }
        });
    }
    private boolean canDownload(){
        return enabled()&&("any".equals(network())||("wifi".equals(network())&&
            UpdateFeed.wifi(app,app.getSystemService(android.net.ConnectivityManager.class).getActiveNetwork())));
    }
    private void offerUpdate(boolean auto){
        if(auto&&!deferred()&&!present()&&canDownload()){download(true);return;}
        done();
        if(auto&&present()&&enabled()&&flag("autoInstall")&&!"off".equals(network())&&!deferred()&&screen!=null
                &&app.getPackageManager().canRequestPackageInstalls()){
            emit(false);
            request(true);
        }else emit(auto);
    }
    private void download(boolean auto){
        if(offer==null||loading||staging||token!=null||UpdateInstaller.active(app))return;
        if(present()){restore();done();emit(false);return;}
        loading=true;
        int seq=++generation;
        UpdateFeed item=offer;
        boolean wifiOnly=auto&&network().equals("wifi");
        state="downloading";received=0;message="";emit(false);
        worker.execute(()->{
            try{
                item.download(app,wifiOnly,new UpdateFeed.Transfer(){
                    public boolean stopped(){return seq!=generation;}
                    public void progress(long bytes){
                        main.post(()->{if(seq==generation){received=bytes;emit(false);}});
                    }
                });
                main.post(()->{
                    if(seq!=generation)return;
                    restore();offerUpdate(auto);
                });
            }catch(Exception e){
                main.post(()->{
                    if(seq!=generation)return;
                    done();received=0;
                    fail(e instanceof UpdateFeed.Rejected?"The download did not match the signed release. Check again."
                        :"Download interrupted. Check your connection and available space, then try again.");
                });
            }
        });
    }

    private void request(boolean auto){
        if(screen==null||!present()||token!=null||loading||staging||permission||UpdateInstaller.active(app))return;
        automatic=auto;
        String challenge=UUID.randomUUID().toString();
        token=challenge;
        screen.send("update:{\"token\":\""+challenge+"\",\"automatic\":"+auto+"}");
        main.postDelayed(()->{
            if(challenge.equals(token)){token=null;restore();emit(false);}
        },10000);
    }
    private void install(boolean ready){
        token=null;
        if(!ready||screen==null||!screen.canUpdate()||!present()||(automatic&&(!enabled()||!flag("autoInstall")))){
            restore();
            message="Finish editing and return to Home to install.";
            emit(false);
            if(automatic&&screen!=null)main.postDelayed(resume,30000);
            return;
        }
        if(!app.getPackageManager().canRequestPackageInstalls()){
            restore();
            if(!automatic){
                try{
                    permission=true;
                    screen.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:"+app.getPackageName())));
                }catch(RuntimeException missing){
                    permission=false;message="Allow CoreCut Mobile to install apps in Android Settings, then try again.";
                }
            }
            emit(false);
            return;
        }
        UpdateFeed item=offer;
        boolean unattended=automatic&&flag("autoInstall");
        int seq=++generation;
        state="installing";message="";staging=true;emit(false);
        worker.execute(()->{
            try{
                UpdateInstaller.install(app,item.file(app),item.size,item.sha,item.version,item.code,
                    unattended,()->generation==seq);
                main.post(()->{staging=false;poll();});
            }catch(Exception e){
                item.file(app).delete();
                main.post(()->{
                    staging=false;received=0;done();
                    fail("Android could not verify or install this update. Check for updates to try again.");
                });
            }
        });
    }
    private void poll(){
        main.removeCallbacks(poll);
        if(screen==null)return;
        if(screen.canUpdate()&&!staging){
            String result=UpdateInstaller.takeResult(screen);
            if(result!=null){complete(result);return;}
            if(!UpdateInstaller.active(app)){restore();emit(false);return;}
        }
        main.postDelayed(poll,800);
    }
    private void complete(String result){
        restore();
        if("installed".equals(result))message="CoreCut Mobile was updated.";
        else{
            defer();
            message="cancelled".equals(result)?"Installation cancelled.":"Android could not install this update.";
        }
        emit(false);
    }
    private void defer(){
        if(offer!=null)prefs.edit().putLong("laterCode",offer.code)
            .putLong("laterUntil",System.currentTimeMillis()+UpdateJob.DAY).apply();
    }
    private void preferences(JSONObject json) throws JSONException {
        String mode=json.getString("network");
        if(!mode.matches("wifi|off|any"))return;
        boolean consent=json.getBoolean("consent");
        boolean auto=consent&&json.getBoolean("autoCheck");
        boolean beta=json.getBoolean("beta");
        boolean channelChanged=beta!=flag("beta");
        boolean changed=channelChanged||auto!=enabled()||!network().equals(mode);
        SharedPreferences.Editor edit=prefs.edit().putBoolean("decided",true).putBoolean("consent",consent)
            .putBoolean("autoCheck",auto).putBoolean("autoInstall",auto&&json.getBoolean("autoInstall"))
            .putBoolean("beta",beta).putString("network",mode).putBoolean("notify",json.getBoolean("notify"));
        if(channelChanged){
            if(offer!=null)offer.file(app).delete();
            offer=null;
            edit.remove("offer").remove("last").remove("laterCode");
        }
        edit.apply();
        if(changed)cancelTransfer();
        UpdateJob.schedule(app,auto);
        if(auto&&changed)check(false);
        else emit(false);
    }
    void receive(Editor actor,String command){
        if(actor!=screen)return;
        try{
            JSONObject data=new JSONObject(command);
            String action=data.getString("action");
            if(action.equals("state")){emit(false);return;}
            if(action.equals("cancel")){
                token=null;
                if(staging||UpdateInstaller.active(app)){generation++;UpdateInstaller.cancel(app);poll();}
                else{defer();cancelTransfer();}
                return;
            }
            if(action.equals("safe")){
                if(token!=null&&token.equals(data.optString("token")))install(data.optBoolean("ready",false));
                return;
            }
            if(staging||token!=null||permission||UpdateInstaller.active(app))return;
            switch(action){
                case "preferences":preferences(data);break;
                case "later":defer();break;
                case "check":check(true);break;
                case "download":if(!loading)download(false);break;
                case "install":request(false);break;
                default:break;
            }
        }catch(JSONException malformed){/* Never interpret free-form messages as updates. */}
    }
}
