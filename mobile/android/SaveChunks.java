// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.gilboyjohn.corecut.touch;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.CharBuffer;
import java.nio.charset.CharsetEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Base64;

/** Owned by the save worker for one transfer. Do not retain media after it ends. */
final class SaveChunks {
    // save.js sends at most 48 KiB, or 64 KiB of standard Base64, per receipt.
    private static final int MAX_ENCODED=65536;
    private final String prefix;
    private final CharsetEncoder ascii=StandardCharsets.US_ASCII.newEncoder();
    private CharBuffer text;
    private ByteBuffer encoded;
    private byte[] decoded;

    SaveChunks(String id){
        prefix="chunk:"+id+":";
    }

    /** A different transfer's message is ignored. Invalid data must abort this save. */
    int write(String message,OutputStream stream,long remaining) throws IOException {
        if(!message.startsWith(prefix))return 0;
        int start=prefix.length(),size=message.length()-start;
        if(size<2||size>MAX_ENCODED||remaining<=0)throw new IOException();

        // Avoid splitting the payload into a new String and allocating both
        // byte arrays on every receipt. Only the last chunk is normally shorter.
        if(encoded==null||encoded.capacity()!=size){
            text=CharBuffer.allocate(size);
            encoded=ByteBuffer.allocate(size);
        }
        if(decoded==null||decoded.length<size*3/4)decoded=new byte[size*3/4];
        message.getChars(start,message.length(),text.array(),0);
        text.clear();
        encoded.clear();
        // Reject unmappable characters before passing the complete ASCII
        // buffer to the strict standard decoder.
        if(!ascii.reset().encode(text,encoded,true).isUnderflow()||encoded.hasRemaining())throw new IOException();
        int count=Base64.getDecoder().decode(encoded.array(),decoded);
        if(count==0||count>remaining)throw new IOException();
        stream.write(decoded,0,count);
        return count;
    }
}
