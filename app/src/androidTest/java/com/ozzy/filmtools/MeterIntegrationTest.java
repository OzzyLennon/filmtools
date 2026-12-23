package com.ozzylennon.filmtools;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.SystemClock;
import android.view.View;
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
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;
import static org.junit.Assume.assumeTrue;

@RunWith(AndroidJUnit4.class)
public class MeterIntegrationTest {
    private String evaluate(ActivityScenario<MainActivity> scenario, String script) throws Exception {
        ArrayBlockingQueue<String> result = new ArrayBlockingQueue<>(1);
        scenario.onActivity(activity -> {
            WebView view = activity.findViewById(R.id.webview);
            view.evaluateJavascript(script, result::offer);
        });
        return result.poll(5, TimeUnit.SECONDS);
    }

    private void await(ActivityScenario<MainActivity> scenario, String condition) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 20000;
        while (SystemClock.elapsedRealtime() < deadline) {
            if ("true".equals(evaluate(scenario, condition))) return;
            SystemClock.sleep(150);
        }
        fail(condition + " timed out: " + evaluate(scenario, "document.querySelector('#meter-state')?.textContent"));
    }

    @Test
    public void virtualRearCameraReleasesAndResumes() throws Exception {
        // Opt in on a test emulator with virtual scene and camera permission already granted.
        assumeTrue("true".equals(InstrumentationRegistry.getArguments().getString("virtualCamera")));
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals(PackageManager.PERMISSION_GRANTED, context.checkSelfPermission(Manifest.permission.CAMERA));
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            await(scenario, "typeof window.onMeterEvent==='function'");
            scenario.onActivity(a -> assertEquals(View.GONE, a.findViewById(R.id.meter_preview).getVisibility()));
            evaluate(scenario, "document.querySelector('#open-meter').click();"
                    + "document.querySelector('#meter-iso').value=100;document.querySelector('#meter-f').value=8");
            String ready = "!document.querySelector('#meter-use').disabled";
            await(scenario, ready);
            // The live shutter hint must not repeatedly resize the finder and restart AE.
            SystemClock.sleep(800);
            assertEquals("true",evaluate(scenario, ready));
            scenario.onActivity(a -> {
                View preview = a.findViewById(R.id.meter_preview);
                assertTrue(preview.isShown() && preview.getWidth()>100 && preview.getHeight()>100);
            });
            evaluate(scenario, "document.querySelector('#meter-lock').click()");
            await(scenario, "document.querySelector('#meter-lock').getAttribute('aria-pressed')==='true'");
            evaluate(scenario, "document.querySelector('#meter-plus').click()");
            await(scenario, "Number(document.querySelector('#meter-f').value)>8");
            evaluate(scenario, "document.querySelector('#meter-minus').click()");
            await(scenario, "document.querySelector('#meter-f').value==='8'");
            evaluate(scenario, "document.querySelector('#meter-advanced').open=true;"
                    + "document.querySelector('[data-mode=zone]').click();"
                    + "document.querySelector('#zone-down').click();document.querySelector('#zone-down').click()");
            await(scenario, "document.querySelector('#meter-mode-summary').textContent.includes('Zone III')");
            evaluate(scenario, "document.querySelector('[data-mode=average]').click();"
                    + "document.querySelector('#meter-sample').click()");
            await(scenario, "document.querySelectorAll('#meter-samples button').length===1"
                    + " && !document.querySelector('#meter-sample').disabled");
            evaluate(scenario, "document.querySelector('#meter-sample').click()");
            await(scenario, ready+" && document.querySelectorAll('#meter-samples button').length===2");
            scenario.moveToState(Lifecycle.State.CREATED);
            scenario.onActivity(a -> assertEquals(View.GONE, a.findViewById(R.id.meter_preview).getVisibility()));
            scenario.moveToState(Lifecycle.State.RESUMED);
            await(scenario, ready);
            assertEquals("0",evaluate(scenario,"document.querySelectorAll('#meter-samples button').length"));
            await(scenario, "document.querySelector('#meter-lock').getAttribute('aria-pressed')==='false'");
            evaluate(scenario, "document.querySelector('#meter-use').click()");
            await(scenario, "!document.querySelector('#light-meter').open && "
                    + "document.querySelector('#meter-target').textContent.includes('ISO 100')");
            await(scenario, "!!document.querySelector('#animated-result')");
            SystemClock.sleep(250);
            scenario.onActivity(a -> assertEquals(View.GONE, a.findViewById(R.id.meter_preview).getVisibility()));
        }
    }
}
