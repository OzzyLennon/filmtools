import { exposure } from './reciprocity.js';
import { grade, depthOfField, flashExposure } from './optics.js';
import { read, round } from './common.js';
import { formatTime, exposureReadout } from './utils.js';

function exposureDetails(result, film, lang) {
    const { metered, indicated, nd, bellows, stops, filter } = result;
    const time = t => formatTime(t, lang);
    const source = indicated > film.estimateAfter ? film.estimateSource : film.source;
    const details = [
        time(result.seconds) !== exposureReadout(result.seconds, lang) &&
            `${lang.resultCorrectedTime} · ${time(result.seconds)}`,
        `${lang.labelMeteredTime} · ${time(metered)}`,
        nd > 1 && `ND${round(nd,3)} · +${round(Math.log2(nd))} EV`,
        bellows > 1 && `${lang.bellowsFactor} ×${round(bellows,3)} · +${round(Math.log2(bellows))} EV`,
        `${lang.afterOptics} · ${time(indicated)}`,
        `${lang.filmCorrection} · +${+stops.toFixed(3)} ${lang.stopUnit}`,
        source === 'FilmTools' || source === 'Reciprocity Timer.xlsx' ? lang.legacyNote : source || lang.customSource,
        result.interpolated && lang.interpolated
    ];
    const notes = [
        result.range && `${result.range[0]}–${result.range[1]} s`,
        result.aperture && lang.apertureNote,
        filter && `${lang.filterNote} · ${filter}`,
        film.development && indicated >= 1 && lang.developmentNote,
        result.estimated && lang.estimatedTime
    ];
    const paragraphs = items => items.filter(Boolean).map(note => `<p class="text-sm mt-2">${note}</p>`).join('');
    return paragraphs(notes) + `<details><summary>${lang.calculationDetails}</summary>${paragraphs(details)}</details>`;
}

export function exposureSettings(form, appData) {
    const focal = Number(form.focalLengthInput.value);
    const extension = Number(form.bellowsExtensionInput.value);
    if (extension < 0 || focal < 0 || (extension > 0 && (!focal || extension < focal))) {
        return {error:'errorBellows'};
    }
    const id = form.filmSelect.value;
    let film = appData.films.find(f => f.id === id);
    if (id.startsWith('custom_')) {
        const saved = read('customFilms',[]).find(f => f.id === id);
        if (!saved) return {error:'errorNoFilm'};
        film = { id, p:saved.p, points:saved.points, estimate:true };
    }
    if (id === 'custom') {
        const p = Number(form.customInput.value);
        if (!Number.isFinite(p) || p <= 1) return {error:'errorInvalidFactor'};
        film = { p, id, estimate:true };
    }
    if (!film) return {error:'errorNoFilm'};
    const nd = form.ndFactor ? form.ndFactor() : Number(form.ndSelect.value);
    if (!Number.isFinite(nd) || nd<1) return {error:'invalidND'};
    return {film, nd, focal, extension};
}

export function handleReciprocityCalculate(dom, appData, showMessage, startTimer) {
    const form = dom.reciprocity;
    const fail = key => showMessage(form.messageArea, 'error', key, null, null, appData);
    const minutes = Number(form.minInput.value);
    const seconds = Number(form.secInput.value);
    const metered = minutes * 60 + seconds;
    if (!Number.isFinite(metered) || metered <= 0 || minutes < 0 || seconds < 0) return fail('errorInvalidTime');
    const {film,nd,focal,extension,error} = exposureSettings(form,appData);
    if (error) return fail(error);
    const result = exposure(film, metered, nd, focal, extension);
    if (!result) return fail('errorOutOfRange');
    const lang = appData.translations[appData.currentLanguage];
    appData.lastExposure = { ...result, grade: grade(film,result), film };
    showMessage(form.messageArea, 'result', result.estimated ? 'estimatedTitle' : 'resultCorrectedTime', exposureDetails(result, film, lang),
        result.seconds, appData, time => startTimer(time, dom, appData));
}

/**
 * Calculates Depth of Field and Hyperfocal distance.
 * 
 * @param {Object} dom - DOM elements object.
 * @param {Object} appData - Application data object.
 * @param {Function} showMessage - UI helper to display results.
 */
export function handleDofCalculate(dom, appData, showMessage) {
    const fLen = parseFloat(dom.dof.focalLength.value);
    const apt = parseFloat(dom.dof.aperture.value);
    const coc = Number(dom.dof.format.value === 'custom' ? dom.dof.coc.value : dom.dof.format.value);
    const distance = Number(dom.dof.distance.value);
    const result = depthOfField(fLen,apt,coc,distance);
    if (!result) return showMessage(dom.dof.messageArea, 'error', 'errorInvalidDof', null, null, appData);
    const { near, far, hyperfocal:H } = result;
    const pos = metres => Number.isFinite(metres) ? round(100*metres/(metres+distance)) : 100;
    const langData = appData.translations[appData.currentLanguage];

    const resultHtml = `<div class="space-y-3 text-lg">
        <div class="focus-band" style="--from:${pos(near)}%;--to:${pos(far)}%"></div>
        <div class="spread"><small>0</small><strong>${distance} m</strong><small>∞</small></div>
        <div class="flex justify-between items-baseline"><p class="result-label">${langData.resultDofNear}</p><p class="result-text font-bold text-2xl">${near.toFixed(2)}m</p></div>
        <div class="flex justify-between items-baseline"><p class="result-label">${langData.resultDofFar}</p><p class="result-text font-bold text-2xl">${(isFinite(far) && far > 0 ? far.toFixed(2) + 'm' : '∞')}</p></div>
        <div class="flex justify-between items-baseline"><p class="result-label">${langData.resultDofTotal}</p><p class="result-text font-bold text-2xl">${(isFinite(far) && far > 0 ? (far-near).toFixed(2) + 'm' : '∞')}</p></div>
        <div class="flex justify-between items-baseline"><p class="result-label">${langData.resultHyperfocal}</p><p class="result-text font-bold text-2xl">${H.toFixed(2)}m</p></div>
    </div>`;

    showMessage(dom.dof.messageArea, 'result', null, resultHtml, null, appData);
}


/**
 * Calculates Flash exposure parameters: Aperture, Distance, or Power.
 * 
 * @param {Object} dom - DOM elements object.
 * @param {Object} appData - Application data object.
 * @param {Function} showMessage - UI helper to display results.
 */
export function handleFlashCalculate(dom, appData, showMessage) {
    const mode = document.querySelector('input[name="flash-mode"]:checked').value;
    const gn = parseFloat(dom.flash.gnInput.value);
    const iso = parseFloat(dom.flash.isoInput.value);
    const modLoss = parseFloat(dom.flash.modifierSelect.value);
    const dist = parseFloat(dom.flash.distanceInput.value);
    const pwr = parseFloat(dom.flash.powerSelect.value);
    const apt = parseFloat(dom.flash.apertureInput.value);
    const langData = appData.translations[appData.currentLanguage];

    const result = flashExposure(mode,gn,iso,modLoss,dist,pwr,apt,appData.flash.flashPowers);
    if (!result || result.outOfRange) {
        return showMessage(dom.flash.messageArea,'error',result ? 'errorFlashRange' : 'errorInvalidFlash',null,null,appData);
    }
    const title = {aperture:langData.resultAperture, distance:langData.resultDistance, power:langData.resultPower}[mode];
    const value = mode === 'power' ? result.name : mode === 'aperture' ? 'f/'+result.value.toFixed(1)
        : result.value.toFixed(1)+' '+langData.unitMeter;
    showMessage(dom.flash.messageArea, 'result', null, `<p>${title}</p><p class="readout">${value}</p>`, null, appData);
}
