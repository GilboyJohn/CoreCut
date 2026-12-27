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
import android.util.Base64;
import android.view.WindowInsets;
import android.webkit.*;
import java.io.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Offline shell. Only shipped resources are visible to the renderer.
 * Pick input documents explicitly. Export to a new scoped Downloads item. */
public final class Editor extends Activity {
    private static final String ORIGIN="https://appassets.androidplatform.net";
    private static final String HOME=ORIGIN+"/index.html";
    private static final String RELEASES="https://github.com/GilboyJohn/CoreCut/releases?q=touch-v";
    private WebView view;
    private ValueCallback<Uri[]> chooser;
    private WebMessagePort port;
    private AlertDialog recovery;
    private final ExecutorService io=Executors.newSingleThreadExecutor();
    private OutputStream stream;
    private Uri item;
    private long remaining;
    private volatile boolean saving;
    private boolean awaiting;
    private static final int OPEN=11;

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        view=new WebView(this);
        FrameLayout frame=new FrameLayout(this);
        frame.setBackgroundColor(0xff0e1014);
        frame.addView(view);
        setContentView(frame);
        if(Build.VERSION.SDK_INT>=30){
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((v,in)->{
                Insets i=in.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
                v.setPadding(i.left,i.top,i.right,i.bottom);
                return in;
            });
        }
        WebSettings settings=view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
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
                        && "GET".equals(req.getMethod()) && RELEASES.equals(req.getUrl().toString())){
                    try{
                        startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(RELEASES))
                            .addCategory(Intent.CATEGORY_BROWSABLE));
                    }catch(android.content.ActivityNotFoundException | SecurityException ex){
                        android.widget.Toast.makeText(Editor.this,"Open CoreCut releases on GitHub in a browser.",
                            android.widget.Toast.LENGTH_LONG).show();
                    }
                }
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest req){
                String url=req.getUrl().toString();
                if(url.startsWith(ORIGIN+"/") && req.getMethod().equals("GET")){
                    String name=url.substring(ORIGIN.length()+1);
                    if(name.matches("[a-z]+\\.(html|css|png|jpg|webmanifest|js)")){
                        String type=name.endsWith(".js")?"text/javascript":name.endsWith(".html")?"text/html":
                            name.endsWith(".css")?"text/css":name.endsWith(".jpg")?"image/jpeg":
                            name.endsWith(".png")?"image/png":"application/manifest+json";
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
            }
        });
        view.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams args){
                if(v!=view||!HOME.equals(v.getUrl())||chooser!=null)return false;
                chooser=cb;
                Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                String allowed=String.join(",",args.getAcceptTypes());
                if(!allowed.contains("srt")&&!allowed.contains("text/")&&!allowed.isEmpty())
                    intent.putExtra(Intent.EXTRA_MIME_TYPES,allowed.split(","));
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,args.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                try{startActivityForResult(intent,OPEN);}
                catch(RuntimeException ex){chooser=null;cb.onReceiveValue(null);}
                return true;
            }
        });
        view.loadUrl(HOME);
    }

    private void send(String text){
        runOnUiThread(()->{
            if(port==null)return;
            awaiting=text.equals("ready");
            port.postMessage(new WebMessage(text));
        });
    }
    // Keep the renderer in the foreground during export. The old document
    // chooser could evict it on phones with little free memory.
    private void begin(String type){
        try{
            ContentValues values=new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME,"CoreCut-"+System.currentTimeMillis()+"."+type.split("/")[1]);
            values.put(MediaStore.MediaColumns.MIME_TYPE,type);
            values.put(MediaStore.MediaColumns.RELATIVE_PATH,"Download/CoreCut");
            values.put(MediaStore.MediaColumns.IS_PENDING,1);
            item=getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,values);
            if(item==null)throw new IOException();
            stream=getContentResolver().openOutputStream(item,"w");
            if(stream==null)throw new IOException();
            send("ready");
        }catch(Exception e){end("Cannot write to Downloads.");}
    }
    private void end(String result){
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
        item=null;stream=null;saving=false;
        send(success?"Saved to Downloads / CoreCut":result!=null?result:"Incomplete file.");
    }
    private void receive(String msg){
        if(msg==null||msg.length()>66000||!HOME.equals(view.getUrl()))return;
        if(msg.startsWith("save:")&&!saving){
            String[] fields=msg.split(":");
            if(fields.length!=3||!fields[2].matches("[0-9]{1,10}"))return;
            String type=fields[1];
            if(!type.matches("video/(mp4|webm)|image/png"))return;
            remaining=Long.parseLong(fields[2]);
            if(remaining<1||remaining>2147483647L){send("Choose a smaller export.");return;}
            saving=true;
            io.execute(()->begin(type));
        }else if(awaiting){
            awaiting=false;
            io.execute(()->{
                if("finish".equals(msg)){end(null);return;}
                try{
                    if(!msg.startsWith("chunk:"))throw new IOException();
                    byte[] chunk=Base64.decode(msg.substring(6),Base64.NO_WRAP);
                    if(chunk.length>remaining||chunk.length==0||stream==null)throw new IOException();
                    stream.write(chunk);remaining-=chunk.length;send("ready");
                }catch(Exception ex){end("Save failed. Check available storage.");}
            });
        }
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
        if(view==null)return;
        if(port!=null){port.close();port=null;}
        io.execute(()->end("Closed"));io.shutdown();
        android.view.ViewParent parent=view.getParent();
        if(parent instanceof FrameLayout)((FrameLayout)parent).removeView(view);
        view.destroy();
        view=null;
    }
    @Override protected void onDestroy(){
        if(recovery!=null)recovery.dismiss();
        if(chooser!=null){chooser.onReceiveValue(null);chooser=null;}
        releaseView();
        super.onDestroy();
    }
}
