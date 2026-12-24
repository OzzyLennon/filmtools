import { $, tr, read, write, round } from './common.js';
import { apertureStops, meterExposure, meterStop, referenceCalibration, shutterReference, shutterSeconds } from './optics.js';
import { exposureReadout, referenceText } from './utils.js';
import { exposureSettings } from './calculator.js';
import { exposure } from './reciprocity.js';
import { setupMeterModes } from './meter-modes.js';

export function setupMeter(app, lang, transfer, form) {
    const camera=window.Android;
    if (!camera?.startMeter) return;
    const open=$('open-meter'), dialog=$('light-meter');
    open.hidden=false;
    function target() {
        const reading=app.transfer;
        const changed=reading?.filmId && (reading.filmId!==form.filmSelect.value ||
            (reading.rollId || '')!==(app.linkedRoll?.id || ''));
        const prefix=changed ? tr('上次读数 ','Last ') : '';
        $('meter-target').textContent=reading ? prefix+'ISO '+reading.iso+' · f/'+round(Number(reading.aperture),2) : '';
        $('meter-origin').textContent=reading?.meterNote || '';
    }
    target();
    $('main-content').addEventListener('input',target);
    $('main-content').addEventListener('change',target);
    dialog.innerHTML=`
      <div class="spread meter-header">
        <h2 id="meter-title">${tr('相机测光','Camera meter')}</h2>
        <span id="meter-mode-auto" hidden>${tr('相机自动','Camera AE')}</span>
        <div class="seg" id="meter-regions">
          <button id="meter-center">${tr('中央重点','Center')}</button>
          <button id="meter-spot">${tr('点测光','Spot')}</button>
        </div>
        <button id="meter-close" aria-label="${tr('关闭','Close')}" autofocus>×</button>
      </div>
      <div id="meter-finder">
        <div id="meter-error" hidden><p role="alert"></p><button class="secondary">${tr('重试','Retry')}</button></div>
      </div>
      <div class="meter-panel">
       <div class="meter-controls">
        <div class="spread"><span id="meter-state" role="status"></span><small id="meter-ev"></small></div>
        <div class="spread"><output id="meter-result">—</output><button class="secondary" id="meter-lock"></button>
          <button id="meter-sample" class="secondary" hidden>${tr('＋ 采样','＋ Sample')}</button></div>
        <details id="meter-advanced"></details>
        <div class="spread">
          <small id="meter-film"></small><button class="link" id="meter-default" hidden></button>
          <select id="meter-solve" aria-label="${tr('计算','Solve for')}"><option value="time">${tr('算快门','Find shutter')}</option>
            <option value="aperture">${tr('算光圈','Find aperture')}</option></select>
        </div>
        <div class="pair meter-settings">
          <label>${tr('胶片 ISO','Film ISO')}<input id="meter-iso" inputmode="numeric" type="number" min="1" step="1" placeholder="${tr('请填写','Enter ISO')}"></label>
          <div>
            <label for="meter-f" id="meter-f-label">${tr('光圈 f/','Aperture f/')}</label>
            <label for="meter-t" id="meter-t-label" hidden>${tr('快门 (秒)','Shutter (s)')}</label>
            <div class="input-stepper">
              <button id="meter-minus" class="stepper-btn stepper-minus" aria-label="${tr('减小数值','Decrease value')}">−</button>
              <input id="meter-f" class="input" type="number" min="0" step="any" inputmode="decimal">
              <input id="meter-t" class="input" type="text" value="1/125" maxlength="16" hidden>
              <button id="meter-plus" class="stepper-btn stepper-plus" aria-label="${tr('增大数值','Increase value')}">+</button>
            </div>
          </div>
        </div>
        <details id="meter-adjust">
          <summary>${tr('曝光校准','Calibration')} <strong id="meter-bias"></strong></summary>
          <div class="inline"><input aria-label="${tr('曝光校准','Calibration')}" id="meter-offset" type="range" min="-3" max="3" step="0.1">
            <button id="meter-reset" class="link">${tr('归零','Reset')}</button></div>
          <p class="help">${tr('正值增加曝光。校准仅保存在本机。','Positive values add exposure. Saved on this device.')}</p>
          <div id="calibration-guide">
            <p class="help" id="calibration-hint"></p>
            <div id="calibration-fields" hidden>
              <label>${tr('参考快门（秒或分数）','Reference shutter (s or fraction)')}
                <input id="calibration-reference" type="text" maxlength="16" placeholder="1/60" autocomplete="off">
              </label>
              <output id="calibration-preview" aria-live="polite"></output>
              <button id="calibration-apply" class="secondary full" disabled>${tr('应用建议','Apply suggestion')}</button>
            </div>
          </div>
        </details>
        <div id="meter-preview">
          <div class="spread"><small id="meter-factors"></small><strong id="meter-corrected"></strong></div>
          <small id="meter-reference" hidden></small>
        </div>
       </div>
        <button class="btn-primary btn-full" id="meter-use"></button>
      </div>`;
    const finder=$('meter-finder'), error=$('meter-error'), lock=$('meter-lock'), use=$('meter-use');
    const iso=$('meter-iso'), aperture=$('meter-f'), time=$('meter-t'), solve=$('meter-solve'), offset=$('meter-offset');
    const preset=$('meter-default'), minus=$('meter-minus'), plus=$('meter-plus');
    const shutters=app.shutterStops;
    const status={
        opening:tr('正在打开相机…','Opening camera…'),
        seeking:tr('等待曝光稳定…','Waiting for exposure…'),
        paused:tr('测光已暂停','Paused'),
        reading:tr('实时测光','Live reading'),
        dim:tr('光线不足，请复核','Low light · verify'),
        denied:tr('未获得相机权限。可在系统设置中允许相机访问，或关闭后手动输入。','Camera permission denied. Allow it in system settings or close to enter a time manually.'),
        unsupported:tr('未找到后置相机，或相机未提供曝光参数。请手动输入。','No rear camera or missing exposure data. Enter the time manually.'),
        unavailable:tr('相机暂不可用，请关闭其他占用相机的应用后重试。','Camera unavailable. Close other camera apps and retry.')
    };
    let id=0, spot=false, locked=false, ev=null, state='opening', result=null;
    let settings, defaultIso, apertures, canCalculate=false, meterNote='';
    const modes=setupMeterModes(render);
    const reference=$('calibration-reference'), apply=$('calibration-apply');
    const signed=value=>(value>0?'+':'')+value.toFixed(1)+' EV';
    let suggested=null;
    function calibration(eligible,filmIso,fixed,possible) {
        const ready=eligible && locked && !!possible;
        $('calibration-fields').hidden=!ready;
        const hint=!eligible ? tr('辅助校准请切回普通测光，选择「算快门」。','For assisted calibration, use Single and Find shutter.') :
            !ready ? tr('对准均匀表面，核对 ISO 和光圈后锁定有效读数。','Aim at a uniform surface, check ISO and aperture, then lock a valid reading.') :
            tr('用相同 ISO 和光圈比对，参考值不含滤镜或皮腔补偿。','Match ISO and aperture. Exclude ND and bellows corrections.');
        if ($('calibration-hint').textContent!==hint) $('calibration-hint').textContent=hint;
        if (!ready && !reference.value && !suggested) return;
        if (!ready) reference.value='';
        suggested=ready && reference.value.trim() ? referenceCalibration(ev,filmIso,fixed,shutterSeconds(reference.value)) : null;
        const same=suggested?.correction===Number(offset.value);
        apply.disabled=!suggested || suggested.outside || same;
        apply.textContent=same ? tr('已是当前校准值','Already applied') : tr('应用建议','Apply suggestion');
        $('calibration-preview').textContent=!reference.value.trim() ? '' :
            !suggested ? tr('请填正数或分数，如 1/60','Enter a positive time, e.g. 1/60') :
            suggested.outside ? tr('超出 ±3 EV，请核对读数、ISO 和光圈','Outside ±3 EV. Check reading, ISO and aperture.') :
            (same ? '' : exposureReadout(result.seconds,lang)+' → ')+exposureReadout(suggested.seconds,lang)+' · '+signed(suggested.correction);
    }
    const bias=read('meterCalibration',0);
    offset.value=Number.isFinite(bias) && Math.abs(bias)<=3 ? bias : 0;
    function setFixed(value) {
        if (value===null) return;
        if (solve.value==='time') aperture.value=String(Number(value.toPrecision(8)));
        else time.value=value<1 && Number.isInteger(1/value) ? '1/'+1/value : String(Number(value.toPrecision(8)));
    }
    function preview(t) {
        const {film,nd,focal,extension,error}=settings;
        const corrected=t && !error ? exposure(film,t,nd,focal,extension) : null;
        const issue=error || (t && !corrected ? 'errorOutOfRange' : null);
        const factors=[];
        if (nd>1) factors.push('ND +'+round(Math.log2(nd))+' EV');
        if (extension>focal) factors.push(lang.bellowsFactor+' +'+round(2*Math.log2(extension/focal))+' EV');
        if (corrected?.stops>0) factors.push(tr('倒易律','Reciprocity'));
        const hint=issue ? lang[issue].title || lang[issue] : tr('读数仅供参考，请核对胶片 ISO','Estimate only · check film ISO');
        $('meter-factors').textContent=factors.join(' · ') || hint;
        const label=corrected?.estimated ? tr('估算 ','Est. ') : tr('补偿后 ','Adjusted ');
        $('meter-corrected').textContent=!factors.length ? '' : issue ? hint :
            corrected ? label+exposureReadout(corrected.seconds,lang) : '';
        const reference=solve.value==='time' && corrected && shutterReference(shutters,corrected.seconds);
        $('meter-reference').hidden=!reference;
        $('meter-reference').textContent=reference ? tr('常用快门 ','Nearest shutter ')+referenceText(reference,lang) : '';
        $('meter-factors').parentElement.hidden=!!reference && !factors.length;
        canCalculate=!!corrected;
        use.textContent=issue ? tr('仅带入测光时间 →','Use reading only →') : tr('带入并计算 →','Use and calculate →');
    }
    function render() {
        const forTime=solve.value==='time';
        time.hidden=$('meter-t-label').hidden=forTime;
        aperture.hidden=$('meter-f-label').hidden=!forTime;
        const correction=Number(offset.value);
        $('meter-bias').textContent=signed(correction);
        const fixed=forTime ? Number(aperture.value) : shutterSeconds(time.value);
        const stops=forTime ? apertures : shutters;
        minus.disabled=meterStop(stops,fixed,-1)===null;
        plus.disabled=meterStop(stops,fixed,1)===null;
        const filmIso=Number(iso.value);
        preset.hidden=!defaultIso || filmIso===defaultIso;
        const reading=modes.render(ev,locked,spot);
        meterNote=reading.note;
        result=Number.isSafeInteger(filmIso) ? meterExposure(reading.ev,filmIso,solve.value,fixed,correction,reading.zone) : null;
        const source=reading.pointCount && !locked ? tr('当前 ','Live ') : '';
        $('meter-ev').textContent=ev===null ? '' : source+'EV100 '+ev.toFixed(1);
        $('meter-state').textContent=!error.hidden ? tr('未取得读数','No reading') :
            reading.dim ? tr('含暗光采样，请复核','Low-light sample · verify') :
            locked ? tr('已锁定','Locked')+(state==='dim'?' · '+status.dim:'') :
            reading.pointCount>=2 && state!=='dim' ? tr('按平均值曝光','Average exposure') : status[state];
        const possible=result && result.aperture>=0.5 && result.aperture<=512 && result.seconds>=1e-6 && result.seconds<=360000;
        calibration(forTime && reading.single,filmIso,fixed,possible);
        $('meter-result').textContent=possible ? (forTime ? exposureReadout(result.seconds,lang) : 'f/'+round(result.aperture,2))
            : reading.ev===null ? '—' : !iso.value ? tr('请填写 ISO','Enter ISO') : result ? tr('超出范围','Out of range') : tr('检查参数','Check values');
        preview(possible ? result.seconds : null);
        lock.disabled=ev===null;
        lock.textContent=locked ? tr('解锁','Unlock') : tr('锁定','Lock');
        lock.setAttribute('aria-pressed',String(locked));
        use.disabled=!possible || !reading.ready;
        for (const key of ['center','spot']) {
            const button=$('meter-'+key);
            button.disabled=locked || reading.pointCount>0 || state==='opening' || !error.hidden;
            button.setAttribute('aria-pressed',String(spot===(key==='spot')));
        }
    }
    function position() {
        if (!dialog.open || !error.hidden) return;
        const box=finder.getBoundingClientRect();
        const x=Math.max(0,box.left/innerWidth), y=Math.max(0,box.top/innerHeight);
        camera.positionMeter(id,x,y,Math.min(1-x,box.width/innerWidth),Math.min(1-y,box.height/innerHeight),spot);
    }
    if (window.ResizeObserver) new ResizeObserver(position).observe(finder);
    window.addEventListener('resize',position);
    function start() {
        id++;
        modes.reset();
        locked=false;
        ev=null;
        state='opening';
        error.hidden=true;
        render();
        camera.startMeter(id);
        position();
    }
    window.onMeterEvent=(session,kind,value)=>{
        if (!dialog.open || session!==id) return;
        if (kind==='regions' || kind==='auto') {
            if ($('meter-regions').hidden!==(kind==='auto')) modes.clearPoints();
            $('meter-regions').hidden=kind==='auto';
            $('meter-mode-auto').hidden=kind!=='auto';
            if (kind==='auto') spot=false;
            if (locked) return;
            kind='seeking';
        }
        if (!Object.prototype.hasOwnProperty.call(status,kind)) return;
        if (locked && ['reading','dim','seeking'].includes(kind)) return;
        if (['denied','unsupported','unavailable'].includes(kind)) {
            modes.reset();
            locked=false;
            error.hidden=false;
            error.querySelector('p').textContent=status[kind];
        }
        if (kind==='paused' || kind==='opening') {
            locked=false;
            modes.reset();
        }
        if (kind==='opening') { error.hidden=true; position(); }
        state=kind;
        ev=['reading','dim'].includes(kind) && Number.isFinite(value) ? value : null;
        render();
    };
    open.onclick=()=>{
        const filmId=form.filmSelect.value;
        settings=exposureSettings(form,app);
        apertures=apertureStops(Number($('increment').value));
        const roll=app.linkedRoll;
        defaultIso=roll?.iso ?? app.films.find(f=>f.id===filmId)?.meterIso;
        $('meter-film').textContent=(roll ? roll.name+' · ' : '')+$('choose-film').textContent;
        preset.textContent=defaultIso ? tr('恢复 ','Reset ')+defaultIso : '';
        iso.value=roll ? roll.iso : app.transfer?.filmId===filmId && !app.transfer.rollId && filmId!=='custom' ? app.transfer.iso : defaultIso ?? '';
        aperture.value=app.transfer?.aperture || $('to-f').value || '8';
        solve.value='time';
        spot=false;
        $('meter-adjust').open=false;
        dialog.showModal();
        dialog.querySelector('.meter-panel').scrollTop=0;
        dialog.querySelector('.meter-controls').scrollTop=0;
        camera.setSystemUITheme?.('timer');
        start();
    };
    dialog.onclose=()=>{
        modes.reset();
        camera.stopMeter(id);
        camera.setSystemUITheme?.(document.documentElement.dataset.theme);
    };
    window.addEventListener('pagehide',()=>{ if (dialog.open) camera.stopMeter(id); });
    $('meter-close').onclick=()=>dialog.close();
    error.querySelector('button').onclick=start;
    for (const key of ['center','spot']) $('meter-'+key).onclick=()=>{
        if (spot===(key==='spot')) return;
        modes.clearPoints();
        spot=key==='spot';
        state='seeking';
        ev=null;
        render();
        position();
    };
    lock.onclick=()=>{
        locked=!locked;
        if (!locked) { ev=null; state='seeking'; }
        render();
    };
    $('meter-sample').onclick=()=>{
        if (!modes.capture(ev,state==='dim')) return;
        locked=false;
        ev=null;
        state='seeking';
        render();
    };
    preset.onclick=()=>{ iso.value=defaultIso; reference.value=''; render(); };
    for (const [button,direction] of [[minus,-1],[plus,1]]) button.onclick=()=>{
        const forTime=solve.value==='time';
        setFixed(meterStop(forTime ? apertures : shutters,forTime ? Number(aperture.value) : shutterSeconds(time.value),direction));
        reference.value='';
        render();
    };
    solve.oninput=()=>{
        if (!result || use.disabled) return;
        setFixed(solve.value==='time' ? meterStop(apertures,result.aperture) : meterStop(shutters,result.seconds));
    };
    dialog.oninput=e=>{
        if (e.target===iso || e.target===aperture) reference.value='';
        render();
    };
    offset.onchange=()=>write('meterCalibration',Number(offset.value));
    apply.onclick=()=>{
        if (apply.disabled || !suggested) return;
        offset.value=suggested.correction;
        offset.onchange();
        render();
    };
    $('meter-reset').onclick=()=>{ offset.value='0'; reference.value=''; offset.onchange(); render(); };
    use.onclick=()=>{
        if (use.disabled || !result) return;
        dialog.close();
        transfer(result.seconds,iso.value,String(Number(result.aperture.toPrecision(8))),form.filmSelect.value,meterNote);
        if (canCalculate) form.calculateBtn.click();
    };
}
