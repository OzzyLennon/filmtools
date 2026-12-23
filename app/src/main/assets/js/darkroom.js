import { $, tr, read, write, uid, node, action, notify, field, populate } from './common.js';
import { validPlan } from './records.js';
import { clockSeconds, normalizeTimeInput } from './schedule.js';
import { formatTime } from './utils.js';

export function settings() {
    const prefs = read('timerOptions',{});
    const root=$('panel-prefs');
    root.innerHTML=`<h1>${tr('设置','Settings')}</h1>
        <section class="card pad stack">
        <h2>${tr('计时器','Timer')}</h2>
        <label>${tr('曝光预备倒计时','Exposure delay')}<select id="prepare"></select></label>
        <label>${tr('显示模式','Display')}<select id="display-mode"></select></label>
        <div>${[['cues',tr('最后 10 秒提示','Last 10 seconds')],['sound',tr('提醒音','Sound')],['vibrate',tr('振动提醒','Vibration')],
            ['repeat',tr('完成后持续提醒','Repeat until stopped')]].map(([id,text])=>`<label><input type="checkbox" id="${id}">${text}</label>`).join('')}</div>
        <label>${tr('光圈拨盘','Aperture stops')}<select id="increment"></select></label>
        </section>
        <section class="card pad stack">
        <h2>${tr('本机数据','Local storage')}</h2>
        <small>${tr('备份包括胶卷记录、手填地点、已保存配方、预设和偏好。草稿仅保留在本机。请妥善保管文件。','Backup includes notes, places, saved recipes, presets and preferences. Drafts stay on this device. Keep backups private.')}</small>
        <button class="secondary" id="export-backup">${tr('导出 JSON 备份','Export JSON')}</button>
        <button class="secondary" id="restore-backup">${tr('从备份恢复','Restore JSON')}</button>
        </section><small>FilmTools 3.0.0 · ${tr('本地离线计算','Offline calculations')}</small>`;
    populate($('prepare'),['0','3','5','10'].map(v=>[v,v+' s']),prefs.prepare);
    populate($('display-mode'),[['liquid',tr('液面','Liquid')],['mono','OLED'],['red',tr('暗红','Dim red')]],prefs.mode);
    populate($('increment'),[['1',tr('常用光圈','Standard')],['2','1/2 EV'],['3','1/3 EV']],prefs.increment);
    for (const el of root.querySelectorAll('input')) el.checked=prefs[el.id] ?? ['vibrate','sound'].includes(el.id);
    function store() {
        const next={prepare:$('prepare').value,mode:$('display-mode').value,increment:$('increment').value,
            labRed:read('timerOptions',{}).labRed === true};
        for (const el of root.querySelectorAll('input')) next[el.id]=el.checked;
        write('timerOptions',next);
    }
    root.addEventListener('change',store);
    store();
}

function restrictTimeInput(input, duration) {
    const allowed=duration ? /^\d*(?::\d{0,2})?$/ : /^\d*$/;
    const hint=duration ? tr('时长请填秒数或分:秒，例如 270 或 4:30','Enter seconds or mm:ss, e.g. 270 or 4:30')
                        : tr('搅动间隔只能填整数秒','Enter whole seconds for agitation');
    input.autocomplete='off';
    input.spellcheck=false;
    if (!duration) input.inputMode='numeric';
    input.value=normalizeTimeInput(input.value);
    let previous=input.value;
    let caret=previous.length;
    input.onbeforeinput=e=>{
        if (!e.isComposing) caret=input.selectionStart;
    };
    function validate(e) {
        if (e.isComposing) return;
        const text=normalizeTimeInput(input.value);
        if (!allowed.test(text)) {
            input.value=previous;
            input.setSelectionRange(caret,caret);
            e.stopPropagation();
            notify(hint);
            return;
        }
        if (text!==input.value) {
            const pos=input.selectionStart;
            input.value=text;
            input.setSelectionRange(pos,pos);
        }
        previous=text;
    }
    input.oninput=validate;
    input.addEventListener('compositionend',validate);
}

export function darkroom(start) {
    const panel=$('panel-lab');
    const recipes=()=>read('recipes',[]);
    panel.innerHTML=`<h1>${tr('暗房计时','Darkroom')}</h1>
        <section class="card pad stack"><select id="recipes"></select>
        <div id="draft-info" class="spread" hidden><small>${tr('本机草稿 · 尚未保存为配方','Local draft · recipe not saved')}</small>
        <button class="link" id="discard-draft">${tr('放弃草稿','Discard draft')}</button></div>
        ${field(tr('配方名称 · 药液 / 稀释比','Recipe · chemistry / dilution'),'recipe-name','','text','maxlength="80"')}
        ${field(tr('实测温度 °C','Temperature °C'),'temperature')}
        <div class="spread"><h2>${tr('自动连续计时','Continuous stages')}</h2>
        <button class="link" id="add-stage">${tr('＋ 阶段','＋ Stage')}</button></div>
        <p class="help">${tr('时长填秒数或分:秒，如 270 或 4:30。留空或填 0 跳过该步骤。搅动间隔留空关闭。温度仅作记录。','Enter seconds or mm:ss, e.g. 270 or 4:30. Blank or zero skips a stage. Leave agitation blank to disable it. Temperature is logged only.')}</p>
        <div class="phase-head"><span>${tr('步骤','Stage')}</span><span>${tr('时长','Duration')}</span><span>${tr('搅动间隔 (秒)','Agitate (s)')}</span></div>
        <div id="stage-list" class="stack"></div>
        <div class="pair"><button class="secondary" id="save-recipe">${tr('保存配方','Save recipe')}</button>
        <button class="secondary" id="delete-recipe">${tr('删除配方','Delete recipe')}</button></div>
        <label><input type="checkbox" id="red-light">${tr('使用暗红计时界面','Use red display')}</label>
        <small>${tr('屏幕仍会发光。请按感光材料说明避光。','Screens emit light. Follow the material’s safelight requirements.')}</small>
        <button class="btn-primary btn-full" id="start-lab">${tr('开始冲洗','Start process')}</button></section>`;
    const list=$('stage-list');
    const drafts=new Map(read('recipeDrafts',[]));
    const red=$('red-light');
    red.checked=read('timerOptions',{}).labRed === true;
    red.onchange=()=>write('timerOptions',{...read('timerOptions',{}),labRed:red.checked});

    // Keep raw text, including incomplete times such as "4:", separate from validated recipes.
    function saveDraft() {
        const stages=Array.from(list.children,line=>Array.from(line.querySelectorAll('input'),el=>el.value));
        drafts.set($('recipes').value,{name:$('recipe-name').value,temperature:$('temperature').value,stages});
        $('draft-info').hidden=false;
        write('recipeDrafts',[...drafts]);
    }
    function removeDraft() {
        if (!drafts.delete($('recipes').value)) return;
        if (drafts.size) write('recipeDrafts',[...drafts]);
        else localStorage.removeItem('recipeDrafts');
    }
    function draftChanged(e) {
        if (!e.isComposing && e.target.matches('#recipe-name,#temperature,#stage-list input')) saveDraft();
    }
    panel.addEventListener('input',draftChanged);
    panel.addEventListener('compositionend',draftChanged);
    function add(s) {
        const line=node('div',null,'phase');
        const values=Array.isArray(s) ? s : [s.name,s.ms?formatTime(s.ms/1000,null,false):'',s.agitate||''];
        const inputs=values.map((v,i)=>{
            const input=node('input');
            input.value=v;
            input.maxLength=80;
            input.setAttribute('aria-label',panel.querySelector('.phase-head').children[i].textContent);
            if (i>0) restrictTimeInput(input,i===1);
            return input;
        });
        line.append(...inputs,action('×',()=>{line.remove();saveDraft();},'link'));
        list.append(line);
    }
    function fill(id) {
        const items=recipes();
        const selected=items.find(r=>r.id===id);
        populate($('recipes'),[['',tr('新配方','New recipe')],...items.map(r=>[r.id,r.name])],id);
        const draft=drafts.get($('recipes').value);
        $('draft-info').hidden=!draft;
        const form=draft || selected;
        $('recipe-name').value=form?.name||'';
        $('temperature').value=form?.temperature||'';
        $('delete-recipe').disabled=!selected;
        list.replaceChildren();
        if (form) form.stages.forEach(add);
        else tr(['预湿','显影','停显','定影','水洗'],['Pre-wash','Develop','Stop','Fix','Wash']).forEach(name=>add({name}));
    }
    function collect() {
        const stages=[];
        for (const line of list.children) {
            const [name,time,agitate]=line.querySelectorAll('input');
            const ms=clockSeconds(time.value||'0')*1000;
            if (!Number.isFinite(ms)) {
                time.focus();
                return notify(tr('时长请填整数秒或分:秒，冒号后须为 00 到 59','Use whole seconds or mm:ss with seconds from 00 to 59'));
            }
            if (!ms) continue;
            const interval=normalizeTimeInput(agitate.value);
            if (!/^\d*$/.test(interval) || Number(interval)>=ms/1000) {
                agitate.focus();
                return notify(tr('搅动间隔请填小于阶段时长的整数秒','Agitation must be in whole seconds, shorter than the stage'));
            }
            stages.push({name:name.value.trim(),ms,agitate:Number(interval)});
        }
        if (validPlan(stages)) return stages;
        notify(tr('请检查时长、阶段名和搅动间隔，间隔须小于阶段秒数','Check names and times. Agitation must be shorter than the stage.'));
    }
    $('add-stage').onclick=()=>{add({name:''});saveDraft();};
    $('discard-draft').onclick=()=>{
        if (!confirm(tr('放弃当前未保存的修改？','Discard unsaved changes?'))) return;
        removeDraft();
        fill($('recipes').value);
    };
    $('recipes').onchange=e=>{write('activeRecipe',e.target.value);fill(e.target.value);};
    $('save-recipe').onclick=()=>{
        const name=$('recipe-name').value.trim();
        if (!name) return notify(tr('请填写配方名称','Name your recipe'));
        const stages=collect();
        if (!stages) return;
        const id=$('recipes').value || uid();
        const rest=recipes().filter(r=>r.id!==id);
        if (rest.some(r=>r.name===name)) return notify(tr('配方重名','Name already exists'));
        if (write('recipes',[{id,name,stages,temperature:$('temperature').value},...rest])) {
            removeDraft();
            write('activeRecipe',id);fill(id);notify(tr('配方已保存','Recipe saved'));
        }
    };
    $('delete-recipe').onclick=()=>{
        if (confirm(tr('删除此配方？','Delete recipe?'))) {
            if (!write('recipes',recipes().filter(r=>r.id!==$('recipes').value))) return;
            removeDraft();
            write('activeRecipe','');fill('');
        }
    };
    $('start-lab').onclick=()=>{
        const stages=collect();
        if (stages) start(stages,red.checked);
    };
    fill(read('activeRecipe',''));
}
