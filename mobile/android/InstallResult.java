// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.gilboyjohn.corecut.touch;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Explicit, non-exported target of a single PackageInstaller session. */
public final class InstallResult extends BroadcastReceiver {
    @Override public void onReceive(Context context,Intent result){
        // The editor will handle confirmation while visible. Never launch an
        // activity from this receiver, including after a process restart.
        UpdateInstaller.receive(context,result);
    }
}
