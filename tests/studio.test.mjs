import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { apertureStops, depthOfField, equivalent, filterFactor, focusRange, grade, largeFormat, meterAverage, meterExposure, meterStop, referenceCalibration, shutterInput, shutterReference, shutterSeconds } from '../app/src/main/assets/js/optics.js';
import { compensate, exposure } from '../app/src/main/assets/js/reciprocity.js';
import { csv, validBackup, validFilm, validPlan, validRoll } from '../app/src/main/assets/js/records.js';
import { clockSeconds, phaseAt } from '../app/src/main/assets/js/schedule.js';

const db = JSON.parse(readFileSync(new URL('../app/src/main/assets/app_data.json', import.meta.url))).appData;
const film = id => db.films.find(f=>f.id===id);
const close = (x,y) => assert.ok(Math.abs(x-y)<1e-7, x+' != '+y);
const stages = [{name:'Develop',ms:4000,agitate:2},{name:'Stop',ms:2000,agitate:0}];

test('calibration compares the reference with uncorrected EV and rounds only the bias', () => {
    const ev=Math.log2(8000);
    const compare=seconds=>referenceCalibration(ev,100,8,seconds);
    const suggestion=compare(1/60);
    assert.equal(suggestion.correction,1.1);
    close(suggestion.seconds,meterExposure(ev,100,'time',8,1.1).seconds);
    assert.equal(compare(1/250).correction,-1);
    assert.equal(compare(1/125).correction,0);
    assert.equal(compare(8/125).correction,3);
    assert.equal(compare(1/1000).correction,-3);
    for (const t of [9/125,1/1100]) assert.ok(compare(t).outside);
    for (const t of [-1,0,NaN,Infinity]) assert.equal(compare(t),null);
    assert.equal(referenceCalibration(ev,100.5,8,1/60),null);
    assert.equal(referenceCalibration(null,100,8,1/60),null);
});

test('equivalence, filter units and optical order', () => {
    assert.equal(shutterSeconds(' 1 / 125 '),0.008);
    for (const s of ['0','1/0','2/3/4','1s','-1']) assert.ok(Number.isNaN(shutterSeconds(s)));
    const seconds=equivalent(shutterSeconds('1/64'),1600,4,100,8);
    assert.equal(seconds,1);
    assert.equal(equivalent(2,0,2,100,4),null);
    const stack=filterFactor('density',1)*filterFactor('stops',2)*filterFactor('factor',2);
    assert.equal(stack,80);
    assert.equal(filterFactor('factor',0.5),null);
    assert.equal(exposure({p:1.3},seconds,stack,100,200).seconds,320**1.3);
});

test('meter presets use explicit exposure indices, never film or product numbers', () => {
    assert.equal(film('ilford_hp5_plus').meterIso,400);
    assert.equal(film('ilford_fp4_plus').meterIso,125);
    assert.equal(film('kodak_vision3_250d').meterIso,250);
    for (const id of ['custom','efke_ir_820_aura','efke_25_50_100','fuji_supreria_200_400'])
        assert.equal(film(id).meterIso,undefined);
    for (const f of db.films.filter(f=>f.meterIso!==undefined))
        assert.ok(Number.isSafeInteger(f.meterIso) && f.meterIso>0);
});

test('meter steps follow aperture settings, preserve manual values outside the dial and compare stops in EV', () => {
    const stops=apertureStops(1);
    assert.equal(meterStop(stops,8,1),11);
    assert.equal(meterStop(stops,7.1,-1),5.6);
    assert.equal(meterStop(stops,1.7),1.8);
    assert.equal(meterStop(stops,64,1),null);
    assert.equal(meterStop(stops,90),90);
    assert.equal(meterStop(stops,NaN,1),null);
    assert.equal(meterStop(apertureStops(2),8,1),9.51);
    assert.equal(meterStop(apertureStops(3),8,-1),7.13);
    assert.equal(meterStop([1/60,1/30],1/41),1/30);
});

test('nearest usable shutter is chosen in EV and never replaces the recorded seconds', () => {
    const stops=[1/125,1/60,1/30,1/15,1/8,1/4,1/2,1];
    const slower=shutterReference(stops,1/64);
    assert.equal(slower.seconds,1/60);
    close(slower.ev,Math.log2(64/60));
    const faster=shutterReference(stops,1/50);
    assert.equal(faster.seconds,1/60);
    assert.ok(faster.ev<0);
    assert.equal(shutterReference(stops,0.9).seconds,1);
    for (const t of [0,NaN,1/250,1/60,1,20]) assert.equal(shutterReference(stops,t),null);
    assert.equal(shutterInput(1/64),'1/64');
    for (const t of [1/125,1/60,1/60+1e-14,Math.PI,1.23e-8]) assert.equal(shutterSeconds(shutterInput(t)),t);
});

test('zone placement is relative to V, with independent calibration and optical corrections', () => {
    const time=(zone,calibration=0)=>meterExposure(6,100,'time',8,calibration,zone)?.seconds;
    assert.equal(time(5),1);
    assert.equal(time(3),0.25);
    assert.equal(time(7),4);
    assert.equal(time(0,-3),1/256);
    assert.equal(time(10,3),256);
    assert.equal(meterExposure(6,100,'aperture',1,0,3).aperture,16);
    assert.equal(meterExposure(6,100,'aperture',1,0,7).aperture,4);
    close(exposure({p:1.3},time(3,1),4,100,200).seconds,8**1.3);
    for (const zone of [null,-1,2.5,11,NaN]) assert.equal(time(zone),undefined);
    assert.equal(time(3,4),undefined);
});

test('multiple readings average in EV, preserving precision and full contrast range', () => {
    assert.equal(meterAverage([]),null);
    assert.equal(meterAverage([10,NaN]),null);
    assert.equal(meterAverage([Infinity]),null);
    assert.deepEqual(meterAverage([0]),{mean:0,span:0});
    assert.deepEqual(meterAverage([-2,1,1,4]),{mean:1,span:6});
    const {mean,span}=meterAverage([8.012,12.066]);
    close(mean,10.039);
    close(span,4.054);
    close(meterExposure(mean,100,'time',8).seconds,64/2**10.039);
});

test('camera EV maps to film ISO, aperture and shutter before optical corrections', () => {
    const base=meterExposure(12,100,'time',8);
    assert.equal(base.seconds,1/64);
    assert.equal(meterExposure(12,400,'time',8).seconds,1/256);
    assert.equal(meterExposure(12,100,'time',8,1).seconds,1/32);
    assert.equal(meterExposure(12,100,'aperture',1/32,1).aperture,8);
    const ev=9.45;
    const t=meterExposure(ev,160,'time',5.6,-0.3).seconds;
    close(meterExposure(ev,160,'aperture',t,-0.3).aperture,5.6);
    assert.equal(meterExposure(-1,100,'time',2).seconds,8);
    for (const bad of [null, NaN, Infinity]) assert.equal(meterExposure(bad,100,'time',8),null);
    assert.equal(meterExposure(0,0,'time',8),null);
    assert.equal(meterExposure(0,100,'aperture',0),null);
    assert.equal(meterExposure(12,100,'time',8,3.1),null);
});

test('near/far solver inverts depth of field, including infinity', () => {
    const result=focusRange(3,9,150,0.1);
    close(result.focus,4.5);
    const range=depthOfField(150,result.aperture,0.1,result.focus);
    close(range.near,3);
    close(range.far,9);
    const hyper=focusRange(3,Infinity,150,0.1);
    close(hyper.focus,6);
    const wide=depthOfField(150,hyper.aperture,0.1,hyper.focus);
    close(wide.near,3);
    assert.equal(wide.far,Infinity);
    assert.equal(focusRange(9,3,150,0.1),null);
    assert.equal(depthOfField(100,1,0.03,0.1),null);
});

test('image circle contains outer corners after one-axis movements', () => {
    const lf=largeFormat(120,96,150,300,16,210);
    close(lf.magnification,1);
    close(lf.effective,32);
    close(lf.stops,2);
    close(Math.hypot(60,48+lf.rise),105);
    close(Math.hypot(60+lf.shift,48),105);
    assert.equal(largeFormat(120,96,150,150,16,100).shift,null);
    assert.equal(largeFormat(120,96,150,120,16,210),null);
    close(largeFormat(36,24,50,50,1,60).equivalent,50);
});

test('source grading follows indicated time, interpolation and manufacturer ranges', () => {
    for (const stock of db.films) if(stock.ref) assert.ok(db.sources[stock.ref]?.startsWith('https://'),stock.id);
    const actual=(id,t,nd=1)=>grade(film(id),exposure(film(id),t,nd));
    assert.equal(actual('kodak_portra_400',1),'A');
    assert.equal(actual('kodak_portra_400',1,2),'C');
    assert.equal(actual('kodak_ektar_100',3),'D');
    assert.equal(actual('rollei_ir_400',2),'B');
    assert.equal(actual('rollei_ir_400',4),'A');
    assert.equal(actual('rollei_ir_400',6),'B');
    assert.equal(actual('shanghai_gp3_100',8),'C');
    assert.equal(compensate(30,film('shanghai_gp3_100')).seconds,167);
    assert.equal(compensate(31,film('shanghai_gp3_100')),null);
});

test('distinct emulsions use the right table, color filter and upper limit', () => {
    const check=(id,t,ev,filter)=>{
        const result=compensate(t,film(id));
        close(result.seconds,t*2**ev);
        assert.equal(result.filter,filter);
    };
    check('fuji_provia_400x',120,0.5,'2.5R');
    check('fuji_provia_400f',120,1,'7.5G');
    check('fuji_64t',256,0.5);
    check('fuji_fp100c',1,4/3,'20Y');
    check('fuji_astia_100f',480,2/3,'5B');
    check('fuji_superia_xtra_400',64,1);
    check('kodak_t400_cn',120,0);
    assert.equal(compensate(121,film('kodak_t400_cn')),null);
    assert.equal(compensate(241,film('fuji_provia_400f')),null);
    assert.equal(compensate(1.1,film('fuji_fp100c')),null);
});

test('custom curves never extrapolate or allow ambiguous input', () => {
    const f={name:'Sheet',id:'custom_1',points:[[2,4],[8,36]]};
    assert.ok(validFilm(f));
    assert.equal(grade(f),'U');
    close(compensate(4,f).seconds,12);
    assert.equal(compensate(1,f),null);
    assert.equal(compensate(9,f),null);
    for (const points of [[[1,1]],[[1,2],[1,3]],[[1,5],[2,3]],[[1,1],[2,1]],[[1,2],['2',3]]])
        assert.ok(!validFilm({...f,points}));
    assert.ok(!validFilm({...f,p:1.5}));
});

test('stages change at exact boundaries and cue only on the specified interval', () => {
    assert.equal(clockSeconds('02:30'),150);
    assert.equal(clockSeconds('4：30'),270);
    assert.equal(clockSeconds('４：３０'),270);
    assert.equal(clockSeconds('２７０'),270);
    assert.equal(clockSeconds('120'),120);
    for (const s of ['1:60','1:2','00:01:00','-5','４：６０','4：:30','4．30','4.30','4分30秒','1e2']) {
        assert.ok(Number.isNaN(clockSeconds(s)));
    }
    assert.ok(validPlan(stages));
    for (const stage of [{ms:1000,agitate:1},{ms:360000001,agitate:0},{ms:NaN,agitate:0}])
        assert.ok(!validPlan([{...stage,name:'Test'}]));
    assert.equal(phaseAt(stages,6000).agitate,false);
    assert.equal(phaseAt(stages,4000).agitate,true);
    assert.equal(phaseAt(stages,2001).index,0);
    assert.deepEqual(phaseAt(stages,2000),{index:1,left:2000,stage:stages[1],agitate:false});
    assert.equal(phaseAt(stages,0).left,0);
});

test('backup rejects incomplete, duplicate and invalid records', () => {
    const data={language:'zh',theme:'light',recent:[],favorites:[],rolls:[],stack:[],
        timerOptions:{},studioFields:{},filmToolkitState:{},customFilms:[{id:'custom_f',name:'Film',p:1.4}],
        recipes:[{id:'dev',name:'Developer',temperature:'20',stages}]};
    const backup={format:'FilmTools/3',data};
    assert.ok(validBackup(backup));
    assert.ok(!validBackup({...backup,format:'FilmTools/4'}));
    for (const bad of [{recipes:[...data.recipes,...data.recipes]},{rolls:[{}]},{customFilms:null},
        {other:1},{filmToolkitState:{flashMode:'invalid'}},{language:'invalid'}])
        assert.ok(!validBackup({...backup,data:{...data,...bad}}));
});

test('roll capacity is optional and accepts only positive whole frame counts', () => {
    const roll={name:'001',film:'HP5',camera:'A',lens:'B',frames:[]};
    assert.ok(validRoll(roll));
    assert.ok(validRoll({...roll,capacity:36}));
    const linked={...roll,presetId:'ilford_hp5_plus',iso:800};
    assert.ok(validRoll(linked));
    for (const iso of [0,-1,0.5,'400',undefined]) assert.ok(!validRoll({...linked,iso}));
    for (const presetId of [null,'','custom']) assert.ok(!validRoll({...linked,presetId}));
    for (const capacity of [0,-1,1.5,'12']) assert.ok(!validRoll({...roll,capacity}));
});

test('CSV escapes quotes, commas, newlines and formula-like notes', () => {
    const value=csv([{name:'A,"1"',camera:'C',frames:[{notes:'=A1\nnext',location:'北京',ev:'-0.5'}]}]);
    assert.ok(value.startsWith('\uFEFF'));
    assert.ok(value.includes('"A,""1"""'));
    assert.ok(value.includes('"-0.5"'));
    assert.ok(value.includes('"北京","\'=A1\nnext"'));
});
