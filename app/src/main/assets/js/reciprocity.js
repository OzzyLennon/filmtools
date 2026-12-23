// All times are in seconds. Tm is the indicated time AFTER optical corrections.
// Only snap round-off near a known boundary. Never round a reading to display precision here.
function atBoundary(tm, film) {
    const near = t => Number.isFinite(t) && Math.abs(tm - t) <= 8 * Number.EPSILON * tm;
    const table = film.points ?? film.stops;
    const node = table?.findIndex(([time]) => near(time));
    if (node >= 0) {
        // An explicit user-entered node takes priority over an almost identical neighbor.
        for (let i = node + 1; i < table.length && near(table[i][0]); i++) {
            if (tm === table[i][0]) return tm;
        }
        return table[node][0];
    }
    return [film.minSeconds, film.step?.from, film.step?.through, film.estimateAfter,
        film.apertureAt, 1].find(near) ?? tm;
}

// Tables contain either corrected times or aperture stops, never both.
function fromTable(tm, film) {
    const table = film.points ?? film.stops;
    const useStops = !!film.stops;
    if (!table?.length || tm > table[table.length - 1][0]) return null;
    const corrected = ([time, value]) => useStops ? time * 2 ** value : value;
    const index = table.findIndex(([time]) => time >= tm);
    if (index < 0) return null;
    const upper = table[index];
    if (upper[0] === tm) {
        return { seconds: corrected(upper), filter: upper[2], aperture: useStops && upper[1] > 0 };
    }
    if (index === 0) {
        if (film.id?.startsWith('custom_')) return null;
        // A dash before the first correction in the legacy worksheet is only an estimate.
        return { seconds: tm };
    }
    // Linear interpolation in stops vs log(time) equals log-log time interpolation.
    const lower = table[index - 1];
    const weight = Math.log(tm / lower[0]) / Math.log(upper[0] / lower[0]);
    const seconds = corrected(lower) * (corrected(upper) / corrected(lower)) ** weight;
    const filters = [...new Set([lower[2], upper[2]].filter(Boolean))];
    return { seconds, interpolated: true, aperture: useStops, filter: filters.join(' – ') };
}

export function compensate(tm, film) {
    if (!film || !Number.isFinite(tm) || tm <= 0) return null;
    tm = atBoundary(tm, film);
    if (tm < (film.minSeconds ?? 0)) return null;
    let result;
    if (film.step) {
        const { from, through, stops } = film.step;
        if (tm > through) return null;
        const aperture = tm >= from;
        result = { seconds: aperture ? tm * 2 ** stops : tm, aperture };
    } else if (film.points || film.stops) {
        result = fromTable(tm, film);
    } else if (Number.isFinite(film.p) && film.p > 1) {
        result = { seconds: tm > 1 ? tm ** film.p : tm };
    } else {
        return null;
    }
    if (!result || !Number.isFinite(result.seconds) || result.seconds <= 0) return null;
    const range = film.ranges?.[tm];
    if (film.apertureAt && tm === film.apertureAt) result.aperture = true;
    return {
        ...result, range, indicated: tm,
        estimated: !!range || film.estimate === true || tm > film.estimateAfter || !!result.interpolated || !!result.aperture,
        stops: Math.log2(result.seconds / tm)
    };
}

export function exposure(film, metered, nd = 1, focal = 0, extension = 0) {
    if (![metered, nd, focal, extension].every(Number.isFinite) ||
        metered <= 0 || nd < 1 || focal < 0 || extension < 0 ||
        (extension > 0 && (focal === 0 || extension < focal))) return null;
    const bellows = extension > 0 ? (extension / focal) ** 2 : 1;
    const result = compensate(metered * nd * bellows, film);
    if (!result) return null;
    return { ...result, metered, nd, bellows };
}

// Bracket the metered light before applying the film's nonlinear response.
export function bracket(film, base, step) {
    return [-step, 0, step].map(ev => ({
        ev, result: ev === 0 ? base : compensate(base.indicated * 2 ** ev, film)
    }));
}
