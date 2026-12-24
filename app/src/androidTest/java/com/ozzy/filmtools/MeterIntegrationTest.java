package com.ozzylennon.filmtools;

import android.Manifest;
import android.content.Context;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.os.SystemClock;
import android.view.TextureView;
import android.view.View;
import android.view.ViewGroup;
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

    private void awaitLandscapePreview(ActivityScenario<MainActivity> scenario, int direction) {
        long deadline = SystemClock.elapsedRealtime() + 10000;
        while (SystemClock.elapsedRealtime() < deadline) {
            float[] axis = {1, 0};
            scenario.onActivity(a -> {
                ViewGroup preview = a.findViewById(R.id.meter_preview);
                View texture = preview.getChildAt(0);
                if (texture instanceof TextureView) {
                    ((TextureView) texture).getTransform(null).mapVectors(axis);
                }
            });
            if (axis[1] * direction > 0) return;
            SystemClock.sleep(100);
        }
        fail("Landscape preview did not follow display rotation");
    }

    @Test
    public void rotationKeepsMeterAndReadings() throws Exception {
        assumeTrue("true".equals(InstrumentationRegistry.getArguments().getString("virtualCamera")));
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            scenario.onActivity(a -> a.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT));
            await(scenario, "innerHeight>innerWidth && typeof window.onMeterEvent==='function'");
            evaluate(scenario, "document.querySelector('#open-meter').click();"
                    + "document.querySelector('#meter-iso').value=320;document.querySelector('#meter-f').value=8");
            await(scenario, "!document.querySelector('#meter-use').disabled");
            evaluate(scenario, "document.querySelector('#meter-lock').click();"
                    + "document.querySelector('#meter-advanced').open=true;"
                    + "document.querySelector('[data-mode=zone]').click();document.querySelector('#zone-down').click()");
            String result = evaluate(scenario, "document.querySelector('#meter-result').textContent");
            scenario.onActivity(a -> a.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE));
            await(scenario, "innerWidth>innerHeight && typeof window.onMeterEvent==='function'");
            String open = "document.querySelector('#light-meter').open && document.querySelector('#meter-iso').value==='320'";
            assertEquals("true", evaluate(scenario, open));
            await(scenario, "document.querySelector('#meter-lock').getAttribute('aria-pressed')==='true'"
                    + " && document.querySelector('#meter-zone').value==='4'");
            assertEquals(result, evaluate(scenario, "document.querySelector('#meter-result').textContent"));
            awaitLandscapePreview(scenario, -1);
            scenario.onActivity(a -> a.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE));
            awaitLandscapePreview(scenario, 1);
            assertEquals(result, evaluate(scenario, "document.querySelector('#meter-result').textContent"));
            evaluate(scenario, "document.querySelector('[data-mode=average]').click();"
                    + "document.querySelector('#meter-sample').click()");
            String sampled = "document.querySelectorAll('#meter-samples button').length===1"
                    + " && !document.querySelector('#meter-sample').disabled";
            await(scenario, sampled);
            scenario.onActivity(a -> a.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT));
            await(scenario, "innerHeight>innerWidth && typeof window.onMeterEvent==='function'");
            assertEquals("true", evaluate(scenario, open));
            await(scenario, sampled);
            evaluate(scenario, "document.querySelector('#meter-sample').click()");
            await(scenario, "!document.querySelector('#meter-use').disabled");
            scenario.onActivity(a -> assertTrue(a.findViewById(R.id.meter_preview).isShown()));
        }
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
