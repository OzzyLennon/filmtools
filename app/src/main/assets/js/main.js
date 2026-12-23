import { $, read, translate, write, tr } from './common.js';
import { setTheme } from './theme.js';
import { showMessage, createDial, setDialValue, updateFlashUI } from './ui.js';
import { handleReciprocityCalculate, handleDofCalculate, handleFlashCalculate } from './calculator.js';
import { saveState, loadState } from './state.js';
import { triggerHaptic, playTick, resumeAudioContext } from './utils.js';
import { startTimer, connectTimer, startPlan } from './timer.js';
import { library } from './library.js';
import { instruments, setupFilters } from './instruments.js';
import { rollBook } from './rolls.js';
import { darkroom, settings } from './darkroom.js';
import { setupFiles } from './files.js';
import { setupMeter } from './meter.js';

async function boot() {
    const [db, equipment, translations] = await Promise.all(['app_data','equipment','translations'].map(async name=>{
        const response = await fetch(name+'.json');
        if (!response.ok) throw new Error(name);
        return response.json();
    }));
    const currentLanguage = localStorage.getItem('language')==='en'?'en':'zh';
    const appData = { ...db.appData, ...equipment, translations, currentLanguage };
    const lang=translations[currentLanguage];
    document.documentElement.lang=currentLanguage;
    localStorage.setItem('language',currentLanguage);
    translate();
    document.querySelectorAll('[data-lang-key]').forEach(el=>el.textContent=lang[el.dataset.langKey]||'');
    document.querySelectorAll('[data-lang-placeholder]').forEach(el=>el.placeholder=lang[el.dataset.langPlaceholder]||'');
    const dom = {
        mainContent: $('main-content'),
        themeSwitcher: $('theme-switcher'),
        langSwitcher: $('lang-switcher'),
        globalTooltip: $('global-tooltip'),
        reciprocity: {
            filmSelect: $('film-select'),
            deleteArea: $('delete-film-area'),
            deleteBtn: $('delete-film-btn'),
            customGroup: $('custom-factor-group'),
            customInput: $('custom-factor'),
            ndSelect: $('nd-filter-select'),
            minInput: $('metered-time-min'),
            secInput: $('metered-time-sec'),
            calculateBtn: $('calculate-btn'),
            messageArea: $('message-area'),
            focalLengthInput: $('focal-length'),
            bellowsExtensionInput: $('bellows-extension'),
            shutterSpeedSelect: $('shutter-speed-select'),
        },
        dof: {
            coc: $('custom-coc'),
            format: $('dof-format'),
            focalLength: $('dof-focal-length'),
            aperture: $('dof-aperture'),
            distance: $('dof-distance'),
            calculateBtn: $('calculate-dof-btn'),
            messageArea: $('dof-message-area'),
        },
        flash: {
            gnInput: $('flash-gn'),
            isoInput: $('flash-iso'),
            powerSelect: $('flash-power'),
            distanceInput: $('flash-distance'),
            apertureInput: $('flash-aperture'),
            calculateBtn: $('calculate-flash-btn'),
            messageArea: $('flash-message-area'),
            calcModeRadios: document.querySelectorAll('input[name="flash-mode"]'),
            modifierSelect: $('flash-modifier'),
            apertureGroup: $('flash-aperture-group'),
            distanceGroup: $('flash-distance-group'),
            powerGroup: $('flash-power-group'),
        },
    };
    function populateGenericSelect(selectEl, data, textKey, valueKey) {
        if (!selectEl) return;
        const langData = appData.translations[appData.currentLanguage];
        const previous = selectEl.value;
        const previousKey = selectEl.selectedOptions[0]?.dataset.key;
        selectEl.innerHTML = '';
        data.forEach(item => {
            const opt = document.createElement('option');
            opt.value = item[valueKey];
            if (item.key) opt.dataset.key = item.key;
            opt.textContent = langData[item[textKey]] || item[textKey] || item.name;
            selectEl.appendChild(opt);
        });
        const index = data.findIndex(item => previousKey ? item.key === previousKey : String(item[valueKey]) === previous);
        if (index >= 0) selectEl.selectedIndex = index;
    }

    function populateShutterSpeedSelect() {
        if (!dom.reciprocity.shutterSpeedSelect) return;
        const values = appData.reciprocity.shutterSpeeds.filter(s => s.name !== "placeholder");
        const form = dom.reciprocity;
        const selected = !Number(form.minInput.value) && values.find(v => v.value === Number(form.secInput.value));
        form.shutterSpeedSelect.value = selected ? selected.value : '';
        createDial('shutter-speed-dial', 'shutter-speed-select', [{ name: '—', value: '' }, ...values]);
    }

    const meter=dom.reciprocity;
    const flush=()=>saveState(dom,appData);
    const pages=['reciprocity','tools','rolls','lab','prefs'];
    const tools=['eq','dof','flash','large'];
    const apertureIds=['dof-aperture','flash-aperture'];
    let page='reciprocity', tool='eq';
    function navigate(next, sub=tool) {
        page=pages.includes(next)?next:'reciprocity';
        tool=tools.includes(sub)?sub:'eq';
        for (const key of pages) {
            $('panel-'+key).hidden=page!==key;
            $('tab-'+key).classList.toggle('active',page===key);
            $('tab-'+key).setAttribute('aria-current',page===key?'page':'false');
        }
        for (const key of tools) $('panel-'+key).hidden=tool!==key;
        document.querySelectorAll('[data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===tool));
        for(const id of [...apertureIds,'flash-iso','shutter-speed']) {
            const input=id==='shutter-speed'?'shutter-speed-select':id;
            setDialValue(id+'-dial',input,$(input).value);
        }
        dom.mainContent.scrollTop=0;
        sessionStorage.setItem('screen',JSON.stringify([page,tool]));
    }
    document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>navigate(b.dataset.page));
    document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>navigate('tools',b.dataset.tool));
    window.goBackInApp=()=>{
        const open=document.querySelector('dialog[open]');
        if(open){open.close();return true;}
        if(!$('timer-card').classList.contains('hidden')) return false;
        if(page!=='reciprocity'){navigate('reciprocity');return true;}
        return false;
    };
    // Horizontal page gestures must not steal movement from the dials or inputs.
    let swipe;
    dom.mainContent.addEventListener('touchstart',e=>{
        swipe=e.touches.length===1 && !e.target.closest('input,select,textarea,button,.dial-wrapper,summary')
            ? e.touches[0] : null;
    },{passive:true});
    dom.mainContent.addEventListener('touchend',e=>{
        if (!swipe || e.touches.length) return;
        const dx=e.changedTouches[0].clientX-swipe.clientX;
        const dy=e.changedTouches[0].clientY-swipe.clientY;
        swipe=null;
        if (Math.abs(dx)<70 || Math.abs(dx)<2*Math.abs(dy)) return;
        const next=pages[pages.indexOf(page)-Math.sign(dx)];
        if (next) navigate(next);
    },{passive:true});
    const lib=library(appData,flush);
    lib.refresh();
    appData.info=lib.info;
    settings();
    darkroom(startPlan);
    const { refreshTools, transfer }=instruments(dom,appData,navigate);
    appData.record=rollBook(appData,()=>$('choose-film').textContent);
    setupFiles(flush);
    setTheme(document.documentElement.dataset.theme,dom);
    dom.themeSwitcher.onclick=()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark',dom);
    dom.langSwitcher.textContent=lang.langSwitch;
    dom.langSwitcher.onclick=()=>{
        flush();
        localStorage.setItem('language',currentLanguage==='zh'?'en':'zh');
        location.reload();
    };
    populateGenericSelect(meter.ndSelect,appData.reciprocity.ndFilters,'key','factor');
    populateGenericSelect(dom.dof.format,appData.dof.sensorFormats,'key','coc');
    populateGenericSelect(dom.flash.modifierSelect,appData.flash.flashModifiers,'key','loss');
    populateGenericSelect(dom.flash.powerSelect,appData.flash.flashPowers,'name','value');
    loadState(dom,appData,lib.update,updateFlashUI);
    refreshTools();
    meter.ndFactor=setupFilters();
    setupMeter(appData,lang,transfer);
    populateShutterSpeedSelect();
    // Keep the native numeric input intact for calculations and editing.
    function compactTime() {
        const value=meter.secInput.value;
        const seconds=Number(value);
        const span=$('compact-seconds');
        const divisor=Math.round(1/seconds);
        const fraction=divisor>1 && Math.abs(divisor*seconds-1)<1e-9;
        span.textContent=fraction?'1/'+divisor:String(Number(seconds.toPrecision(4)));
        span.parentElement.classList.toggle('compact',value.length>6);
    }
    compactTime();
    function apertures() {
        const first=[0.95,1,1.2,1.4,1.8,2,2.8,4,5.6,8,11,16,22,32,45,64];
        const common=[1,1.4,2,2.8,4,5.6,8,11,16,22,32,45,64];
        const steps=Number($('increment').value);
        const values=steps===1?first:Array.from({length:12*steps+1},(_,i)=>
            i%steps===0 ? common[i/steps] : Number((2**(i/(2*steps))).toFixed(2)));
        for (const id of apertureIds) createDial(id+'-dial',id,values,'f/');
    }
    apertures();
    $('increment').onchange=apertures;
    createDial('flash-iso-dial','flash-iso',[6,12,25,50,64,100,160,200,400,800,1600,3200,6400]);
    for(const id of [...apertureIds,'flash-iso']) {
        $(id).onchange=()=>setDialValue(id+'-dial',id,$(id).value);
    }
    for(const radio of dom.flash.calcModeRadios) radio.onchange=()=>updateFlashUI(radio.value,dom);
    function bellows() {
        const f=Number(meter.focalLengthInput.value),b=Number(meter.bellowsExtensionInput.value);
        $('bellows-stop').textContent=f && b>=f?'+'+(2*Math.log2(b/f)).toFixed(2)+' EV':b?'!':'';
    }
    bellows();
    $('bellows-panel').open=!!meter.bellowsExtensionInput.value;
    for (const el of [meter.minInput,meter.secInput]) el.oninput=()=>{
        setDialValue('shutter-speed-dial','shutter-speed-select','');
        appData.transfer=null;
        compactTime();
    };
    meter.shutterSpeedSelect.oninput=e=>{
        if (e.target.value) {
            meter.minInput.value='';
            meter.secInput.value=e.target.value;
            appData.transfer=null;
            compactTime();
        }
    };
    meter.calculateBtn.onclick=()=>{
        triggerHaptic(20);
        const id=meter.filmSelect.value;
        if(id!=='custom') write('recent',[id,...read('recent',[]).filter(k=>k!==id)].slice(0,8));
        handleReciprocityCalculate(dom,appData,showMessage,startTimer);
    };
    dom.dof.calculateBtn.onclick=()=>handleDofCalculate(dom,appData,showMessage);
    dom.flash.calculateBtn.onclick=()=>handleFlashCalculate(dom,appData,showMessage);
    function changed(event) {
        const el=event.target;
        if (!el.closest('#panel-reciprocity,#panel-tools')) return;
        const area=el.closest('[role="tabpanel"]')?.querySelector('[id$="message-area"]');
        area?.replaceChildren();
        bellows();
        flush();
    }
    dom.mainContent.addEventListener('input',changed);
    dom.mainContent.addEventListener('change',changed);
    dom.mainContent.addEventListener('click',e=>{
        const btn=e.target.closest('.stepper-btn');
        if (!btn) return;
        const input=$(btn.dataset.target);
        const sign=btn.classList.contains('stepper-plus')?1:-1;
        input.value=Math.max(0,Number((Number(input.value)+sign*Number(btn.dataset.step)).toFixed(6)));
        input.dispatchEvent(new Event('input',{bubbles:true}));
        triggerHaptic(12);
        playTick();
    });
    document.querySelectorAll('.tooltip-trigger').forEach(el=>{
        el.onclick=()=>{
            dom.globalTooltip.textContent=lang[el.dataset.tooltipKey];
            dom.globalTooltip.classList.add('visible');
            const box=el.getBoundingClientRect();
            dom.globalTooltip.style.top=Math.max(10,box.top-dom.globalTooltip.offsetHeight-6)+'px';
            dom.globalTooltip.style.left=Math.max(10,Math.min(box.left,innerWidth-dom.globalTooltip.offsetWidth-10))+'px';
        };
        el.onblur=()=>dom.globalTooltip.classList.remove('visible');
    });
    document.addEventListener('pointerdown',resumeAudioContext,{once:true});
    window.addEventListener('pagehide',flush);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)flush();});
    const screen=JSON.parse(sessionStorage.getItem('screen')||'[]');
    navigate(screen[0],screen[1]);
    connectTimer();
    dom.mainContent.style.opacity='1';
    $('startup').hidden=true;
}
boot().catch(error=>{
    console.error(error);
    window.showLoadError();
});
