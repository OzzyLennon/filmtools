export const $ = id => document.getElementById(id);
export const tr = (zh, en) => document.documentElement.lang === 'en' ? en : zh;
export const round = (n, places = 2) => Number(n.toFixed(places));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,9);
export function node(tag, text, cls) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (cls) el.className = cls;
    return el;
}
export function action(text, handler, cls='secondary') {
    const button = node('button', text, cls);
    button.type = 'button';
    button.addEventListener('click', handler);
    return button;
}
export function row(label, value) {
    const r = node('div', null, 'line');
    r.append(node('span', label),node('strong', value));
    return r;
}
export function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
}
export function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch { notify(tr('存储空间不足，请先导出备份','Storage full. Export a backup first.')); return false; }
}
export function notify(text) {
    const dialog = document.querySelector('dialog[open]');
    const toast = dialog ? dialog.querySelector('[data-toast]') || node('p',null,'help') : $('toast');
    if (dialog) {
        toast.dataset.toast = 'true';
        toast.setAttribute('role','status');
        dialog.append(toast);
    }
    toast.textContent = text;
    toast.hidden = false;
    if (dialog) toast.scrollIntoView({block:'nearest'});
    clearTimeout(toast.timeout);
    toast.timeout = setTimeout(() => toast.hidden = true, 3200);
}
export function translate(root = document) {
    for (const el of root.querySelectorAll('[data-i]')) el.textContent = tr(...el.dataset.i.split('|'));
    for (const el of root.querySelectorAll('[data-hint]')) el.placeholder = tr(...el.dataset.hint.split('|'));
}
export function field(label, id, value = '', type = 'number', attributes = '') {
    return `<label>${label}<input id="${id}" type="${type}" ${type === 'number' ? 'inputmode="decimal" step="any"' : ''} value="${value}" ${attributes}></label>`;
}
export function openDialog(id) {
    const d = $(id);
    if (!d.open) d.showModal();
    d.scrollTop = 0;
}
export function populate(select, options, chosen) {
    select.replaceChildren(...options.map(([id,label]) => new Option(label,id)));
    if (options.some(([id]) => id === chosen)) select.value = chosen;
}
