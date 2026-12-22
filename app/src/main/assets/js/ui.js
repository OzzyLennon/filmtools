import { action, tr } from './common.js';
import { grades } from './library.js';
import { formatTime, triggerHaptic, playTick } from './utils.js';

const MAX_TIMER_SECONDS = 100 * 3600;

export function showMessage(area, type, titleKey, content, finalTime, appData, startTimer) {
    const lang = appData.translations[appData.currentLanguage];
    const card = document.createElement('div');
    card.className = type === 'error' ? 'error-message p-4 text-center' : 'card p-5 text-center';
    if (type !== 'result') {
        const message = lang[titleKey];
        card.innerHTML = `<p class="font-bold">${message.title || message}</p><p>${message.content || ''}</p>`;
    } else if (area.id === 'message-area') {
        card.innerHTML = `<p class="text-lg result-label">${lang[titleKey]}</p>
            <p id="animated-result" class="readout">${formatTime(finalTime, lang)}</p>
            ${content}`;
        const code=appData.lastExposure.grade;
        card.prepend(action(code+' · '+grades()[code]+' ⓘ',appData.info,'link'));
        if (finalTime >= 1 && finalTime <= MAX_TIMER_SECONDS) {
            const button = document.createElement('button');
            button.id = 'start-timer-btn';
            button.type = 'button';
            button.className = 'btn-ripple btn-success btn-full mt-4';
            button.textContent = lang.btnStartTimer;
            button.addEventListener('click', () => startTimer(finalTime));
            card.appendChild(button);
        } else {
            const hint = document.createElement('p');
            hint.textContent = finalTime < 1 ? lang.shortTimer : lang.longTimer;
            card.appendChild(hint);
        }
        card.append(action(tr('记录到胶卷','Log frame'),appData.record,'secondary full mt-4'));
    } else {
        card.innerHTML = content;
    }
    area.replaceChildren(card);
    area.hidden = false;
    anime({ targets: card, opacity: [0, 1], translateY: [12, 0], duration: 350, easing: 'easeOutCubic' });
    area.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function centerOf(element) {
    const rect = element.getBoundingClientRect();
    return rect.left + rect.width / 2;
}

export function createDial(containerId, inputId, values, prefix = '') {
    const container = document.getElementById(containerId);
    const input = document.getElementById(inputId);
    if (!container || !input || !values.length) return;
    container.replaceChildren();
    container.addManualTick = null;
    function tick(value) {
        const item = document.createElement('div');
        item.className = 'dial-item';
        item.dataset.value = value.value ?? value;
        item.textContent = prefix + (value.name ?? value);
        item.addEventListener('click', () => {
            scrolling=true;
            if (Math.abs(centerOf(item)-centerOf(container))<1) {
                items.forEach(i=>i.classList.toggle('active',i===item));
                input.value=item.dataset.value;
                input.dispatchEvent(new Event('input',{bubbles:true}));
                return;
            }
            container.scrollBy({ left: centerOf(item) - centerOf(container), behavior: 'smooth' });
        });
        container.appendChild(item);
        return item;
    }
    const items = values.map(tick);
    if (input.type === 'number') container.addManualTick = value => {
        const existing = items.findIndex(item => item.dataset.manual);
        if (existing >= 0) items.splice(existing,1)[0].remove();
        const target = tick(value);
        target.dataset.manual = 'true';
        const next = items.find(item => Number(item.dataset.value) > Number(value));
        if (next) container.insertBefore(target,next);
        items.push(target);
        return target;
    };

    let scrolling = false;
    container.onpointerdown = container.onwheel = () => { scrolling=true; };
    container.onscroll = () => {
        if (!container.clientWidth || !scrolling) return;
        const center = centerOf(container);
        const distance = item => Math.abs(centerOf(item) - center);
        const nearest = items.reduce((a, b) => distance(a) <= distance(b) ? a : b);
        if (nearest.dataset.value === input.value) return;
        items.forEach(item => item.classList.toggle('active', item === nearest));
        input.value = nearest.dataset.value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        triggerHaptic(5);
        playTick();
    };
    container.resetScroll = () => { scrolling=false; };
    setDialValue(containerId, inputId, input.value);
}

// Restoring saved inputs must not emit user input events.
export function setDialValue(containerId, inputId, value) {
    const container = document.getElementById(containerId);
    const input = document.getElementById(inputId);
    if (!container || !input || !container.children.length) return;
    container.resetScroll?.();
    const items = Array.from(container.children);
    let target = items.find(item => item.dataset.value === String(value));
    if (!target && Number(value)>0 && container.addManualTick) {
        target = container.addManualTick(value);
        items.push(target);
    }
    if (!target) {
        items.forEach(item => item.classList.remove('active'));
        return;
    }
    items.forEach(item => item.classList.toggle('active', item === target));
    input.value = target.dataset.value;
    if (container.clientWidth) container.scrollLeft += centerOf(target) - centerOf(container);
}

export function updateFlashUI(mode, dom) {
    dom.flash.apertureGroup.classList.toggle('hidden', mode === 'aperture');
    dom.flash.distanceGroup.classList.toggle('hidden', mode === 'distance');
    dom.flash.powerGroup.classList.toggle('hidden', mode === 'power');
    if (mode !== 'aperture') setDialValue('flash-aperture-dial', 'flash-aperture', dom.flash.apertureInput.value);
    dom.flash.messageArea.innerHTML = '';
}