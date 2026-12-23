import { $, tr, action, populate } from './common.js';
import { meterAverage } from './optics.js';

const zones=['0','I','II','III','IV','V','VI','VII','VIII','IX','X'];
const maxPoints=8;

export function setupMeterModes(refresh) {
    const panel=$('meter-advanced');
    panel.innerHTML=`
      <summary>${tr('进阶测光','Advanced')}<small id="meter-mode-summary"></small></summary>
      <div class="seg" id="meter-modes" role="group" aria-label="${tr('测光计算方式','Metering calculation')}">
        <button data-mode="single">${tr('普通','Single')}</button>
        <button data-mode="zone">${tr('分区测光','Zones')}</button>
        <button data-mode="average">${tr('多点平均','Average')}</button>
      </div>
      <div id="meter-zone-controls" class="input-stepper" hidden>
        <button class="stepper-btn stepper-minus" id="zone-down" aria-label="${tr('降低一区','Lower zone')}">−</button>
        <select id="meter-zone" aria-label="${tr('目标分区','Target zone')}"></select>
        <button class="stepper-btn stepper-plus" id="zone-up" aria-label="${tr('提高一区','Raise zone')}">+</button>
      </div>
      <div id="meter-points" hidden>
        <div id="meter-samples"></div>
        <button id="meter-clear" class="link">${tr('清空','Clear')}</button>
      </div>
      <p id="meter-mode-help" class="help"></p>`;
    const select=$('meter-zone'), summary=$('meter-mode-summary'), help=$('meter-mode-help');
    const samples=$('meter-samples'), clear=$('meter-clear'), add=$('meter-sample');
    const buttons=[...$('meter-modes').children];
    const names=tr(
        ['纯黑','近黑','深暗部','暗部有纹理','暗中间调','中灰','亮中间调','亮部有纹理','明亮高光','近白','纯白'],
        ['Black','Near black','Deep shadows','Textured shadows','Dark midtones','Middle gray',
         'Light midtones','Textured highlights','Highlights','Near white','White']);
    populate(select,zones.map((label,i)=>[String(i),label+' · '+names[i]]),'5');
    let mode='single';
    const points=[];

    function redrawPoints() {
        samples.replaceChildren();
        points.forEach(({ev,dim},i)=>{
            const label=(dim?'! ':'')+ev.toFixed(1);
            const remove=action(label+' ×',()=>{
                points.splice(i,1);
                redrawPoints();
                refresh();
            });
            remove.setAttribute('aria-label',tr('移除第 '+(i+1)+' 点','Remove sample '+(i+1))+' · EV '+label);
            samples.append(remove);
        });
    }
    function clearPoints() {
        points.length=0;
        redrawPoints();
    }
    clear.onclick=()=>{ clearPoints(); refresh(); };
    for (const button of buttons) button.onclick=()=>{
        mode=button.dataset.mode;
        refresh();
    };
    for (const [id,delta] of [['zone-down',-1],['zone-up',1]]) $(id).onclick=()=>{
        select.value=String(Number(select.value)+delta);
        refresh();
    };
    function capture(ev,dim) {
        if (mode!=='average' || !Number.isFinite(ev) || points.length>=maxPoints) return false;
        points.push({ev,dim});
        redrawPoints();
        samples.scrollLeft=samples.scrollWidth;
        return true;
    }
    function reset() {
        mode='single';
        select.value='5';
        clearPoints();
        panel.open=false;
    }
    function render(ev,locked,spot) {
        const averaging=mode==='average', placing=mode==='zone';
        if (!locked) select.value='5';
        const zone=placing ? Number(select.value) : 5;
        const count=points.length;
        const stats=averaging ? meterAverage(points.map(p=>p.ev)) : null;
        for (const button of buttons) {
            const active=mode===button.dataset.mode;
            button.classList.toggle('active',active);
            button.setAttribute('aria-pressed',String(active));
        }
        $('meter-zone-controls').hidden=!placing;
        select.disabled=!locked;
        $('zone-down').disabled=!locked || zone===0;
        $('zone-up').disabled=!locked || zone===10;
        $('meter-lock').hidden=averaging;
        add.hidden=!averaging;
        add.disabled=ev===null || count>=maxPoints;
        $('meter-points').hidden=!averaging;
        clear.disabled=!count;
        let note='';
        if (placing) {
            const placement='Zone '+zones[zone]+' · '+(zone>5?'+':zone<5?'−':'')+Math.abs(zone-5)+' EV';
            summary.textContent=locked ? placement : tr('分区 · 请锁定','Zones · lock first');
            help.textContent=locked ? tr('以 V 区为中灰，每区相差一档。','Zone V is middle gray. Each zone is one stop.') :
                !$('meter-mode-auto').hidden ? tr('让目标尽量占满画面，锁定后选择分区。','Fill the frame with the subject, then lock.') :
                spot ? tr('对准目标并锁定，再选择分区。','Aim at the subject, lock, then select a zone.') :
                tr('建议用点测光。对准目标并锁定后选择分区。','Spot preferred. Aim, lock, then select a zone.');
            if (locked) note=placement;
        } else if (averaging) {
            const average=stats ? tr(count+' 点均值 ',count+' avg ')+'EV '+stats.mean.toFixed(1) : '';
            const span=stats ? tr('跨度 ','Range ')+stats.span.toFixed(1)+' EV' : '';
            summary.textContent=count>=2 ? average+' · '+span : count===1 ?
                tr('已采 1 点 · 请再采一点','1 sample · add another') : tr('多点 · 未采样','Average · no samples');
            help.textContent=count<2 ? tr('依次对准不同位置采样，至少两点。','Sample at least two areas.') :
                tr('按平均值计算，点数值移除该点。','Tap a reading to remove it.');
            if (count===maxPoints) help.textContent=tr('已满 8 点，点数值移除后可再采样。','8 samples. Tap one to remove it before adding more.');
            if (count>=2) note=summary.textContent;
        } else {
            summary.textContent=tr('分区 · 多点','Zones · Average');
            help.textContent=tr('按当前读数计算，可锁定后重新构图。','Use the current reading. Lock to recompose.');
        }
        return {
            ev:stats?.mean ?? ev, zone, note, single:mode==='single',
            ready:averaging ? count>=2 : !placing || locked,
            dim:averaging && points.some(p=>p.dim),
            pointCount:averaging ? count : 0
        };
    }
    return {render,capture,reset,clearPoints};
}
