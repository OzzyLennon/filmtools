import { $, tr, read, write, uid, node, action, notify, field, populate } from './common.js';
import { validPlan } from './records.js';
import { clockSeconds } from './schedule.js';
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
        <small>${tr('备份包括胶卷记录、手填地点、配方、预设和偏好。请妥善保管文件。','Backup includes notes, places, recipes, presets and preferences. Keep it private.')}</small>
        <button class="secondary" id="export-backup">${tr('导出 JSON 备份','Export JSON')}</button>
        <button class="secondary" id="restore-backup">${tr('从备份恢复','Restore JSON')}</button>
        </section><small>FilmTools 3.0.0 · ${tr('本地离线计算','Offline calculations')}</small>`;
    populate($('prepare'),['0','3','5','10'].map(v=>[v,v+' s']),prefs.prepare);
    populate($('display-mode'),[['liquid',tr('液面','Liquid')],['mono','OLED'],['red',tr('暗红','Dim red')]],prefs.mode);
    populate($('increment'),[['1',tr('常用光圈','Standard')],['2','1/2 EV'],['3','1/3 EV']],prefs.increment);
    for (const el of root.querySelectorAll('input')) el.checked=prefs[el.id] ?? ['vibrate','sound'].includes(el.id);
    function store() {
        const next={prepare:$('prepare').value,mode:$('display-mode').value,increment:$('increment').value};
        for (const el of root.querySelectorAll('input')) next[el.id]=el.checked;
        write('timerOptions',next);
    }
    root.addEventListener('change',store);
    store();
}

export function darkroom(start) {
    const panel=$('panel-lab');
    const recipes=()=>read('recipes',[]);
    panel.innerHTML=`<h1>${tr('暗房计时','Darkroom')}</h1>
        <section class="card pad stack"><select id="recipes"></select>
        ${field(tr('配方名称 · 药液 / 稀释比','Recipe · chemistry / dilution'),'recipe-name','','text','maxlength="80"')}
        ${field(tr('实测温度 °C','Temperature °C'),'temperature')}
        <div class="spread"><h2>${tr('自动连续计时','Continuous stages')}</h2>
        <button class="link" id="add-stage">${tr('＋ 阶段','＋ Stage')}</button></div>
        <p class="help">${tr('按配方填写，空白或 0 跳过。搅动间隔填秒，留空关闭。温度仅作记录。','Use your recipe. Empty or zero skips a stage. Leave agitation blank to disable it. Temperature is logged only.')}</p>
        <div class="phase-head"><span>${tr('步骤','Stage')}</span><span>${tr('分:秒','mm:ss')}</span><span>${tr('搅动 s','Agitate s')}</span></div>
        <div id="stage-list" class="stack"></div>
        <div class="pair"><button class="secondary" id="save-recipe">${tr('保存配方','Save recipe')}</button>
        <button class="secondary" id="delete-recipe">${tr('删除配方','Delete recipe')}</button></div>
        <label><input type="checkbox" id="red-light">${tr('使用暗红计时界面','Use red display')}</label>
        <small>${tr('屏幕仍会发光。请按感光材料说明避光。','Screens emit light. Follow the material’s safelight requirements.')}</small>
        <button class="btn-primary btn-full" id="start-lab">${tr('开始冲洗','Start process')}</button></section>`;
    const list=$('stage-list');
    function add(s) {
        const line=node('div',null,'phase');
        const inputs=[s.name,s.ms?formatTime(s.ms/1000,null,false):'',s.agitate||''].map((v,i)=>{
            const input=node('input');
            input.value=v;
            input.maxLength=80;
            input.setAttribute('aria-label',panel.querySelector('.phase-head').children[i].textContent);
            if (i===2) input.inputMode='numeric';
            return input;
        });
        line.append(...inputs,action('×',()=>line.remove(),'link'));
        list.append(line);
    }
    function fill(id) {
        const items=recipes();
        const selected=items.find(r=>r.id===id);
        populate($('recipes'),[['',tr('新配方','New recipe')],...items.map(r=>[r.id,r.name])],id);
        $('recipe-name').value=selected?.name||'';
        $('temperature').value=selected?.temperature||'';
        $('delete-recipe').disabled=!selected;
        list.replaceChildren();
        if (selected) selected.stages.forEach(add);
        else tr(['预湿','显影','停显','定影','水洗'],['Pre-wash','Develop','Stop','Fix','Wash']).forEach(name=>add({name}));
    }
    function collect() {
        const stages=Array.from(list.children,line=>{
            const [name,time,agitate]=Array.from(line.querySelectorAll('input'),e=>e.value.trim());
            return {name,ms:clockSeconds(time||'0')*1000,agitate:Number(agitate)};
        }).filter(s=>s.ms!==0);
        if (validPlan(stages)) return stages;
        notify(tr('请检查时长、阶段名和搅动间隔，间隔须小于阶段秒数','Check names and times. Agitation must be shorter than the stage.'));
    }
    $('add-stage').onclick=()=>add({name:''});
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
            write('activeRecipe',id);fill(id);notify(tr('配方已保存','Recipe saved'));
        }
    };
    $('delete-recipe').onclick=()=>{
        if (confirm(tr('删除此配方？','Delete recipe?'))) {
            write('recipes',recipes().filter(r=>r.id!==$('recipes').value));write('activeRecipe','');fill('');
        }
    };
    $('start-lab').onclick=()=>{
        const stages=collect();
        if (stages) start(stages,$('red-light').checked);
    };
    fill(read('activeRecipe',''));
}
