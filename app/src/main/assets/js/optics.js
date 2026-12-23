const positive = (...nums) => nums.every(n => Number.isFinite(n) && n > 0);

export function apertureStops(steps) {
    const common=[1,1.4,2,2.8,4,5.6,8,11,16,22,32,45,64];
    if (steps!==2 && steps!==3) return [0.95,1,1.2,1.4,1.8,...common.slice(2)];
    return Array.from({length:(common.length-1)*steps+1},(_,i)=>
        i%steps===0 ? common[i/steps] : Number((2**(i/(2*steps))).toFixed(2)));
}

// Stops are sorted by increasing f-number or exposure time. Compare distances in EV.
export function meterStop(stops, value, direction=0) {
    if (!positive(value)) return null;
    if (direction>0) return stops.find(stop=>stop>value) ?? null;
    if (direction<0) {
        for (let i=stops.length-1;i>=0;i--) if (stops[i]<value) return stops[i];
        return null;
    }
    if (value<stops[0] || value>stops[stops.length-1]) return value;
    return stops.reduce((a,b)=>Math.abs(Math.log2(b/value))<Math.abs(Math.log2(a/value)) ? b : a);
}

// Use exact reciprocal notation only when it round-trips to the original time.
export function shutterInput(seconds) {
    const denominator=Math.round(1/seconds);
    if (denominator>1 && Number.isSafeInteger(denominator) && 1/denominator===seconds) return '1/'+denominator;
    // The editable seconds field accepts decimal numbers and fractions, not exponents.
    const text=String(seconds);
    return text.includes('e') ? seconds.toLocaleString('en-US',{useGrouping:false,maximumSignificantDigits:17}) : text;
}

// A dial suggestion never changes the exposure used for correction, timing or logging.
export function shutterReference(stops, seconds) {
    if (!positive(seconds) || seconds>=1 || seconds<stops[0]) return null;
    const nearest=meterStop(stops,seconds);
    const ev=Math.log2(nearest/seconds);
    if (Math.abs(ev)<1e-7) return null;
    return {seconds:nearest,ev};
}

export function shutterSeconds(value) {
    const s = String(value).trim();
    if (!/^(?:\d+\.?\d*|\.\d+)(?:\s*\/\s*\d+)?$/.test(s)) return NaN;
    const [n, d = 1] = s.split('/').map(Number);
    return positive(n,d) ? n/d : NaN;
}

export function equivalent(seconds, fromIso, fromF, toIso, toF) {
    if (!positive(seconds, fromIso, fromF, toIso, toF)) return null;
    const result = seconds * (fromIso / toIso) * (toF / fromF) ** 2;
    return positive(result) ? result : null;
}

// A reflected reading places the measured area in Zone V. Placement is independent of calibration.
export function meterExposure(ev100, iso, solve, fixed, correction = 0, zone = 5) {
    if (!Number.isFinite(ev100) || !Number.isFinite(correction) || Math.abs(correction)>3 ||
        !Number.isInteger(zone) || zone<0 || zone>10 ||
        !positive(iso,fixed) || !['time','aperture'].includes(solve)) return null;
    const ratio = (iso / 100) * 2 ** (ev100 - correction - (zone-5));
    const seconds = solve === 'time' ? fixed ** 2 / ratio : fixed;
    const aperture = solve === 'time' ? fixed : Math.sqrt(seconds * ratio);
    return positive(seconds, aperture) ? {seconds, aperture} : null;
}

// The reference is an absolute calibration against the raw reading. Never add the old offset.
export function referenceCalibration(ev,iso,aperture,seconds) {
    if (!Number.isSafeInteger(iso) || !positive(seconds)) return null;
    const raw=meterExposure(ev,iso,'time',aperture);
    if (!raw) return null;
    const stops=Math.log2(seconds/raw.seconds);
    if (!Number.isFinite(stops)) return null;
    if (Math.abs(stops)>3+1e-10) return {outside:true};
    const correction=Number(stops.toFixed(1));
    return {correction,seconds:raw.seconds*2**correction};
}

// Average the unrounded EV100 readings before converting to the selected film and camera settings.
export function meterAverage(samples) {
    if (!samples.length || !samples.every(Number.isFinite)) return null;
    const mean=samples.reduce((total,ev)=>total+ev,0)/samples.length;
    return {mean,span:Math.max(...samples)-Math.min(...samples)};
}

export function filterFactor(unit, value) {
    if (!Number.isFinite(value) || value < 0) return null;
    const factor = { stops: 2 ** value, density: 10 ** value, factor: value }[unit];
    return Number.isFinite(factor) && factor >= 1 ? factor : null;
}

export function depthOfField(f, aperture, coc, metres) {
    const d = metres * 1000;
    if (!positive(f, aperture, coc, d) || d <= f) return null;
    const h = f * f / (aperture * coc);
    const H = h + f;
    return { hyperfocal: H/1000, near: metres*h/(h+d-f), far: d >= H ? Infinity : metres*h/(H-d) };
}

// In the thin-lens model, focus at the harmonic mean for equal endpoint blur.
export function focusRange(near, far, f, coc) {
    if (!positive(near, f, coc) || near*1000 <= f || !(far > near)) return null;
    const focus = 2 / (1/near + 1/far);
    const h = (focus * 1000 - f) / (focus / near - 1);
    return { focus, aperture: f*f/(h*coc) };
}

// Dimensions are the exposed frame, not the nominal sheet size. One-axis rise/shift.
export function largeFormat(width, height, f, extension, aperture, circle) {
    if (!positive(width, height, f, extension, aperture, circle) || extension < f) return null;
    const diagonal = Math.hypot(width, height);
    const margin = (w,h) => circle < diagonal ? null : (Math.sqrt(circle*circle-w*w) - h)/2;
    const scale = extension / f;
    return { diagonal, rise: margin(width,height), shift: margin(height,width),
        equivalent: f * Math.hypot(36,24)/diagonal, magnification: scale-1,
        effective: aperture * scale, stops: 2*Math.log2(scale) };
}

export function flashExposure(mode, gn, iso, loss, distance, power, aperture, powers) {
    if (!positive(gn, iso) || !Number.isFinite(loss)) return null;
    const effective = gn * Math.sqrt(iso / 100 * 2 ** -loss);
    if (mode === 'aperture' && positive(distance, power)) return { value: effective * Math.sqrt(power)/distance };
    if (mode === 'distance' && positive(aperture, power)) return { value: effective * Math.sqrt(power)/aperture };
    if (mode !== 'power' || !positive(aperture, distance)) return null;
    const required = (aperture * distance / effective) ** 2;
    if (required > 1 || !Number.isFinite(required) || required < Math.min(...powers.map(p => p.value))) return { outOfRange:true };
    const error = p => Math.abs(Math.log2(p.value / required));
    return powers.reduce((a,b) => error(a) <= error(b) ? a : b);
}

export function grade(film, result) {
    if (!film.ref && !film.id?.startsWith('custom')) return 'D';
    if (film.id?.startsWith('custom')) return 'U';
    if (result?.indicated > film.estimateAfter) return film.estimateSource === 'F8t' ? 'C' : 'D';
    if (film.estimate) return 'C';
    if (result?.interpolated || result?.aperture || result?.range) return 'B';
    return 'A';
}
