// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.gilboyjohn.corecut.touch;

import java.io.UnsupportedEncodingException;
import java.net.URLEncoder;

/** Build external links from trusted constants and the installed package version. */
final class GitHubLinks {
    private static final String REPO="https://github.com/GilboyJohn/CoreCut";
    static final String RELEASES=REPO+"/releases?q=touch-v";
    private static final String[] CODES={
        "STARTUP","RUNTIME","RESOURCE","IMPORT","PLAYBACK","EXPORT",
        "SAVE","STORAGE","BACKUP","RESTORE","CAPTIONS","UPDATE"
    };

    // Only the installed package can supply the version. The browser reads
    // the fragment locally. The editor does not fetch the release feed itself.
    static String checkUpdate(String link,String version){
        if(!"https://appassets.androidplatform.net/check-update".equals(link)
                || version==null || !version.matches("(?:0|[1-9][0-9]{0,2})(?:[.](?:0|[1-9][0-9]{0,2})){2}"))return null;
        return "https://corecut.org/#check-android-"+version;
    }

    // Never forward a URL, query, stack trace or free-form text from the WebView.
    static String report(String link,String version){
        if(version==null || !version.matches("[0-9]{1,3}[.][0-9]{1,3}[.][0-9]{1,3}"))return null;
        for(String code:CODES){
            if(!("https://appassets.androidplatform.net/report/"+code).equals(link))continue;
            String title="[CoreCut error] "+code+" on Android "+version;
            String body="CoreCut Mobile "+version+"\nPlatform: Android\nError code: "+code
                +"\n\nWhat happened just before this error?"
                +"\n\nPlease leave out personal details, media and file paths.";
            try{
                return REPO+"/issues/new?title="+URLEncoder.encode(title,"UTF-8")
                    +"&body="+URLEncoder.encode(body,"UTF-8");
            }catch(UnsupportedEncodingException impossible){
                throw new AssertionError(impossible);
            }
        }
        return null;
    }
}
