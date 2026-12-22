import { $, tr, read, write, notify } from './common.js';
import { phaseAt } from './schedule.js';
import { formatTime, playBeep, triggerHaptic } from './utils.js';

const opts = () => read('timerOptions',{});
let active, ticking, repeat, lastEvent, deadline;
const native = () => !!window.Android?.startSchedule;

function clear() {
    clearInterval(ticking);
    clearInterval(repeat);
    repeat = ticking = active = lastEvent = null;
    localStorage.removeItem('runningPlan');
    window.Android?.keepScreenOn?.(false);
    $('timer-card').classList.add('hidden');
    $('timer-card').classList.remove('finished');
    $('shell').inert=false;
    window.Android?.setSystemUITheme?.(document.documentElement.dataset.theme);
    document.title='FilmTools';
}
function signal(duration) {
    if (active.sound) playBeep();
    if (active.vibrate) triggerHaptic(duration);
}
function render(remaining, total) {
    if (!total) return clear();
    if (!active) active=read('runningPlan',null);
    if (!active || active.total !== total) active={...opts(),total,stages:[{name:tr('曝光','Exposure'),ms:total,agitate:0}]};
    const card=$('timer-card');
    if (card.classList.contains('hidden')) {
        $('shell').inert=true;
        window.Android?.setSystemUITheme?.('timer');
        $('stop-hint').textContent=tr('长按一秒停止','Hold 1 s to stop');
        card.classList.remove('hidden','finished');
        card.classList.toggle('red',active.mode==='red');
        card.classList.toggle('mono',active.mode==='mono');
        window.Android?.keepScreenOn?.(true);
    }
    const {stage,index,left,agitate}=phaseAt(active.stages,remaining);
    const seconds=Math.ceil(left/1000);
    const display=remaining<=0 ? tr('完成','Done') : formatTime(left/1000,null,false);
    $('timer-stage').textContent=(active.stages.length>1 ? (index+1)+' / '+active.stages.length+'   ' : '')+stage.name;
    $('timer-event').textContent=agitate ? tr('现在搅动','Agitate now') :
        active.stages[index+1] ? tr('下一步 · ','Next · ')+active.stages[index+1].name : '';
    $('liquid-bg').style.height=100*left/stage.ms+'%';
    $('timer-display').textContent=display;
    $('timer-display').style.fontSize=display.length>5?'18vw':'24vw';
    document.title=display+' · FilmTools';
    if (!remaining && !card.classList.contains('finished')) {
        clearInterval(ticking);
        card.classList.add('finished');
        $('stop-hint').textContent=tr('点按结束','Tap to dismiss');
        if (!native()) signal(1000);
        if (active.repeat && !native()) repeat=setInterval(()=>signal(350),1500);
    } else if (remaining>0 && !native()) {
        const event=agitate?'agitate':active.cues && seconds<=10 ? seconds : '';
        const key=index+'-'+event;
        if (key!==lastEvent && (event || (index && !event && lastEvent?.split('-')[0]!==String(index)))) signal(130);
        lastEvent=key;
    }
}

export function startPlan(stages, red = false) {
    const total=stages.reduce((n,s)=>n+s.ms,0);
    if (!Number.isFinite(total) || total<1000 || total>360000000) return notify(tr('计时范围为 1 秒至 100 小时','Timer range is 1 s to 100 h'));
    const prefs=opts();
    const plan={...prefs,mode:red?'red':prefs.mode,stages,total};
    if (!write('runningPlan',plan)) return;
    active=plan;
    if (native()) {
        if (!window.Android.startSchedule(JSON.stringify(plan))) {
            clear();notify(tr('计时器启动失败','Timer unavailable'));
        }
    } else {
        deadline=Date.now()+total;
        render(total,total);
        ticking=setInterval(()=>render(Math.max(0,deadline-Date.now()),total),100);
    }
}

export function startTimer(seconds) {
    const delay=Number(opts().prepare);
    const stages=[{name:tr('曝光','Exposure'),ms:Math.round(seconds*1000),agitate:0}];
    if (delay) stages.unshift({name:tr('准备','Get ready'),ms:delay*1000,agitate:0});
    startPlan(stages);
}

export function connectTimer() {
    window.onTimerChanged=render;
    window.Android?.syncTimer?.();
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)window.Android?.syncTimer?.();});
    const stop=$('stop-timer-btn');
    let hold;
    const cancel=()=>{
        clearTimeout(hold);
        stop.classList.remove('pressed');
    };
    function end() {
        cancel();
        window.Android?.stopTimerService?.();
        clear();
    }
    stop.onpointerdown=e=>{
        if (!e.isPrimary || e.button!==0) return;
        if ($('timer-card').classList.contains('finished')) return end();
        stop.setPointerCapture(e.pointerId);
        stop.classList.add('pressed');
        hold=setTimeout(end,1000);
    };
    stop.onpointerup=stop.onpointercancel=stop.onlostpointercapture=cancel;
    stop.oncontextmenu=e=>e.preventDefault();
    stop.onclick=e=>{if (e.detail===0 && confirm(tr('停止计时？','Stop timer?'))) end();};
}
