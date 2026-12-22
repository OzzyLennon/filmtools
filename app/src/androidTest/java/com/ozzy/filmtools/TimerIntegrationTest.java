package com.ozzylennon.filmtools;

import android.app.NotificationManager;
import android.content.Context;
import android.os.Build;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;
import android.webkit.WebView;

import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.junit.Test;
import org.junit.runner.RunWith;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.fail;

@RunWith(AndroidJUnit4.class)
public class TimerIntegrationTest {
    private String evaluate(ActivityScenario<MainActivity> scenario, String js) throws Exception {
        ArrayBlockingQueue<String> result = new ArrayBlockingQueue<>(1);
        scenario.onActivity(activity -> {
            WebView view = activity.findViewById(R.id.webview);
            view.evaluateJavascript(js, result::offer);
        });
        return result.poll(5, TimeUnit.SECONDS);
    }

    private void await(ActivityScenario<MainActivity> scenario, String condition) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 15000;
        while (SystemClock.elapsedRealtime() < deadline) {
            if ("true".equals(evaluate(scenario, condition))) return;
            SystemClock.sleep(100);
        }
        fail("Timed out waiting for " + condition);
    }

    @Test
    public void repeatingCompletionHasStopAction() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        if (Build.VERSION.SDK_INT >= 33) {
            InstrumentationRegistry.getInstrumentation().getUiAutomation().grantRuntimePermission(
                    context.getPackageName(), android.Manifest.permission.POST_NOTIFICATIONS);
        }
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            await(scenario, "typeof window.onTimerChanged==='function'");
            assertEquals("true", evaluate(scenario, "Android.startSchedule(JSON.stringify({total:1100,"
                    + "sound:false,vibrate:true,repeat:true,stages:[{name:'Test',ms:1100,agitate:0}]}))"));
            await(scenario, "document.querySelector('#timer-card').classList.contains('finished')");
            SystemClock.sleep(1800);
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            for (StatusBarNotification entry : manager.getActiveNotifications()) {
                if (entry.getId() == TimerService.NOTIFICATION_ID) {
                    entry.getNotification().actions[0].actionIntent.send();
                    await(scenario, "document.querySelector('#timer-card').classList.contains('hidden')");
                    return;
                }
            }
            fail("Repeating notification missing");
        }
    }

    @Test
    public void darkroomCrossesBoundaryWhileInBackground() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        if (Build.VERSION.SDK_INT >= 33) {
            InstrumentationRegistry.getInstrumentation().getUiAutomation().grantRuntimePermission(
                    context.getPackageName(), android.Manifest.permission.POST_NOTIFICATIONS);
        }
        String ready = "typeof window.onTimerChanged === 'function'";
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            await(scenario, ready);
            assertEquals("false", evaluate(scenario, "Android.startSchedule('{}')"));
            evaluate(scenario, "document.querySelector('#tab-lab').click();"
                    + "document.querySelector('#recipes').value='';document.querySelector('#recipes').dispatchEvent(new Event('change'));"
                    + "const fields=document.querySelectorAll('#stage-list .phase input');"
                    + "fields[0].value='First';fields[1].value='0:04';fields[2].value='2';"
                    + "fields[3].value='Second';fields[4].value='30';"
                    + "document.querySelector('#red-light').checked=true;"
                    + "document.querySelector('#start-lab').click()");
            await(scenario, "document.querySelector('#timer-card.red #timer-stage')?.textContent.includes('First')");
            scenario.moveToState(Lifecycle.State.CREATED);
            SystemClock.sleep(5000);
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            boolean found = false;
            for (StatusBarNotification entry : manager.getActiveNotifications()) {
                if (entry.getId() == TimerService.NOTIFICATION_ID) {
                    found = entry.getNotification().extras.getCharSequence("android.text").toString().contains("Second");
                }
            }
            assertEquals(true, found);
            scenario.moveToState(Lifecycle.State.RESUMED);
            await(scenario, "document.querySelector('#timer-stage').textContent.includes('Second')");
            scenario.recreate();
            await(scenario, ready);
            await(scenario, "document.querySelector('#timer-card.red #timer-stage')?.textContent.includes('Second')");
            evaluate(scenario, "Android.stopTimerService()");
            await(scenario, "document.querySelector('#timer-card').classList.contains('hidden')");
        }
    }

    @Test
    public void restoreAfterRecreationAndStopFromNotification() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        if (Build.VERSION.SDK_INT >= 33) {
            InstrumentationRegistry.getInstrumentation().getUiAutomation().grantRuntimePermission(
                    context.getPackageName(), android.Manifest.permission.POST_NOTIFICATIONS);
        }
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        String ready = "typeof window.onTimerChanged === 'function'";
        String running = "document.querySelector('#timer-card:not(.hidden):not(.finished)') !== null";
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            await(scenario, ready);
            await(scenario, "Android.playTickSound()");
            evaluate(scenario, "document.querySelector('#film-select').value='fujifilm_acros_100_ii';"
                    + "document.querySelector('#metered-time-min').value='1';"
                    + "document.querySelector('#metered-time-sec').value='0';"
                    + "document.querySelector('#nd-filter-select').value='1';"
                    + "document.querySelector('#focal-length').value='';"
                    + "document.querySelector('#bellows-extension').value='';"
                    + "document.querySelector('#calculate-btn').click();"
                    + "document.querySelector('#start-timer-btn').click();");
            await(scenario, running);
            scenario.recreate();
            await(scenario, ready);
            await(scenario, running);
            for (StatusBarNotification entry : manager.getActiveNotifications()) {
                if (entry.getId() == TimerService.NOTIFICATION_ID) {
                    entry.getNotification().actions[0].actionIntent.send();
                    await(scenario, "document.querySelector('#timer-card').classList.contains('hidden')");
                    assertEquals("true", evaluate(scenario, "Android.startTimerMillis(1400)"));
                    await(scenario, running);
                    await(scenario, "document.querySelector('#timer-card').classList.contains('finished')");
                    evaluate(scenario, "Android.stopTimerService()");
                    await(scenario, "document.querySelector('#timer-card').classList.contains('hidden')");
                    return;
                }
            }
            fail("Countdown notification missing");
        }
    }
}
