const positive = (...nums) => nums.every(n => Number.isFinite(n) && n > 0);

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

// A positive calibration offset asks for more exposure. ND, bellows and film correction come later.
export function meterExposure(ev100, iso, solve, fixed, correction = 0) {
    if (!Number.isFinite(ev100) || !Number.isFinite(correction) || Math.abs(correction)>3 ||
        !positive(iso,fixed) || !['time','aperture'].includes(solve)) return null;
    const ratio = (iso / 100) * 2 ** (ev100 - correction);
    const seconds = solve === 'time' ? fixed ** 2 / ratio : fixed;
    const aperture = solve === 'time' ? fixed : Math.sqrt(seconds * ratio);
    return positive(seconds, aperture) ? {seconds, aperture} : null;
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
