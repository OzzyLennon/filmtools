import { shutterInput } from './optics.js';

export const sunIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;
export const moonIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;

let audioCtx;

export function resumeAudioContext() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
}

export function playBeep() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    const osc = audioCtx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, audioCtx.currentTime);
    osc.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.2);
    osc.onended = () => osc.disconnect();
}

export function triggerHaptic(duration = 15) {
    if (window.Android && typeof window.Android.vibrate === 'function') {
        window.Android.vibrate(duration);
    } else if (navigator.vibrate) {
        navigator.vibrate(duration);
    }
}

export function playTick() {
    if (window.Android?.playTickSound?.()) return;
    try {
        if (!audioCtx) {
            audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        }
        
        if (audioCtx.state === 'suspended') {
            audioCtx.resume();
        }

        const now = audioCtx.currentTime;
        const gain = audioCtx.createGain();
        const filter = audioCtx.createBiquadFilter();

        // Mechanical clicks are high-frequency bursts
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(2500, now); // Metallic focus around 2.5kHz
        filter.Q.setValueAtTime(5, now); // Sharpness of the filter

        // 1. Primary "Impact" - a very short burst of a triangle wave (richer in harmonics than sine)
        const osc1 = audioCtx.createOscillator();
        osc1.type = 'triangle'; 
        osc1.frequency.setValueAtTime(1800 + (Math.random() * 300), now); // Pitch randomization

        // 2. Secondary "Metallic PING" - a higher sine wave
        const osc2 = audioCtx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(4500 + (Math.random() * 500), now);

        // Envelope: Instant attack, extremely sharp decay for "crispness"
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.06, now + 0.002); // Sharp impact
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.015); // Fast decay

        osc1.connect(filter);
        osc2.connect(filter);
        filter.connect(gain);
        gain.connect(audioCtx.destination);
        
        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 0.02);
        osc2.stop(now + 0.02);

        osc1.onended = () => {
            osc1.disconnect();
            osc2.disconnect();
            filter.disconnect();
            gain.disconnect();
        };
    } catch (e) {
        // Silent fail
    }
}

export function referenceText(reference, lang) {
    const {seconds,ev}=reference;
    const difference=Math.abs(ev)<0.005 ? '≈0' : (ev>0?'+':'−')+Math.abs(ev).toFixed(2);
    return shutterInput(seconds)+' '+lang.timeUnitSec+' · '+difference+' EV';
}

// Keep a short readout separate from the original time in the input and frame record.
export function compactSeconds(seconds) {
    if (seconds<1) {
        const denominator=Math.round(1/seconds);
        if (denominator>1 && Math.abs(seconds*denominator-1)<1e-7) return '1/'+denominator;
        if (seconds<=0.1) return '≈1/'+denominator;
    }
    const display=Number(seconds.toFixed(seconds<1 ? 2 : 3));
    return (display===seconds ? '' : '≈')+display;
}

export function exposureReadout(seconds, lang) {
    if (seconds>0 && seconds<1) return compactSeconds(seconds)+' '+lang.timeUnitSec;
    const display = seconds >= 10 ? Math.round(seconds)
        : seconds >= 1 ? Math.round(seconds * 10) / 10 : seconds;
    return formatTime(display, lang);
}

export function formatTime(s, translations, units = true) {
    const langData = translations;
    if (isNaN(s) || s === null || s < 0 || !isFinite(s)) {
        return units ? "N/A" : "00:00";
    }
    if (!units) {
        const t = Math.ceil(s);
        return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    }
    if (s < 1) {
        const reciprocal = Math.round(1 / s);
        if (reciprocal > 1 && Math.abs(s * reciprocal - 1) < 1e-7) return `1/${reciprocal} ${langData.timeUnitSec}`;
        return `${Number(s.toPrecision(4))} ${langData.timeUnitSec}`;
    }
    const t = Math.round(s * 1000) / 1000;
    const minutes = Math.floor(t / 60);
    const seconds = Number((t % 60).toFixed(3));
    return (minutes ? `${minutes} ${langData.timeUnitMin} ` : '') + `${seconds} ${langData.timeUnitSec}`;
}
