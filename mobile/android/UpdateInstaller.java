// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.gilboyjohn.corecut.touch;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.pm.Signature;
import android.os.Build;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.UUID;
import java.util.function.BooleanSupplier;

/** Only the direct-distribution Android build can update itself from an APK. */
final class UpdateInstaller {
    private static final String CONFIRM="android.content.pm.action.CONFIRM_INSTALL";
    private static final long TIMEOUT=30*60*1000L;
    private static boolean staging;
    private static volatile boolean cancelled;

    private static SharedPreferences state(Context context){
        return context.getSharedPreferences("corecut.install",Context.MODE_PRIVATE);
    }

    private static void checkpoint() throws InterruptedIOException {
        if(cancelled || Thread.currentThread().isInterrupted())throw new InterruptedIOException();
    }

    private static void checkpoint(BooleanSupplier stillAllowed) throws InterruptedIOException {
        checkpoint();
        if(stillAllowed==null || !stillAllowed.getAsBoolean())throw new InterruptedIOException();
    }

    // Run once before archive parsing and once on the bytes going into the session.
    static void verify(InputStream input,OutputStream output,long size,String sha) throws IOException {
        if(size<=0 || sha==null || !sha.matches("[0-9a-fA-F]{64}"))throw new IOException("Invalid update metadata");
        MessageDigest digest;
        try{digest=MessageDigest.getInstance("SHA-256");}
        catch(NoSuchAlgorithmException impossible){throw new AssertionError(impossible);}
        byte[] buffer=new byte[128*1024];
        long left=size;
        for(int read;(read=input.read(buffer))!=-1;){
            checkpoint();
            if(read>left)throw new IOException("Update too long");
            left-=read;
            digest.update(buffer,0,read);
            if(output!=null)output.write(buffer,0,read);
        }
        if(left!=0)throw new IOException("Incomplete update");
        byte[] expected=new byte[32];
        for(int i=0;i<expected.length;i++)expected[i]=(byte)Integer.parseInt(sha.substring(i*2,i*2+2),16);
        if(!MessageDigest.isEqual(expected,digest.digest()))throw new IOException("Update checksum mismatch");
    }

    private static boolean inside(File file,File root) throws IOException {
        return file.getPath().startsWith(root.getCanonicalPath()+File.separator);
    }

    private static Signature signer(PackageInfo info) throws IOException {
        if(info.signingInfo==null || info.signingInfo.hasMultipleSigners())throw new IOException("Invalid signing identity");
        Signature[] current=info.signingInfo.getApkContentsSigners();
        if(current==null || current.length!=1 || current[0]==null)throw new IOException("Missing update signer");
        return current[0];
    }

    @SuppressWarnings("deprecation") // int flags are supported from Android 10.
    private static File check(Context context,File apk,long size,String sha,String version,long code)
            throws IOException,PackageManager.NameNotFoundException {
        File file=apk.getCanonicalFile();
        if(Files.isSymbolicLink(apk.toPath()) || !file.isFile() || file.length()!=size
                || !(inside(file,context.getCacheDir()) || inside(file,context.getFilesDir())
                || inside(file,context.getNoBackupFilesDir())))throw new IOException("Invalid private APK");
        try(InputStream input=new FileInputStream(file)){verify(input,null,size,sha);}
        checkpoint();
        String name=context.getPackageName();
        PackageManager pm=context.getPackageManager();
        PackageInfo installed=pm.getPackageInfo(name,PackageManager.GET_SIGNING_CERTIFICATES);
        PackageInfo archive=pm.getPackageArchiveInfo(file.getPath(),PackageManager.GET_SIGNING_CERTIFICATES);
        if(archive==null || !name.equals(archive.packageName) || code<=installed.getLongVersionCode()
                || code!=archive.getLongVersionCode() || version==null || version.isEmpty()
                || !version.equals(archive.versionName) || !signer(installed).equals(signer(archive)))
            throw new IOException("Unexpected update identity");
        return file;
    }

    // Android fills in the status and session ID. A unique action and explicit
    // component bind this mutable callback to our current transaction alone.
    private static PendingIntent callback(Context context,int id,String action,int flags){
        if(Build.VERSION.SDK_INT>=31)flags|=PendingIntent.FLAG_MUTABLE;
        Intent target=new Intent(context,InstallResult.class).setPackage(context.getPackageName()).setAction(action);
        return PendingIntent.getBroadcast(context,id,target,flags);
    }

    /** Worker thread. The caller owns the private download. */
    static void install(Context context,File apk,long size,String sha,String version,long code,
                        boolean allowUnattended) throws IOException {
        install(context,apk,size,sha,version,code,allowUnattended,()->true);
    }

    static void install(Context context,File apk,long size,String sha,String version,long code,
                        boolean allowUnattended,BooleanSupplier stillAllowed) throws IOException {
        synchronized(UpdateInstaller.class){
            if(active(context))throw new IOException("Update already in progress");
            staging=true;
            cancelled=false;
        }
        int id=-1;
        boolean committed=false;
        try{
            checkpoint(stillAllowed);
            PackageManager pm=context.getPackageManager();
            if(!pm.canRequestPackageInstalls())throw new IOException("Install permission required");
            File file=check(context,apk,size,sha,version,code);
            checkpoint(stillAllowed);
            PackageInstaller installer=pm.getPackageInstaller();
            PackageInstaller.SessionParams params=new PackageInstaller.SessionParams(
                PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            params.setAppPackageName(context.getPackageName());
            params.setSize(size);
            if(Build.VERSION.SDK_INT>=33)params.setPackageSource(PackageInstaller.PACKAGE_SOURCE_DOWNLOADED_FILE);
            if(Build.VERSION.SDK_INT>=31){
                params.setRequireUserAction(allowUnattended ? PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED
                    : PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
            }
            id=installer.createSession(params);
            String action=context.getPackageName()+".INSTALL."+UUID.randomUUID();
            if(!state(context).edit().clear().putInt("id",id).putString("action",action)
                    .putLong("code",code).putString("version",version)
                    .putLong("started",System.currentTimeMillis()).commit())
                throw new IOException("Cannot track update");
            try(PackageInstaller.Session session=installer.openSession(id)){
                try(InputStream input=new FileInputStream(file);OutputStream output=session.openWrite("base.apk",0,size)){
                    verify(input,output,size,sha);
                    session.fsync(output);
                }
                checkpoint(stillAllowed);
                synchronized(UpdateInstaller.class){
                    if(!pm.canRequestPackageInstalls())throw new IOException("Install permission revoked");
                    PendingIntent result=callback(context,id,action,0);
                    checkpoint(stillAllowed);
                    session.commit(result.getIntentSender());
                    committed=true;
                }
            }
        }catch(InterruptedIOException stopped){
            cancelled=true;
        }catch(PackageManager.NameNotFoundException|RuntimeException error){
            throw new IOException("Android could not queue the update",error);
        }finally{
            synchronized(UpdateInstaller.class){
                try{
                    if(!committed || cancelled){
                        if(id>=0)abandon(context,id);
                        if(id>=0 || cancelled)clear(context,cancelled ? "cancelled" : null);
                    }
                }finally{
                    staging=false;
                    cancelled=false;
                }
            }
        }
    }

    private static void abandon(Context context,int id){
        try{context.getPackageManager().getPackageInstaller().abandonSession(id);}
        catch(RuntimeException ignored){/* Already removed or being installed. */}
    }

    private static void clear(Context context,String result){
        SharedPreferences state=state(context);
        String action=state.getString("action",null);
        if(action!=null)try{
            PendingIntent callback=callback(context,state.getInt("id",-1),action,PendingIntent.FLAG_NO_CREATE);
            if(callback!=null)callback.cancel();
        }catch(RuntimeException ignored){/* Forgetting the action invalidates late callbacks too. */}
        state.edit().clear().putString("result",result).apply();
    }

    static synchronized boolean active(Context context){
        return staging || state(context).contains("id");
    }

    static synchronized void cancel(Context context){
        if(staging){cancelled=true;return;}
        int id=state(context).getInt("id",-1);
        if(id>=0){
            abandon(context,id);
            clear(context,"cancelled");
        }
    }

    @SuppressWarnings("deprecation") // Older releases lack typed getParcelableExtra.
    static synchronized void receive(Context context,Intent result){
        SharedPreferences state=state(context);
        int id=state.getInt("id",-1);
        String action=state.getString("action",null);
        if(id<0 || action==null || result==null || !action.equals(result.getAction())
                || id!=result.getIntExtra(PackageInstaller.EXTRA_SESSION_ID,-1))return;
        String name=result.getStringExtra(PackageInstaller.EXTRA_PACKAGE_NAME);
        if(name!=null && !context.getPackageName().equals(name))return;
        int status=result.getIntExtra(PackageInstaller.EXTRA_STATUS,Integer.MIN_VALUE);
        if(status==PackageInstaller.STATUS_PENDING_USER_ACTION){
            Object extra=result.getParcelableExtra(Intent.EXTRA_INTENT);
            Intent prompt=extra instanceof Intent ? (Intent)extra : null;
            if(prompt==null || !CONFIRM.equals(prompt.getAction()) || prompt.getPackage()==null
                    || id!=prompt.getIntExtra(PackageInstaller.EXTRA_SESSION_ID,-1)){
                abandon(context,id);
                clear(context,"failed");
                return;
            }
            state.edit().putString("confirm",prompt.getPackage()).apply();
        }else if(status==PackageInstaller.STATUS_SUCCESS){
            // Recheck the actual installed version on return to the editor.
            state.edit().remove("confirm").putBoolean("complete",true).apply();
        }else if(status>0){
            clear(context,status==PackageInstaller.STATUS_FAILURE_ABORTED ? "cancelled" : "failed");
        }
    }

    @SuppressWarnings("deprecation")
    private static void confirm(Activity activity,int id,String target){
        // Reconstruct a system-only prompt. Never forward a nested Intent, URI,
        // grant, component or arbitrary extras into the visible editor's task.
        Intent prompt=new Intent(CONFIRM).setPackage(target).putExtra(PackageInstaller.EXTRA_SESSION_ID,id);
        ResolveInfo match=activity.getPackageManager().resolveActivity(prompt,
            PackageManager.MATCH_DEFAULT_ONLY | PackageManager.MATCH_SYSTEM_ONLY);
        ActivityInfo info=match==null ? null : match.activityInfo;
        if(info==null || !target.equals(info.packageName))throw new SecurityException("No system installer");
        activity.startActivity(prompt.setClassName(info.packageName,info.name));
    }

    /** Poll from the idle, resumed editor. The process may die during replacement. */
    @SuppressWarnings("deprecation")
    static synchronized String takeResult(Context context){
        if(staging)return null;
        SharedPreferences state=state(context);
        int id=state.getInt("id",-1);
        if(id>=0){
            try{
                PackageManager pm=context.getPackageManager();
                String name=context.getPackageName();
                PackageInfo installed=pm.getPackageInfo(name,0);
                long now=System.currentTimeMillis();
                long age=now-state.getLong("started",0);
                if(installed.getLongVersionCode()==state.getLong("code",-1)
                        && state.getString("version","").equals(installed.versionName)){
                    clear(context,"installed");
                }else{
                    PackageInstaller.SessionInfo session=pm.getPackageInstaller().getSessionInfo(id);
                    if(age<0 || age>TIMEOUT)throw new IOException("Update session expired");
                    // Session removal, broadcast delivery and the replacement
                    // becoming visible to PackageManager are not atomic.
                    if(session==null || state.getBoolean("complete",false)){
                        if(!state.contains("ending"))state.edit().putLong("ending",now).apply();
                        long wait=now-state.getLong("ending",now);
                        if(wait>=0 && wait<3000)return null;
                        throw new IOException("Update was not applied");
                    }
                    if(!session.isSealed()
                            || !name.equals(session.getInstallerPackageName()) || !name.equals(session.getAppPackageName()))
                        throw new IOException("Update session unavailable");
                    String target=state.getString("confirm",null);
                    if(target!=null && context instanceof Activity){
                        Activity activity=(Activity)context;
                        if(!activity.isFinishing() && !activity.isDestroyed() && activity.hasWindowFocus()){
                            state.edit().remove("confirm").apply();
                            confirm(activity,id,target);
                        }
                    }
                }
            }catch(IOException|PackageManager.NameNotFoundException|RuntimeException error){
                abandon(context,id);
                clear(context,"failed");
            }
        }
        String result=state.getString("result",null);
        if(result!=null)state.edit().remove("result").apply();
        return result;
    }
}
