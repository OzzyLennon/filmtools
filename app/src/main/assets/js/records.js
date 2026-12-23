const finite = v => Number.isFinite(v) && v > 0;
const string = s => typeof s === 'string';
const unique = list => Array.isArray(list) && list.every(item => string(item?.id) && item.id.length > 0) &&
    new Set(list.map(item => item.id)).size === list.length;

export function validPoints(points) {
    return Array.isArray(points) && points.length >= 2 && points.every((pair,i) =>
        Array.isArray(pair) && pair.length === 2 && pair.every(finite) && pair[1] >= pair[0] &&
        (!i || (pair[0] > points[i-1][0] && pair[1] >= points[i-1][1])));
}

export function validFilm(f) {
    return string(f?.name) && !!f.name.trim() && f.name.length <= 100 && (
        (validPoints(f.points) && f.p == null) || (finite(f.p) && f.p > 1 && f.points == null));
}

export function validRoll(roll) {
    return string(roll?.name) && !!roll.name.trim() && ['film','camera','lens'].every(k => string(roll[k])) &&
        (roll.presetId===undefined || (string(roll.presetId) && !!roll.presetId && roll.presetId!=='custom' &&
            Number.isSafeInteger(roll.iso) && roll.iso>0)) &&
        (roll.capacity === undefined || (Number.isSafeInteger(roll.capacity) && roll.capacity > 0)) &&
        unique(roll.frames) && roll.frames.every(frame =>
            ['time','location','aperture','lens','notes','film','filters','iso','metered','seconds','ev']
                .every(k => string(frame[k])));
}

export function validPlan(stages) {
    return Array.isArray(stages) && stages.length > 0 && stages.length <= 30 &&
        stages.every(s => string(s?.name) && s.name.trim() && s.name.length <= 80 &&
          Number.isInteger(s.ms) && s.ms >= 1000 && Number.isInteger(s.agitate) && s.agitate >= 0 &&
          s.agitate < s.ms/1000) && stages.reduce((n, s) => n + s.ms, 0) <= 360000000;
}

export const backupKeys = ['customFilms','filmToolkitState','favorites','recent','stack','rolls','recipes',
    'timerOptions','studioFields','activeRoll','activeRecipe','language','theme'];

export function validBackup(backup) {
    if (backup?.format !== 'FilmTools/3' || !backup.data) return false;
    const d = backup.data;
    return Object.keys(d).every(k => backupKeys.includes(k)) &&
        unique(d.customFilms) && d.customFilms.every(f =>
            Object.keys(f).every(k => ['name','id','p','points'].includes(k)) &&
            /^custom_[\w-]+$/.test(f.id) && validFilm(f)) &&
        unique(d.rolls) && d.rolls.every(validRoll) &&
        unique(d.recipes) && d.recipes.every(r => string(r.name) && string(r.temperature) && validPlan(r.stages)) &&
        ['favorites','recent'].every(k => Array.isArray(d[k]) && d[k].every(string)) &&
        ['activeRoll','activeRecipe'].every(k => d[k] == null || string(d[k])) &&
        ['filmToolkitState','studioFields','timerOptions'].every(k => d[k] && typeof d[k] === 'object' &&
            !Array.isArray(d[k]) && Object.values(d[k]).every(v => ['string','boolean','number'].includes(typeof v))) &&
        ['zh','en'].includes(d.language) && ['dark','light'].includes(d.theme) &&
        ['aperture','distance','power',undefined].includes(d.filmToolkitState.flashMode) &&
        Array.isArray(d.stack) && d.stack.every(s => ['density','stops','factor'].includes(s?.unit) && string(s.value));
}

export function csv(rolls) {
    const rows = [['Roll','Frame','Film','Camera','Lens','ISO','Aperture','Metered (s)','Exposure (s)','Correction (EV)','Filters','Time','Place','Notes']];
    for (const roll of rolls) roll.frames.forEach((f,i) => rows.push([roll.name, i+1, f.film, roll.camera,
        f.lens, f.iso, f.aperture, f.metered, f.seconds, f.ev, f.filters, f.time, f.location, f.notes]));
    const quote = v => {
        const text = String(v).replaceAll('"','""');
        const prefix = /^\s*[=+@-]/.test(text) && !Number.isFinite(Number(text)) ? "'" : '';
        return '"' + prefix + text + '"';
    };
    return '\uFEFF' + rows.map(row => row.map(quote).join(',')).join('\r\n');
}
