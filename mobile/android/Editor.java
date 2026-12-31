// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.gilboyjohn.corecut.touch;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.ContentValues;
import android.provider.MediaStore;
import android.widget.FrameLayout;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.DisplayCutout;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.*;
import java.io.*;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/** Offline shell. Only shipped resources are visible to the renderer.
 * Pick input documents explicitly. Export to a new scoped Downloads item. */
public final class Editor extends Activity {
    // build.py checks the bundle against this same portable pattern.
    private static final Pattern ASSET_NAME=Pattern.compile("[a-z]+(?:-[a-z]+)*[.](?:html|css|png|jpg|webp|webmanifest|js)|inter[.]woff2|inter-license[.]txt|(?:speech|whisper)-license[.]txt|help-(?:split|zoom|trim|captions)[.]gif|(?:speech|whisper-runtime)[.]wasm|(?:speech-en|whisper-base)[.]bin|title-fonts[.](?:bin|txt)");
    private static final String ORIGIN="https://appassets.androidplatform.net";
    private static final String HOME=ORIGIN+"/index.html";
    private WebView view;
    private ValueCallback<Uri[]> chooser;
    private WebMessagePort port;
    private int topInset=-1;
    private AlertDialog recovery;
    // The same worker owns all transfer state, including cleanup and timeouts.
    private final ScheduledThreadPoolExecutor io=new ScheduledThreadPoolExecutor(1);
    private ScheduledFuture<?> expiry;
    private volatile String transfer;
    private MobileUpdates updates;
    private boolean resumed;
    private SaveChunks chunks;
    private OutputStream stream;
    private Uri item;
    private long remaining;
    private static final int OPEN=11;

    @SuppressWarnings("deprecation") // Platform equivalents for Android 10 to 14.
    private void configureWindow(FrameLayout frame){
        Window window=getWindow();
        WindowManager.LayoutParams params=window.getAttributes();
        params.layoutInDisplayCutoutMode=Build.VERSION.SDK_INT>=30
            ?WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
            :WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        window.setAttributes(params);
        if(Build.VERSION.SDK_INT<35){
            window.setStatusBarColor(android.graphics.Color.TRANSPARENT);
            window.setStatusBarContrastEnforced(false);
        }
        if(Build.VERSION.SDK_INT>=30){
            window.setDecorFitsSystemWindows(false);
        }else{
            View decor=window.getDecorView();
            decor.setSystemUiVisibility(decor.getSystemUiVisibility()|View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                |View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN|View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
        frame.setOnApplyWindowInsetsListener((v,in)->{
            Insets i;
            if(Build.VERSION.SDK_INT>=30){
                i=in.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
            }else{
                // On Android 10 adjustResize includes the keyboard in the system window insets.
                i=in.getSystemWindowInsets();
                DisplayCutout cutout=in.getDisplayCutout();
                if(cutout!=null)i=Insets.max(i,Insets.of(cutout.getSafeInsetLeft(),cutout.getSafeInsetTop(),
                    cutout.getSafeInsetRight(),cutout.getSafeInsetBottom()));
            }
            // Paint the page behind the status bar. Only its controls need top clearance.
            // Leave the real top inset available to CSS env() until the port is ready.
            v.setPadding(i.left,0,i.right,i.bottom);
            if(topInset!=i.top){
                topInset=i.top;
                send("inset:"+topInset);
            }
            return in.inset(i.left,0,i.right,i.bottom);
        });
    }

    @SuppressWarnings("deprecation") // Android 10 has no WindowInsetsController.
    private void lightStatusBar(boolean lightSurface){
        if(Build.VERSION.SDK_INT>=30){
            WindowInsetsController controller=getWindow().getInsetsController();
            int mask=WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS;
            if(controller!=null)controller.setSystemBarsAppearance(lightSurface?mask:0,mask);
        }else{
            View decor=getWindow().getDecorView();
            int flags=decor.getSystemUiVisibility(),mask=View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            decor.setSystemUiVisibility(lightSurface?flags|mask:flags&~mask);
        }
    }

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        updates=MobileUpdates.get(this);
        io.setRemoveOnCancelPolicy(true);
        view=new WebView(this);
        FrameLayout frame=new FrameLayout(this);
        frame.setBackgroundColor(0xff0e1014);
        configureWindow(frame);
        frame.addView(view);
        setContentView(frame);
        WebSettings settings=view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        view.setWebViewClient(new WebViewClient(){
            @Override public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail detail){
                if(v!=view)return true;
                // A dead WebView cannot be reused. Drop stale callbacks and
                // discard any unpublished file before the user starts again.
                chooser=null;
                releaseView();
                if(!isFinishing()&&!isDestroyed()){
                    recovery=new AlertDialog.Builder(Editor.this)
                        .setTitle("Editor interrupted")
                        .setMessage("Open your last saved draft to continue. Any unfinished export needs to be restarted.")
                        .setPositiveButton("Open projects",(d,i)->recreate())
                        .setNegativeButton("Close",(d,i)->finish())
                        .setOnCancelListener(d->finish())
                        .show();
                }
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req){
                if(v==view && HOME.equals(v.getUrl()) && req.isForMainFrame() && req.hasGesture()
                        && !req.isRedirect() && "GET".equals(req.getMethod())){
                    try{
                        String link=req.getUrl().toString();
                        String target=GitHubLinks.RELEASES;
                        if(!target.equals(link)){
                            String version=getPackageManager().getPackageInfo(getPackageName(),0).versionName;
                            target=GitHubLinks.report(link,version);
                            if(target==null)return true;
                        }
                        startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(target))
                            .addCategory(Intent.CATEGORY_BROWSABLE));
                    }catch(android.content.ActivityNotFoundException | SecurityException
                            | android.content.pm.PackageManager.NameNotFoundException ex){
                        android.widget.Toast.makeText(Editor.this,"Open the CoreCut repository on GitHub in a browser.",
                            android.widget.Toast.LENGTH_LONG).show();
                    }
                }
                // Always stay in the editor, including after an external browser returns.
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest req){
                String url=req.getUrl().toString();
                if(url.startsWith(ORIGIN+"/") && req.getMethod().equals("GET")){
                    String name=url.substring(ORIGIN.length()+1);
                    if(ASSET_NAME.matcher(name).matches()){
                        String type=name.endsWith(".js")?"text/javascript":name.endsWith(".html")?"text/html":
                            name.equals("inter.woff2")?"font/woff2":name.endsWith(".txt")?"text/plain":
                            name.endsWith(".gif")?"image/gif":name.endsWith(".wasm")?"application/wasm":
                            (name.equals("speech-en.bin")||name.equals("whisper-base.bin")||name.equals("title-fonts.bin"))?"application/octet-stream":
                            name.endsWith(".css")?"text/css":name.endsWith(".jpg")?"image/jpeg":
                            name.endsWith(".webp")?"image/webp":name.endsWith(".png")?"image/png":"application/manifest+json";
                        try{return new WebResourceResponse(type,type.startsWith("text")?"utf-8":null,getAssets().open(name));}
                        catch(IOException ignored){}
                    }
                }
                return new WebResourceResponse("text/plain","utf-8",403,"Blocked",null,null);
            }
            @Override public void onPageFinished(WebView v,String url){
                if(v!=view||!HOME.equals(url)||port!=null)return;
                WebMessagePort[] ports=v.createWebMessageChannel();
                port=ports[0];
                port.setWebMessageCallback(new WebMessagePort.WebMessageCallback(){
                    @Override public void onMessage(WebMessagePort p,WebMessage m){
                        if(p==port&&view==v)receive(m.getData());
                    }
                });
                v.postWebMessage(new WebMessage("corecut-save",new WebMessagePort[]{ports[1]}),Uri.parse(ORIGIN));
                if(topInset>=0)send("inset:"+topInset);
                if(resumed)updates.attach(Editor.this);
            }
        });
        view.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams args){
                if(v!=view||!HOME.equals(v.getUrl())||chooser!=null)return false;
                chooser=cb;
                Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                String allowed=String.join(",",args.getAcceptTypes());
                if(!allowed.contains("*/*")&&!allowed.contains("srt")&&!allowed.contains("text/")&&!allowed.isEmpty())
                    intent.putExtra(Intent.EXTRA_MIME_TYPES,allowed.split(","));
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,args.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                try{startActivityForResult(intent,OPEN);}
                catch(RuntimeException ex){chooser=null;cb.onReceiveValue(null);}
                return true;
            }
        });
        view.loadUrl(HOME);
    }

    boolean canUpdate(){
        return resumed&&hasWindowFocus()&&chooser==null&&transfer==null&&port!=null
            &&view!=null&&HOME.equals(view.getUrl())&&!isFinishing()&&!isDestroyed();
    }
    void send(String text){
        runOnUiThread(()->{
            if(port==null)return;
            try{port.postMessage(new WebMessage(text));}
            catch(IllegalStateException ignored){} // Detached renderer. Expiry cleans up.
        });
    }
    private void ready(){
        if(expiry!=null)expiry.cancel(false);
        expiry=io.schedule(()->end("Save timed out. Try again."),45,TimeUnit.SECONDS);
        send("ready:"+transfer+":"+remaining);
    }
    // Keep the renderer in the foreground during export. The old document
    // chooser could evict it on phones with little free memory.
    private void begin(String id,String request){
        if(transfer!=null){
            if(!transfer.equals(id))send("done:"+id+":A file is already being saved.");
            return;
        }
        String[] fields=request.split(":",-1);
        if(fields.length!=2||!fields[1].matches("[0-9]{1,10}")
                ||!fields[0].matches("video/(mp4|webm)|image/(png|gif)|application/octet-stream")){
            send("done:"+id+":Unsupported file.");
            return;
        }
        long size=Long.parseLong(fields[1]);
        if(size<1||size>2147483647L){send("done:"+id+":Invalid file size.");return;}
        transfer=id;
        remaining=size;
        String type=fields[0];
        String extension=type.equals("application/octet-stream")?"cctouch":type.split("/")[1];
        try{
            ContentValues values=new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME,"CoreCut-"+System.currentTimeMillis()+"."+extension);
            values.put(MediaStore.MediaColumns.MIME_TYPE,type);
            values.put(MediaStore.MediaColumns.RELATIVE_PATH,"Download/CoreCut");
            values.put(MediaStore.MediaColumns.IS_PENDING,1);
            item=getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,values);
            if(item==null)throw new IOException();
            stream=getContentResolver().openOutputStream(item,"w");
            if(stream==null)throw new IOException();
            chunks=new SaveChunks(id);
            ready();
        }catch(Exception e){end("Cannot write to Downloads.");}
    }
    private void end(String result){
        if(transfer==null)return;
        if(expiry!=null){expiry.cancel(false);expiry=null;}
        boolean success=false;
        try{
            if(stream!=null)stream.close();
            if(item!=null&&result==null&&remaining==0){
                ContentValues visible=new ContentValues();
                visible.put(MediaStore.MediaColumns.IS_PENDING,0);
                success=getContentResolver().update(item,visible,null,null)==1;
            }
        }catch(Exception ex){result="Could not finish the file.";}
        if(item!=null&&!success){
            try{getContentResolver().delete(item,null,null);}catch(RuntimeException ignored){}
        }
        String message=success?"Saved to Downloads / CoreCut":result!=null?result:"Incomplete file.";
        send("done:"+transfer+":"+message);
        item=null;stream=null;chunks=null;transfer=null;remaining=0;
    }
    private void receive(String msg){
        if(msg==null||msg.length()>66000||!HOME.equals(view.getUrl()))return;
        if(msg.startsWith("update:")){
            if(resumed&&msg.length()<=1024)updates.receive(this,msg.substring(7));
            return;
        }
        if(msg.equals("bars:light")||msg.equals("bars:dark")){
            lightStatusBar(msg.equals("bars:light"));
            return;
        }
        io.execute(()->writeMessage(msg));
    }
    private void writeMessage(String msg){
        if(chunks!=null&&msg.startsWith("chunk:")){
            try{
                int written=chunks.write(msg,stream,remaining);
                if(written>0){remaining-=written;ready();return;}
            }catch(Exception ex){end("Save failed. Check available storage.");return;}
        }
        String[] fields=msg.split(":",3);
        if(fields.length<2||!fields[1].matches("[0-9]{1,10}"))return;
        String action=fields[0],id=fields[1];
        if(action.equals("save")&&fields.length==3){begin(id,fields[2]);return;}
        if(!id.equals(transfer))return;
        if(action.equals("cancel")){end("Save cancelled.");return;}
        if(action.equals("finish")&&fields.length==2){end(null);return;}
        end("Save failed. Check available storage.");
    }
    private boolean allowed(Uri u){
        return u!=null&&"content".equals(u.getScheme())&&u.getAuthority()!=null
            &&!u.getAuthority().startsWith(getPackageName());
    }
    @Override protected void onActivityResult(int code,int result,Intent intent){
        super.onActivityResult(code,result,intent);
        if(code==OPEN&&chooser!=null){
            ValueCallback<Uri[]> cb=chooser;chooser=null;
            java.util.ArrayList<Uri> files=new java.util.ArrayList<>();
            if(result==RESULT_OK&&intent!=null){
                if(intent.getClipData()!=null){
                    android.content.ClipData data=intent.getClipData();
                    for(int i=0;i<Math.min(32,data.getItemCount());i++){
                        Uri uri=data.getItemAt(i).getUri();
                        if(allowed(uri))files.add(uri);
                    }
                }else if(allowed(intent.getData()))files.add(intent.getData());
            }
            cb.onReceiveValue(files.isEmpty()?null:files.toArray(new Uri[0]));
        }
    }
    private void releaseView(){
        updates.detach(this);
        if(view==null)return;
        if(port!=null){port.close();port=null;}
        io.execute(()->{end("Closed");io.shutdown();});
        android.view.ViewParent parent=view.getParent();
        if(parent instanceof FrameLayout)((FrameLayout)parent).removeView(view);
        view.destroy();
        view=null;
    }
    @Override protected void onResume(){
        super.onResume();
        resumed=true;
        if(port!=null)updates.attach(this);
    }
    @Override protected void onPause(){
        resumed=false;
        updates.detach(this);
        super.onPause();
    }
    @Override protected void onDestroy(){
        if(recovery!=null)recovery.dismiss();
        if(chooser!=null){chooser.onReceiveValue(null);chooser=null;}
        releaseView();
        super.onDestroy();
    }
}
