// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.gilboyjohn.corecut.touch;

import android.app.job.*;
import android.content.ComponentName;
import android.content.Context;
import java.util.concurrent.TimeUnit;

/** Android chooses a network-ready window. Neither a service nor a timer stays alive. */
public final class UpdateJob extends JobService {
    static final long DAY=TimeUnit.DAYS.toMillis(1);
    private static final int ID=120;
    static void schedule(Context ctx,boolean enabled){
        JobScheduler scheduler=ctx.getSystemService(JobScheduler.class);
        if(!enabled){scheduler.cancel(ID);return;}
        if(scheduler.getPendingJob(ID)==null){
            scheduler.schedule(new JobInfo.Builder(ID,new ComponentName(ctx,UpdateJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(DAY,TimeUnit.HOURS.toMillis(3)).setPersisted(true).build());
        }
    }
    private JobParameters running;
    @Override public boolean onStartJob(JobParameters params){
        running=params;
        boolean started=MobileUpdates.get(this).scheduled(()->{
            if(params==running){running=null;jobFinished(params,false);}
        });
        if(!started)running=null;
        return started;
    }
    @Override public boolean onStopJob(JobParameters params){
        if(running!=params)return false;
        running=null;
        MobileUpdates.get(this).stopJob();
        return true;
    }
}
