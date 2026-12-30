// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.gilboyjohn.corecut.touch;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.Base64;
import java.util.Random;

/** Run with a JDK, no Android device, storage permission or user media needed. */
public final class SaveChunksTest {
    private static final String PREFIX="chunk:21:";

    private static final class Sink extends ByteArrayOutputStream {
        byte[] buffer;
        @Override public void write(byte[] src,int start,int length){
            if(buffer!=null&&src!=buffer)throw new AssertionError("Decoded buffer was replaced");
            buffer=src;
            super.write(src,start,length);
        }
    }

    private static void reject(String payload,long remaining) throws IOException {
        ByteArrayOutputStream sink=new ByteArrayOutputStream();
        try{
            new SaveChunks("21").write(PREFIX+payload,sink,remaining);
            throw new AssertionError("Accepted an invalid chunk");
        }catch(IOException|IllegalArgumentException expected){
            if(sink.size()!=0)throw new AssertionError("Partial write");
        }
    }

    public static void main(String[] args) throws IOException {
        Random random=new Random(8319);
        for(int tail:new int[]{1,2,3,4,5,4095,4096,4097,49149,49150,49151,49152}){
            byte[] expected=new byte[2*49152+tail];
            random.nextBytes(expected);
            SaveChunks chunks=new SaveChunks("21");
            Sink out=new Sink();
            for(String stale:new String[]{"chunk:2:AA==","chunk:210:AA==","chunk:021:AA==","cancel:21"}){
                if(chunks.write(stale,out,expected.length)!=0)throw new AssertionError("Stale save");
            }
            int offset=0;
            while(offset<expected.length){
                int size=Math.min(expected.length-offset,49152);
                byte[] part=Arrays.copyOfRange(expected,offset,offset+size);
                String msg=PREFIX+Base64.getEncoder().encodeToString(part);
                int n=chunks.write(msg,out,expected.length-offset);
                if(n!=size)throw new AssertionError("Wrong receipt");
                offset+=n;
            }
            if(!Arrays.equals(expected,out.toByteArray()))throw new AssertionError("Changed saved bytes");
        }
        for(String invalid:new String[]{"","A","A===","A=AA","AA==!","AA==AA==","AA:A","AA\nA","\u0141AAA"}){
            reject(invalid,49152);
        }
        reject("AA==",0);
        reject("AAAA",2);
        reject(Base64.getEncoder().encodeToString(new byte[49153]),Long.MAX_VALUE);
        OutputStream failed=new OutputStream(){
            @Override public void write(int b)throws IOException{throw new IOException("Storage full");}
        };
        try{
            new SaveChunks("21").write(PREFIX+"AAAA",failed,3);
            throw new AssertionError("Lost storage error");
        }catch(IOException expected){
            if(!"Storage full".equals(expected.getMessage()))throw expected;
        }
        System.out.println("Android save chunks passed");
    }
}
