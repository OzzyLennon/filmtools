import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bracket, compensate, exposure } from '../app/src/main/assets/js/reciprocity.js';
import { handleDofCalculate, handleFlashCalculate, handleReciprocityCalculate } from '../app/src/main/assets/js/calculator.js';
import { exposureReadout, formatTime } from '../app/src/main/assets/js/utils.js';

const data = JSON.parse(readFileSync(new URL('../app/src/main/assets/app_data.json', import.meta.url))).appData;
Object.assign(data, JSON.parse(readFileSync(new URL('../app/src/main/assets/equipment.json', import.meta.url))));
data.translations = JSON.parse(readFileSync(new URL('../app/src/main/assets/translations.json', import.meta.url)));
data.currentLanguage = 'en';
const film = id => data.films.find(f => f.id === id);
const seconds = (id, t) => compensate(t, film(id))?.seconds;
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-7, `${x} != ${y}`);
const fields = obj => Object.fromEntries(Object.entries(obj).map(([k, value]) => [k, { value: String(value) }]));

test('every preset has one valid model, increasing nodes and a declared source', () => {
    assert.equal(new Set(data.films.map(f => f.id)).size, data.films.length);
    for (const f of data.films.filter(f => f.id !== 'custom')) {
        assert.equal([f.points, f.stops, f.p, f.step].filter(Boolean).length, 1, f.id);
        assert.ok(f.source);
        assert.ok(seconds(f.id, 1) >= 1, f.id);
        const nodes = f.points || f.stops;
        if (!nodes) continue;
        let last = 0, previous = 0;
        for (const [x, y] of nodes) {
            const expected = f.points ? y : x * 2 ** y;
            assert.ok(x > last && expected >= x && expected >= previous, f.id);
            close(seconds(f.id, x), expected);
            if (last) close(seconds(f.id, Math.sqrt(last * x)), Math.sqrt(previous * expected));
            last = x;
            previous = expected;
        }
        assert.equal(seconds(f.id, last + 0.01), undefined);
    }
});

test('ILFORD exponents, Kentmere and CineStill guideline', () => {
    for (const [id, p] of Object.entries({
        ilford_hp5_plus: 1.31, ilford_fp4_plus: 1.26, ilford_delta_400: 1.41, ilford_sfx_200: 1.43,
        kentmere_pan_100: 1.26, kentmere_pan_400: 1.30, cinestill_50d: 1.30, cinestill_800t: 1.30
    })) {
        assert.equal(seconds(id, 0.5), 0.5);
        assert.equal(seconds(id, 1), 1);
        close(seconds(id, 10), 10 ** p);
    }
    assert.equal(compensate(10, film('cinestill_800t')).estimated, true);
    assert.equal(compensate(10, film('ilford_hp5_plus')).estimated, false);
});

test('FUJIFILM inclusive thresholds and aperture-equivalent times', () => {
    for (const id of ['fuji_neopan_acros_100', 'fujifilm_acros_100_ii']) {
        assert.equal(seconds(id, 119.99), 119.99);
        close(seconds(id, 120), 120 * Math.SQRT2);
        close(seconds(id, 1000), 1000 * Math.SQRT2);
        assert.equal(seconds(id, 1001), undefined);
    }
    assert.equal(seconds('fujifilm_velvia_100', 60), 60);
    assert.equal(seconds('fujifilm_provia_100f', 128), 128);
    close(seconds('fujifilm_provia_100f', 240), 240 * 2 ** (1/3));
    assert.equal(seconds('fujifilm_provia_100f', 480), undefined);
    assert.equal(seconds('fujifilm_velvia_50', 32), 64);
    assert.equal(seconds('fujifilm_velvia_50', 64), undefined);
    assert.equal(compensate(8, film('fujifilm_velvia_50')).filter, '7.5M');
    close(seconds('fujifilm_pro_160ns', 4), 4 * 2 ** (1/3));
    assert.equal(seconds('fujifilm_pro_160ns', 24), undefined);
});

test('Kodak times, long exposure estimates and Foma multipliers', () => {
    assert.equal(seconds('kodak_ektachrome_e100', 10), 10);
    assert.equal(compensate(30, film('kodak_ektachrome_e100')).estimated, true);
    for (const [id, t, result] of [
        ['kodak_portra_400', 30, 75], ['kodak_portra_800', 30, 130],
        ['kodak_tri_x_400', 1, 2], ['kodak_tri_x_400', 10, 50], ['kodak_tri_x_400', 100, 1200],
        ['kodak_tmax_100', 10, 15], ['kodak_tmax_400', 100, 300],
        ['adox_chs_100', 10, 13], ['adox_chs_100_ii', 60, 390], ['bergger_pancro_400', 60, 240],
        ['kodak_plus_x', 100, 1200], ['rollei_rpx_25', 20, 50],
        ['fomapan_100', 10, 80], ['fomapan_200', 10, 90], ['fomapan_400', 1, 1.5]
    ]) assert.equal(seconds(id, t), result);
    for (const iso of [160, 400, 800]) {
        const f = film('kodak_portra_' + iso);
        assert.equal(compensate(1, f).estimated, false);
        assert.equal(compensate(30, f).estimated, true);
    }
    close(seconds('kodak_vision3_500t', 100), 400);
});

test('optical factors apply exactly once, before reciprocity', () => {
    const f = film('fujifilm_acros_100_ii');
    assert.equal(exposure(f, 1, 64).seconds, 64);
    assert.equal(exposure(f, 1, 1, 100, 200).seconds, 4);
    close(exposure(f, 0.5, 64, 100, 200).seconds, 128 * Math.SQRT2);
    close(exposure({p:1.25}, 2, 4, 100, 200).seconds, 32 ** 1.25);
    assert.equal(exposure(f, 1, 1, 0, 200), null);
    for (const t of [-1, 0, NaN, Infinity]) assert.equal(compensate(t, f), null);
    assert.equal(compensate(5, {rules: []}), null);
    assert.equal(compensate(5, {p: 9999}), null);
});

test('bellows round-off does not change inclusive thresholds, grades or table limits', () => {
    const acros = exposure(film('fujifilm_acros_100_ii'),91.875,1,210,240);
    assert.equal(acros.indicated,120);
    close(acros.seconds,120*Math.SQRT2);
    const tri = exposure(film('kodak_tri_x_400'),36,1,90,150);
    assert.equal(tri.seconds,1200);
    assert.equal(exposure(film('kodak_tri_x_400'),36.0000001,1,90,150),null);
    const portra = exposure(film('kodak_portra_400'),0.81,1,90,100);
    assert.equal(portra.indicated,1);
    assert.equal(portra.estimated,false);
    for (const f of data.films) {
        const nodes = (f.points || f.stops || []).map(([t]) => t);
        for (const t of [...nodes,f.minSeconds,f.step?.from,f.step?.through,f.estimateAfter].filter(Boolean)) {
            for (const factor of [1-Number.EPSILON,1+Number.EPSILON]) {
                assert.deepEqual(compensate(t*factor,f),compensate(t,f),f.id+' at '+t);
            }
        }
    }
});

test('brackets reapply reciprocity after optical compensation and respect the table limit', () => {
    const f=film('kodak_tri_x_400');
    const base=exposure(f,1,2,100,200);
    const [under,normal,over]=bracket(f,base,1);
    assert.equal(under.result.seconds,seconds(f.id,4));
    assert.equal(normal.result,base);
    assert.equal(over.result.seconds,seconds(f.id,16));
    assert.notEqual(over.result.seconds,base.seconds*2);
    assert.equal(bracket(f,exposure(f,100),1/3)[2].result,null);
});

test('main readout rounds independently of timer and detail precision', () => {
    const lang=data.translations.zh;
    assert.equal(exposureReadout(120*Math.SQRT2,lang),'2 分 50 秒');
    assert.equal(formatTime(120*Math.SQRT2,lang),'2 分 49.706 秒');
    assert.equal(exposureReadout(59.8,lang),'1 分 0 秒');
    assert.equal(exposureReadout(1.41,lang),'1.4 秒');
    assert.equal(exposureReadout(1/125,lang),'1/125 秒');
    assert.equal(exposureReadout(0.1512,lang),'≈0.15 秒');
    assert.equal(exposureReadout(0.08109,lang),'≈1/12 秒');
});

test('results remain available even with zero film compensation', () => {
    const reciprocity = fields({filmSelect:'fuji_neopan_acros_100', minInput:0, secInput:1, ndSelect:64,
        focalLengthInput:'', bellowsExtensionInput:''});
    let result;
    handleReciprocityCalculate({reciprocity}, data, (...args) => result = args);
    assert.equal(result[1], 'result');
    assert.equal(result[4], 64);
    assert.match(result[3], /ND64/);
});

test('fractional times are preserved without displaying zero seconds', () => {
    const lang = {timeUnitSec:'s',timeUnitMin:'m'};
    assert.equal(formatTime(1.4, lang), '1.4 s');
    assert.equal(formatTime(1/500, lang), '1/500 s');
    assert.equal(formatTime(60.25, lang), '1 m 0.25 s');
    assert.equal(formatTime(0.1, null, false), '00:01');
});

test('near the hyperfocal distance and at infinity', () => {
    let result;
    const dof = fields({format:0.03, focalLength:24, aperture:16, distance:1.2});
    const run = () => handleDofCalculate({dof}, data, (...args) => result = args);
    run();
    assert.match(result[3], /60\.00m/);
    dof.distance.value = '1.224';
    run();
    assert.match(result[3], /∞/);
    dof.distance.value = '0.02';
    run();
    assert.equal(result[2], 'errorInvalidDof');
});

test('flash power respects both ends and rounds in stops', () => {
    const flash = fields({gnInput:60, isoInput:100, modifierSelect:0, distanceInput:1, apertureInput:1.4, powerSelect:1});
    globalThis.document = {querySelector: () => ({value:'power'})};
    try {
        let result;
        const run = () => handleFlashCalculate({flash}, data, (...args) => result = args);
        run();
        assert.equal(result[2], 'errorFlashRange');
        flash.apertureInput.value = '61';
        run();
        assert.equal(result[2], 'errorFlashRange');
        flash.apertureInput.value = '30';
        run();
        assert.match(result[3], /1\/4/);
    } finally {
        delete globalThis.document;
    }
});
