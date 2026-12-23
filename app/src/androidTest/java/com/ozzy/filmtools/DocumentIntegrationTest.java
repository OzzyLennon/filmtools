package com.ozzylennon.filmtools;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.net.Uri;
import android.os.SystemClock;
import android.webkit.WebView;

import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.File;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

@RunWith(AndroidJUnit4.class)
public class DocumentIntegrationTest {
    private String evaluate(ActivityScenario<MainActivity> scenario, String script) throws Exception {
        ArrayBlockingQueue<String> result = new ArrayBlockingQueue<>(1);
        scenario.onActivity(activity -> {
            WebView view = activity.findViewById(R.id.webview);
            view.evaluateJavascript(script, result::offer);
        });
        return result.poll(10, TimeUnit.SECONDS);
    }

    private void await(ActivityScenario<MainActivity> scenario, String condition) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 20000;
        while (SystemClock.elapsedRealtime() < deadline) {
            if ("true".equals(evaluate(scenario, condition))) return;
            SystemClock.sleep(100);
        }
        assertEquals(condition, "true", evaluate(scenario, condition));
    }

    @Test
    public void roundTripLargeChineseDocument() throws Exception {
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        File file = File.createTempFile("filmtools", ".json", instrumentation.getTargetContext().getCacheDir());
        // Substitute just the system picker. Exercise the real WebView bridge and stream I/O.
        Instrumentation.ActivityMonitor picker = new Instrumentation.ActivityMonitor() {
            @Override public Instrumentation.ActivityResult onStartActivity(Intent intent) {
                if (!Intent.ACTION_CREATE_DOCUMENT.equals(intent.getAction()) &&
                        !Intent.ACTION_OPEN_DOCUMENT.equals(intent.getAction())) return null;
                return new Instrumentation.ActivityResult(Activity.RESULT_OK, new Intent().setData(Uri.fromFile(file)));
            }
        };
        instrumentation.addMonitor(picker);
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            await(scenario, "typeof window.onFileSaved==='function'");
            evaluate(scenario, "window.onFileSaved=ok=>window.saved=ok;"
                    + "window.payload=JSON.stringify({notes:'拍'.repeat(2200000)});"
                    + "Android.saveDocument('FilmTools.json',window.payload)");
            await(scenario, "window.saved===true");
            assertTrue(file.length() > 6*1024*1024);
            evaluate(scenario, "window.onFileOpened=()=>window.matchesFile=Android.takeDocument()===window.payload;"
                    + "Android.openDocument()");
            await(scenario, "window.matchesFile===true");
        } finally {
            instrumentation.removeMonitor(picker);
            file.delete();
        }
    }
}
