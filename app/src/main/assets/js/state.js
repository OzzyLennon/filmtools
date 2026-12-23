import { read, write } from './common.js';

function getAppState(dom) {
    return {
        filmSelect: dom.reciprocity.filmSelect.value,
        customP: dom.reciprocity.customInput.value,
        ndSelect: dom.reciprocity.ndSelect.value,
        focalLength: dom.reciprocity.focalLengthInput.value,
        bellowsExtension: dom.reciprocity.bellowsExtensionInput.value,
        meteredMin: dom.reciprocity.minInput.value,
        meteredSec: dom.reciprocity.secInput.value,
        dofFormat: dom.dof.format.value,
        dofFocalLength: dom.dof.focalLength.value,
        dofAperture: dom.dof.aperture.value,
        dofDistance: dom.dof.distance.value,
        flashMode: document.querySelector('input[name="flash-mode"]:checked')?.value,
        flashGn: dom.flash.gnInput.value,
        flashIso: dom.flash.isoInput.value,
        flashModifier: dom.flash.modifierSelect.value,
        flashModifierKey: dom.flash.modifierSelect.selectedOptions[0]?.dataset.key,
        flashAperture: dom.flash.apertureInput.value,
        flashDistance: dom.flash.distanceInput.value,
        flashPower: dom.flash.powerSelect.value
    };
}

export function saveState(dom,appData) {
    if (!dom || window.restoringBackup) return;
    const stateToSave = getAppState(dom);
    if (appData?.transfer) {
        stateToSave.transferIso = appData.transfer.iso;
        stateToSave.transferAperture = appData.transfer.aperture;
        if (appData.transfer.filmId) stateToSave.transferFilmId = appData.transfer.filmId;
        if (appData.transfer.rollId) stateToSave.transferRollId = appData.transfer.rollId;
        if (appData.transfer.meterNote) stateToSave.meterNote = appData.transfer.meterNote;
    }
    write('filmToolkitState', stateToSave);
    write('studioFields',Object.fromEntries(Array.from(document.querySelectorAll('[data-store]'), e=>[e.id,e.value])));
}


export function loadState(dom, appData, handleFilmSelectChange, updateFlashUI) {
    const savedState = read('filmToolkitState',{});
    if (Number(savedState.transferIso)>0 && Number(savedState.transferAperture)>0) {
        appData.transfer={iso:savedState.transferIso,aperture:savedState.transferAperture,filmId:savedState.transferFilmId};
        if (typeof savedState.meterNote==='string') appData.transfer.meterNote=savedState.meterNote;
        if (typeof savedState.transferRollId==='string') appData.transfer.rollId=savedState.transferRollId;
    }
    const fields = read('studioFields',{});
    for (const el of document.querySelectorAll('[data-store]')) if (typeof fields[el.id] === 'string') el.value = fields[el.id];
    const aliases = {
        ilford_k100: 'kentmere_pan_100', ilford_k400: 'kentmere_pan_400',
        fuji_velvia_50: 'fujifilm_velvia_50', fuji_provia_100f: 'fujifilm_provia_100f'
    };
    const filmId = aliases[savedState.filmSelect] || savedState.filmSelect;
    if (Array.from(dom.reciprocity.filmSelect.options).some(o => o.value === filmId)) {
        dom.reciprocity.filmSelect.value = filmId;
    }

    dom.reciprocity.customInput.value = savedState.customP || '';
    dom.reciprocity.ndSelect.value = savedState.ndSelect || '1';
    dom.reciprocity.focalLengthInput.value = savedState.focalLength || '';
    dom.reciprocity.bellowsExtensionInput.value = savedState.bellowsExtension || '';
    dom.reciprocity.minInput.value = savedState.meteredMin || '';
    dom.reciprocity.secInput.value = savedState.meteredSec ?? (savedState.meteredMin ? '' : '30');

    dom.dof.format.value = savedState.dofFormat || appData.dof.sensorFormats[0].coc;
    dom.dof.focalLength.value = savedState.dofFocalLength || '';
    dom.dof.aperture.value = savedState.dofAperture || '8';
    dom.dof.distance.value = savedState.dofDistance || '';

    const flashMode = savedState.flashMode || 'aperture';
    const flashModeRadio = document.querySelector(`input[name="flash-mode"][value="${flashMode}"]`);
    if (flashModeRadio) flashModeRadio.checked = true;
    updateFlashUI(flashMode, dom);

    dom.flash.gnInput.value = savedState.flashGn || '';
    dom.flash.isoInput.value = savedState.flashIso || '100';
    const modifierIndex = appData.flash.flashModifiers.findIndex(m => m.key === savedState.flashModifierKey);
    if (modifierIndex >= 0) dom.flash.modifierSelect.selectedIndex = modifierIndex;
    else dom.flash.modifierSelect.value = savedState.flashModifier || '0';
    dom.flash.apertureInput.value = savedState.flashAperture || '5.6';
    dom.flash.distanceInput.value = savedState.flashDistance || '';
    dom.flash.powerSelect.value = savedState.flashPower || '1';

    handleFilmSelectChange();
}
