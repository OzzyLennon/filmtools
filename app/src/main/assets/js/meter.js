import { $, tr, read, write, round } from './common.js';
import { meterExposure, shutterSeconds } from './optics.js';
import { exposureReadout } from './utils.js';

export function setupMeter(app, lang, transfer) {
    const camera=window.Android;
    if (!camera?.startMeter) return;
    const open=$('open-meter'), dialog=$('light-meter');
    open.hidden=false;
    function target() {
        $('meter-target').textContent=app.transfer ? 'ISO '+app.transfer.iso+' · f/'+round(Number(app.transfer.aperture),2) : '';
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
      <div class="meter-controls">
        <div class="spread"><span id="meter-state" role="status"></span><small id="meter-ev"></small></div>
        <div class="spread"><output id="meter-result">—</output><button class="secondary" id="meter-lock"></button></div>
        <small id="meter-film"></small>
        <div class="triple">
          <label>${tr('胶片 ISO','Film ISO')}<input id="meter-iso" inputmode="numeric" type="number" min="1" step="1"></label>
          <label id="meter-f-label">${tr('光圈 f/','Aperture f/')}<input id="meter-f" type="number" min="0" step="any" inputmode="decimal"></label>
          <label id="meter-t-label" hidden>${tr('快门 (秒)','Shutter (s)')}<input id="meter-t" type="text" value="1/125" maxlength="16"></label>
          <label>${tr('计算','Solve for')}<select id="meter-solve"><option value="time">${tr('快门','Shutter')}</option>
            <option value="aperture">${tr('光圈','Aperture')}</option></select></label>
        </div>
        <details id="meter-adjust">
          <summary>${tr('曝光校准','Calibration')} <strong id="meter-bias"></strong></summary>
          <div class="inline"><input aria-label="${tr('曝光校准','Calibration')}" id="meter-offset" type="range" min="-3" max="3" step="0.1">
            <button id="meter-reset" class="link">${tr('归零','Reset')}</button></div>
          <p class="help">${tr('对准相同的均匀表面，锁定后与测光表对比。正值增加曝光，校准只在本机保存。','Lock on a uniform surface and compare with a reference meter. Positive values add exposure. Saved on this device.')}</p>
        </details>
        <p class="help">${tr('请核对胶片 ISO。读数仅供参考，未计入 ND、皮腔和倒易律。','Check film ISO. Estimate before ND, bellows and reciprocity corrections.')}</p>
        <button class="btn-primary btn-full" id="meter-use">${tr('带入曝光补偿页 →','Use in Exposure →')}</button>
      </div>`;
    const finder=$('meter-finder'), error=$('meter-error'), lock=$('meter-lock'), use=$('meter-use');
    const iso=$('meter-iso'), aperture=$('meter-f'), time=$('meter-t'), solve=$('meter-solve'), offset=$('meter-offset');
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
    const bias=read('meterCalibration',0);
    offset.value=Number.isFinite(bias) && Math.abs(bias)<=3 ? bias : 0;
    function render() {
        const forTime=solve.value==='time';
        $('meter-t-label').hidden=forTime;
        $('meter-f-label').hidden=!forTime;
        const correction=Number(offset.value);
        $('meter-bias').textContent=(correction>0?'+':'')+correction.toFixed(1)+' EV';
        const fixed=forTime ? Number(aperture.value) : shutterSeconds(time.value);
        const filmIso=Number(iso.value);
        result=Number.isSafeInteger(filmIso) ? meterExposure(ev,filmIso,solve.value,fixed,correction) : null;
        $('meter-ev').textContent=ev===null ? '' : 'EV₁₀₀ '+ev.toFixed(1);
        $('meter-state').textContent=!error.hidden ? tr('未取得读数','No reading') :
            locked ? tr('已锁定','Locked')+(state==='dim'?' · '+status.dim:'') : status[state];
        const possible=result && result.aperture>=0.5 && result.aperture<=512 && result.seconds>=1e-6 && result.seconds<=360000;
        const t=result?.seconds;
        const denominator=Math.round(1/t);
        const speed=t>0 && t<=0.1 && Math.abs(t*denominator-1)>1e-7
            ? '≈1/'+denominator+' s' : exposureReadout(t,lang);
        $('meter-result').textContent=possible ? (forTime ? speed : 'f/'+round(result.aperture,2))
            : ev===null ? '—' : result ? tr('超出范围','Out of range') : tr('检查参数','Check values');
        lock.disabled=ev===null;
        lock.textContent=locked ? tr('解锁','Unlock') : tr('锁定','Lock');
        lock.setAttribute('aria-pressed',String(locked));
        use.disabled=!possible;
        for (const key of ['center','spot']) {
            const button=$('meter-'+key);
            button.disabled=locked || state==='opening' || !error.hidden;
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
            $('meter-regions').hidden=kind==='auto';
            $('meter-mode-auto').hidden=kind!=='auto';
            if (kind==='auto') spot=false;
            if (locked) return;
            kind='seeking';
        }
        if (!Object.prototype.hasOwnProperty.call(status,kind)) return;
        if (locked && ['reading','dim','seeking'].includes(kind)) return;
        if (['denied','unsupported','unavailable'].includes(kind)) {
            locked=false;
            error.hidden=false;
            error.querySelector('p').textContent=status[kind];
        }
        if (kind==='paused' || kind==='opening') locked=false;
        if (kind==='opening') { error.hidden=true; position(); }
        state=kind;
        ev=['reading','dim'].includes(kind) && Number.isFinite(value) ? value : null;
        render();
    };
    open.onclick=()=>{
        $('meter-film').textContent=$('choose-film').textContent;
        iso.value=app.transfer?.iso || $('to-iso').value || '100';
        aperture.value=app.transfer?.aperture || $('to-f').value || '8';
        solve.value='time';
        spot=false;
        $('meter-adjust').open=false;
        dialog.showModal();
        dialog.querySelector('.meter-controls').scrollTop=0;
        camera.setSystemUITheme?.('timer');
        start();
    };
    dialog.onclose=()=>{
        camera.stopMeter(id);
        camera.setSystemUITheme?.(document.documentElement.dataset.theme);
    };
    window.addEventListener('pagehide',()=>{ if (dialog.open) camera.stopMeter(id); });
    $('meter-close').onclick=()=>dialog.close();
    error.querySelector('button').onclick=start;
    for (const key of ['center','spot']) $('meter-'+key).onclick=()=>{
        if (spot===(key==='spot')) return;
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
    dialog.oninput=render;
    offset.onchange=()=>write('meterCalibration',Number(offset.value));
    $('meter-reset').onclick=()=>{ offset.value='0'; offset.onchange(); render(); };
    use.onclick=()=>{
        if (use.disabled || !result) return;
        dialog.close();
        transfer(result.seconds,iso.value,String(Number(result.aperture.toPrecision(8))));
    };
}
