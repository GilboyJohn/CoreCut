// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.gilboyjohn.corecut.touch;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import java.io.*;
import java.net.URL;
import java.security.*;
import java.security.cert.CertificateFactory;
import java.util.Base64;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

/** Direct distribution only. No caller, page or release note supplies a URL. */
final class UpdateFeed {
    static final String ROOT="https://gilboyjohn.github.io/CoreCut/updates/";
    static final String APK="https://github.com/GilboyJohn/CoreCut/releases/download/touch-v";
    private static final int LIMIT=16384;
    final String version,sha,notes,envelope,channel;
    final long code,size;

    interface Transfer {
        boolean stopped();
        void progress(long received);
    }
    static final class Rejected extends IOException {
        Rejected(){super("Unverified update");}
    }
    private static void require(boolean ok) throws Rejected {
        if(!ok)throw new Rejected();
    }
    static PackageInfo installed(Context context){
        try{
            return context.getPackageManager().getPackageInfo(context.getPackageName(),PackageManager.GET_SIGNING_CERTIFICATES);
        }catch(PackageManager.NameNotFoundException e){throw new IllegalStateException(e);}
    }
    static PublicKey signer(PackageInfo info) throws Exception {
        android.content.pm.Signature[] certs=info.signingInfo.getApkContentsSigners();
        require(certs!=null&&certs.length==1);
        return CertificateFactory.getInstance("X.509").generateCertificate(
            new ByteArrayInputStream(certs[0].toByteArray())).getPublicKey();
    }
    UpdateFeed(String text,String channel,PublicKey key,String appId) throws Rejected {
        try{
            require(text.length()<=LIMIT);
            JSONObject wrap=new JSONObject(text);
            require(wrap.length()==2);
            byte[] bytes=Base64.getDecoder().decode(wrap.getString("payload"));
            Signature verifier=Signature.getInstance("RSA".equals(key.getAlgorithm())?
                    "SHA256withRSA":"SHA256withECDSA");
            verifier.initVerify(key);
            verifier.update(bytes);
            require(verifier.verify(Base64.getDecoder().decode(wrap.getString("signature"))));
            JSONObject json=new JSONObject(new String(bytes,"UTF-8"));
            require(json.length()==8&&json.getInt("schema")==1&&appId.equals(json.getString("package"))
                &&channel.equals(json.getString("channel")));
            version=json.getString("version");
            sha=json.getString("sha256");
            notes=json.getString("notes");
            code=json.getLong("code");
            size=json.getLong("size");
            require(version.matches("(?:0|[1-9][0-9]{0,2})(?:[.](?:0|[1-9][0-9]{0,2})){2}")
                &&code>0&&code<=2100000000L&&size>0&&size<=536870912L
                &&sha.matches("[0-9a-f]{64}")&&notes.length()<=800
                &&!notes.matches("(?s).*[\\x00-\\x09\\x0b-\\x1f\\x7f].*"));
            envelope=text;
            this.channel=channel;
        }catch(Exception e){throw new Rejected();}
    }

    static boolean wifi(Context ctx,Network network){
        if(network==null)return false;
        ConnectivityManager cm=ctx.getSystemService(ConnectivityManager.class);
        NetworkCapabilities cap=cm.getNetworkCapabilities(network);
        return cap!=null&&cap.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
            &&cap.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED);
    }
    private static Network online(Context ctx,boolean wifiOnly) throws IOException {
        Network n=ctx.getSystemService(ConnectivityManager.class).getActiveNetwork();
        if(n==null||(wifiOnly&&!wifi(ctx,n)))throw new IOException("Offline");
        return n;
    }
    private static HttpsURLConnection open(Network network,URL url,boolean binary) throws IOException {
        // Never follow a Location to an arbitrary domain, custom port or cleartext transport.
        for(int hop=0;hop<=2;hop++){
            HttpsURLConnection conn=(HttpsURLConnection)network.openConnection(url);
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("Accept-Encoding","identity");
            conn.setRequestProperty("User-Agent","CoreCut-Mobile-Updater");
            boolean keep=false;
            try{
                int status=conn.getResponseCode();
                if(status==200){keep=true;return conn;}
                if(!binary&&status==404)throw new FileNotFoundException();
                if(!binary||(status!=301&&status!=302&&status!=303&&status!=307&&status!=308))
                    throw new IOException("Update unavailable");
                String next=conn.getHeaderField("Location");
                require(next!=null&&next.length()<=8192);
                url=new URL(next);
                require(url.getProtocol().equals("https")&&url.getPort()==-1&&url.getUserInfo()==null&&url.getRef()==null
                    &&("release-assets.githubusercontent.com".equals(url.getHost())
                       ||"objects.githubusercontent.com".equals(url.getHost())));
            }finally{if(!keep)conn.disconnect();}
        }
        throw new Rejected();
    }
    private static UpdateFeed fetch(Context ctx,String channel,PublicKey key) throws IOException {
        String name="beta".equals(channel)?"beta-update.json":"mobile-update.json";
        HttpsURLConnection conn=open(online(ctx,false),new URL(ROOT+name),false);
        try(InputStream in=conn.getInputStream()){
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            byte[] buf=new byte[2048];
            int count;
            while((count=in.read(buf))!=-1){
                require(bytes.size()+count<=LIMIT);
                bytes.write(buf,0,count);
            }
            return new UpdateFeed(bytes.toString("UTF-8"),channel,key,ctx.getPackageName());
        }finally{conn.disconnect();}
    }
    static UpdateFeed latest(Context ctx,PackageInfo installed,boolean beta) throws Exception {
        PublicKey key=signer(installed);
        UpdateFeed result=fetch(ctx,"preview",key);
        if(beta){
            try{
                UpdateFeed other=fetch(ctx,"beta",key);
                if(other.code>result.code)result=other;
            }catch(FileNotFoundException none){/* No separate beta has been published yet. */}
        }
        return result;
    }
    File file(Context ctx){return new File(ctx.getNoBackupFilesDir(),"update-"+sha+".apk");}
    void download(Context ctx,boolean wifiOnly,Transfer transfer) throws Exception {
        Network network=online(ctx,wifiOnly);
        URL url=new URL(APK+version+"/CoreCut-Mobile-"+version+"-Android.apk");
        File target=file(ctx);
        if(target.getParentFile().getUsableSpace()<2*size+16777216L)throw new IOException("No space");
        HttpsURLConnection conn=open(network,url,true);
        File part=new File(target.getParentFile(),"update.part");
        try{
            long announced=conn.getContentLengthLong();
            require(announced<0||announced==size);
            MessageDigest hash=MessageDigest.getInstance("SHA-256");
            try(InputStream in=conn.getInputStream();FileOutputStream out=new FileOutputStream(part)){
                long received=0,reported=0;
                byte[] buf=new byte[131072];
                int count;
                while((count=in.read(buf))!=-1){
                    if(transfer.stopped())throw new InterruptedIOException();
                    received+=count;
                    require(received<=size);
                    hash.update(buf,0,count);
                    out.write(buf,0,count);
                    if(received-reported>=524288L){
                        if(!network.equals(online(ctx,wifiOnly)))throw new IOException("Network changed");
                        reported=received;
                        transfer.progress(received);
                    }
                }
                require(received==size);
                StringBuilder hex=new StringBuilder();
                for(byte b:hash.digest())hex.append(Integer.toHexString((b&255)+256).substring(1));
                require(sha.equals(hex.toString()));
                out.getFD().sync();
            }
            if(transfer.stopped()||!part.renameTo(target))throw new IOException("Download interrupted");
        }finally{conn.disconnect();part.delete();}
    }
}
