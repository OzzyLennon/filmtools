import { $, tr, notify, read } from './common.js';
import { backupKeys, validBackup } from './records.js';

let receive;
const limit = 6 * 1024 * 1024;

export function saveFile(name, content) {
    const data = typeof content === 'string' ? content : JSON.stringify(content);
    if (name.endsWith('.json') && new Blob([data]).size > limit) return fileError();
    if (window.Android?.saveDocument) {
        window.Android.saveDocument(name, data);
        return;
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([data], {type:name.endsWith('.csv')?'text/csv':'application/json'}));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export function openJson(handler) {
    receive = handler;
    if (window.Android?.openDocument) return window.Android.openDocument();
    $('import-file').value = '';
    $('import-file').click();
}

function fileError() {
    notify(tr('文件无效、过大或读写失败','Invalid, oversized or inaccessible file'));
}

export function setupFiles(flush) {
    window.onFileSaved = ok => ok ? notify(tr('导出成功','File saved')) : fileError();
    window.onFileOpened = content => {
        try { receive(JSON.parse(content)); } catch { fileError(); }
    };
    $('import-file').onchange = async e => {
        const file = e.target.files[0];
        if (!file) return;
        if (file.size > limit) return fileError();
        try { window.onFileOpened(await file.text()); } catch { fileError(); }
    };
    $('export-backup').onclick = () => {
        flush();
        const data = {};
        for (const k of backupKeys) {
            if (['theme','language'].includes(k)) data[k] = localStorage.getItem(k);
            else if (['activeRoll','activeRecipe'].includes(k)) data[k] = read(k,null);
            else data[k] = read(k,['filmToolkitState','studioFields','timerOptions'].includes(k) ? {} : []);
        }
        const backup = {format:'FilmTools/3',data};
        if (!validBackup(backup)) return fileError();
        saveFile('FilmTools.json',backup);
    };
    $('restore-backup').onclick = () => openJson(backup => {
        if (!validBackup(backup)) return fileError();
        const d = backup.data;
        if (!confirm(tr(`将恢复 ${d.rolls.length} 卷、${d.recipes.length} 个配方和 ${d.customFilms.length} 个自定义预设，覆盖现有记录、收藏和设置。继续？`,
            `Restore ${d.rolls.length} rolls, ${d.recipes.length} recipes and ${d.customFilms.length} custom films? This replaces existing data.`))) return;
        const old = backupKeys.map(k => localStorage.getItem(k));
        const clear = () => backupKeys.forEach(k => localStorage.removeItem(k));
        try {
            clear();
            for (const [k,v] of Object.entries(d)) localStorage.setItem(k,['theme','language'].includes(k) ? v : JSON.stringify(v));
        } catch {
            clear();
            old.forEach((v,i) => { if (v !== null) localStorage.setItem(backupKeys[i],v); });
            return fileError();
        }
        window.restoringBackup = true;
        location.reload();
    });
}
