// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.gilboyjohn.corecut.touch;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Random;

/** Host test. Use the SDK's android.jar on the javac and java classpaths. */
public final class UpdateInstallerTest {
    private static void reject(byte[] bytes,long size,String sha) throws IOException {
        try{
            UpdateInstaller.verify(new ByteArrayInputStream(bytes),new ByteArrayOutputStream(),size,sha);
            throw new AssertionError("Accepted invalid update");
        }catch(IOException expected){/* Do not commit a partial session. */}
    }

    public static void main(String[] args) throws Exception {
        byte[] bytes=new byte[3*128*1024+11];
        new Random(727).nextBytes(bytes);
        StringBuilder digest=new StringBuilder();
        for(byte b:MessageDigest.getInstance("SHA-256").digest(bytes))
            digest.append(Integer.toHexString(256+(b&255)).substring(1));
        String sha=digest.toString();
        UpdateInstaller.verify(new ByteArrayInputStream(bytes),null,bytes.length,sha);
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        UpdateInstaller.verify(new ByteArrayInputStream(bytes),out,bytes.length,sha);
        if(!Arrays.equals(bytes,out.toByteArray()))throw new AssertionError("Staged bytes differ");
        reject(bytes,0,sha);
        reject(bytes,bytes.length-1,sha);
        reject(bytes,bytes.length+1,sha);
        for(String invalid:new String[]{null,"",sha.substring(1),"g"+sha.substring(1),sha+"\n"})
            reject(bytes,bytes.length,invalid);
        OutputStream full=new OutputStream(){
            @Override public void write(int value) throws IOException {throw new IOException("Full");}
        };
        try{
            UpdateInstaller.verify(new ByteArrayInputStream(bytes),full,bytes.length,sha);
            throw new AssertionError("Ignored a staging failure");
        }catch(IOException error){
            if(!"Full".equals(error.getMessage()))throw error;
        }
        Thread.currentThread().interrupt();
        try{reject(bytes,bytes.length,sha);}
        finally{Thread.interrupted();}
        bytes[bytes.length-1]^=1;
        reject(bytes,bytes.length,sha);
        System.out.println("Android update stream passed");
    }
}
