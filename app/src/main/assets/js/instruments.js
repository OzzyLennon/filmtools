import { $, tr, node, field, row, action, notify, read, write, round, populate } from './common.js';
import { equivalent, filterFactor, shutterSeconds, focusRange, largeFormat } from './optics.js';
import { exposureReadout } from './utils.js';

export function setupFilters() {
    const stack=read('stack',[]);
    const clear=$('clear-optics');
    function updateClear() {
        clear.hidden = !stack.length && $('nd-filter-select').value === '1' &&
            !$('focal-length').value && !$('bellows-extension').value;
    }
    const total=()=>stack.reduce((factor,entry)=>{
        const value = entry.value === '' ? NaN : Number(entry.value);
        return factor * filterFactor(entry.unit,value);
    },Number($('nd-filter-select').value));
    function update() {
        updateClear();
        const value=total();
        $('nd-total').textContent=value>=1 && Number.isFinite(value)?'+'+round(Math.log2(value),3)+' EV':'—';
        $('message-area').replaceChildren();
        write('stack',stack);
    }
    function draw() {
        const box=$('filter-stack');
        box.replaceChildren();
        stack.forEach((entry,i)=>{
            const line=node('div',null,'filter');
            const unit=node('select');
            unit.setAttribute('aria-label',tr('滤镜单位','Filter unit'));
            populate(unit,[['stops',tr('档数 EV','Stops EV')],['density',tr('光密度 OD','Density OD')],['factor',tr('倍率 ND','Factor ND')]],entry.unit);
            const input=node('input');
            input.type='number';
            input.inputMode='decimal';
            input.step='any';
            input.setAttribute('aria-label','ND '+(i+2));
            input.value=entry.value;
            unit.onchange=()=>{entry.unit=unit.value;update();};
            input.oninput=()=>{entry.value=input.value;update();};
            line.append(unit,input,action('×',()=>{stack.splice(i,1);draw();}));
            box.append(line);
        });
        update();
    }
    $('nd-filter-select').addEventListener('change',update);
    for (const id of ['focal-length','bellows-extension']) $(id).addEventListener('input',updateClear);
    clear.onclick=()=>{
        $('nd-filter-select').value='1';
        stack.length=0;
        $('focal-length').value='';
        $('bellows-extension').value='';
        $('bellows-panel').open=false;
        draw();
        $('bellows-extension').dispatchEvent(new Event('input',{bubbles:true}));
    };
    $('add-filter').onclick=()=>{stack.push({unit:'stops',value:'1'});draw();};
    draw();
    return total;
}

export function instruments(dom,app,navigate) {
    const input=(label,id,v='',type='number')=>field(label,id,v,type,'data-store');
    const n=id=>Number($(id).value);
    const invalid=()=>notify(tr('请检查参数和单位','Check values and units'));
    $('panel-eq').innerHTML=`<section class="card pad stack">
        <h1>${tr('等效曝光','Equivalent exposure')}</h1>
        <p class="help">${tr('按相同曝光量换算，未计入 ND 与倒易律。','Match exposure before ND and reciprocity corrections.')}</p>
        <h2>${tr('测光相机','Metering camera')}</h2>
        <div class="pair">${input('ISO','from-iso',6400)}${input(tr('光圈 f/','Aperture f/'),'from-f',2.8)}</div>
        ${input(tr('快门 · 秒或分数','Shutter · seconds or fraction'),'from-time','1/30','text')}
        <h2>${tr('目标胶片','Target film')}</h2>
        <div class="pair">${input('ISO','to-iso',100)}${input(tr('光圈 f/','Aperture f/'),'to-f',8)}</div>
        <output class="readout" id="eq-result"></output>
        <button id="transfer" class="btn-primary btn-full">${tr('带入曝光补偿页 →','Use in Exposure →')}</button></section>`;
    const calc=()=>equivalent(shutterSeconds($('from-time').value),n('from-iso'),n('from-f'),n('to-iso'),n('to-f'));
    function refresh() {
        const t=calc();
        $('eq-result').textContent=t ? exposureReadout(t,app.translations[app.currentLanguage]):'—';
        $('custom-coc-wrap').hidden=dom.dof.format.value!=='custom';
    }
    $('panel-eq').oninput=refresh;
    function transfer(t,iso,aperture,filmId,meterNote) {
        dom.reciprocity.minInput.value=String(Math.floor(t/60));
        dom.reciprocity.secInput.value=String(t%60);
        dom.reciprocity.secInput.dispatchEvent(new Event('input',{bubbles:true}));
        app.transfer={iso,aperture,filmId,meterNote,rollId:filmId ? app.linkedRoll?.id : undefined};
        dom.reciprocity.secInput.dispatchEvent(new Event('change',{bubbles:true}));
        navigate('reciprocity');
    }
    $('transfer').onclick=()=>{
        const t=calc();
        if (!t) return invalid();
        transfer(t,$('to-iso').value,$('to-f').value);
    };
    $('open-equivalent').onclick=()=>navigate('tools','eq');
    dom.dof.format.addEventListener('change',refresh);
    $('panel-large').innerHTML=`<section class="card pad stack">
        <h1>${tr('大画幅','Large format')}</h1>
        <p class="help">${tr('输入片窗实测尺寸和当前对焦距离下的成像圈。按对称薄透镜估算，未计入俯仰。','Use actual frame dimensions and the image circle at focus. Symmetrical thin lens, no tilt.')}</p>
        <div class="pair">${input(tr('宽 mm','Width mm'),'lf-w',120)}${input(tr('高 mm','Height mm'),'lf-h',96)}
        ${input(tr('焦距 mm','Focal length mm'),'lf-f',150)}${input(tr('皮腔 mm','Extension mm'),'lf-b',180)}
        ${input(tr('光圈 f/','Aperture f/'),'lf-a',16)}${input(tr('成像圈 Ø mm','Image circle mm'),'lf-c',210)}</div>
        <div id="lf-result"></div><button id="use-bellows" class="secondary">${tr('带入皮腔补偿 →','Apply bellows →')}</button>
        </section><section class="card pad stack"><h2>${tr('近远点求焦','Focus by limits')}</h2>
        <div class="pair">${input(tr('近点 m','Near m'),'near-m',3)}${input(tr('远点 m · 留空为 ∞','Far m · blank for ∞'),'far-m')}
        ${input(tr('弥散圆 mm','CoC mm'),'lf-coc',0.1)}</div>
        <div id="range-result"></div></section>`;
    const solve=()=>largeFormat(...['lf-w','lf-h','lf-f','lf-b','lf-a','lf-c'].map(n));
    function paint() {
        const r=solve();
        const area=$('lf-result');
        if (r) {
            area.replaceChildren(row(tr('全画幅等效','35 mm equivalent'),round(r.equivalent)+' mm'),
                row(tr('放大倍率','Magnification'),round(r.magnification,3)+'×'),
                row(tr('有效光圈','Effective aperture'),'f/'+round(r.effective)),
                row(tr('皮腔补偿','Bellows'),'+'+round(r.stops)+' EV'),
                row(tr('所需最小成像圈','Minimum circle'),round(r.diagonal)+' mm'));
            if (r.rise === null) area.append(node('p',tr('成像圈不足以覆盖片窗','Image circle too small')));
            else area.append(row(tr('单轴上升 / 横移极限','Max rise / shift, separately'),round(r.rise)+' / '+round(r.shift)+' mm'));
        } else area.textContent=tr('请检查尺寸，皮腔不可小于焦距','Check dimensions and extension ≥ focal length');
        const focus=focusRange(n('near-m'),$('far-m').value?n('far-m'):Infinity,n('lf-f'),n('lf-coc'));
        const range=$('range-result');
        if (focus) range.replaceChildren(row(tr('对焦距离','Focus'),round(focus.focus,3)+' m'),
            row(tr('理论所需光圈','Required aperture'),'f/'+round(focus.aperture,2)));
        else range.textContent=tr('远点应大于近点，请检查单位','Far must exceed near. Check units.');
    }
    $('panel-large').oninput=paint;
    $('use-bellows').onclick=()=>{
        if (!solve()) return invalid();
        $('focal-length').value=n('lf-f');
        $('bellows-extension').value=n('lf-b');
        $('bellows-extension').dispatchEvent(new Event('input',{bubbles:true}));
        $('bellows-panel').open=true;
        navigate('reciprocity');
    };
    function refreshTools() {refresh();paint();}
    return { refreshTools, transfer };
}
