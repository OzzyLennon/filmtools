import { $, tr, field, read, write, openDialog, action, node, row, notify, populate, uid, round } from './common.js';
import { csv } from './records.js';
import { saveFile } from './files.js';
import { shutterSeconds } from './optics.js';

function localTime() {
    const now=new Date();
    return new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

export function rollBook(app, filmName) {
    const all=()=>read('rolls',[]);
    const current=()=>all().find(r=>r.id===read('activeRoll',null)) || all()[0];
    const panel=$('panel-rolls');
    function commit(roll) {
        const others=all();
        const index=others.findIndex(r=>r.id===roll.id);
        if (index<0) others.unshift(roll);
        else others[index]=roll;
        if (!write('rolls',others)) return false;
        write('activeRoll',roll.id);
        draw();
        return true;
    }
    function editor(title, fields, values, submit) {
        const dialog=$('editor');
        dialog.innerHTML=`<form class="stack"><h2></h2>
            ${fields.map(([key,label,type])=>field(label,'edit-'+key,'',type || 'text','maxlength="240"')).join('')}
            <div class="pair"><button class="secondary" type="button">${tr('取消','Cancel')}</button>
            <button class="btn-primary" type="submit">${tr('保存','Save')}</button></div><p role="status"></p></form>`;
        dialog.querySelector('h2').textContent=title;
        for (const [key] of fields) $('edit-'+key).value=values[key]??'';
        dialog.querySelector('button').onclick=()=>dialog.close();
        dialog.querySelector('form').onsubmit=e=>{
            e.preventDefault();
            const data=Object.fromEntries(fields.map(([key])=>[key,$('edit-'+key).value.trim()]));
            const error=submit(data);
            if (error) dialog.querySelector('p').textContent=error;
        };
        openDialog('editor');
    }
    function rollEditor(roll, pending) {
        editor(roll?tr('编辑胶卷','Edit roll'):tr('新建胶卷','New roll'),
            [['name',tr('胶卷编号 / 名称','Roll no. / name')],['film',tr('胶片','Film')],['camera',tr('相机','Camera')],['lens',tr('镜头','Lens')],
             ['capacity',tr('总张数（选填）','Frame capacity (optional)'),'number']],
            roll || {film:filmName()},data=>{
                if (!data.name || !data.film || all().some(r=>r.name===data.name && r.id!==roll?.id))
                    return tr('请输入唯一卷号和胶片名称','Enter a unique name and film');
                const item={id:uid(),frames:[],...roll,...data};
                if (data.capacity) {
                    item.capacity=Number(data.capacity);
                    if (!Number.isSafeInteger(item.capacity) || item.capacity<1)
                        return tr('总张数请填正整数','Enter a positive whole frame count');
                } else delete item.capacity;
                if (!commit(item)) return tr('保存失败','Save failed');
                $('editor').close();
                if (pending) frameEditor(item,null,pending);
            });
    }
    function frameEditor(roll, frame, shot) {
        const initial=frame || {film:roll.film,lens:roll.lens,time:localTime(),...shot};
        editor(roll.name+' · #'+(frame?roll.frames.indexOf(frame)+1:roll.frames.length+1),
            [['film',tr('胶片','Film')],['lens',tr('镜头','Lens')],['iso','ISO'],['aperture',tr('光圈 f/','Aperture f/')],
             ['metered',tr('测光时间 s','Metered s')],['seconds',tr('实际曝光 · 秒或分数','Exposure · seconds or fraction')],
             ['ev',tr('总补偿 EV','Total correction EV')],['filters',tr('滤镜 / 皮腔','Filters / bellows')],
             ['time',tr('拍摄时间','Time'),'datetime-local'],['location',tr('地点（手填）','Place (manual)')],['notes',tr('备注','Notes')]],initial,data=>{
                if (!data.film || !data.time || (data.seconds && !(shutterSeconds(data.seconds)>0)))
                    return tr('请检查胶片、时间及快门','Check film, time and shutter');
                const updated={...roll,frames:[...roll.frames]};
                if (frame) updated.frames[roll.frames.indexOf(frame)]={...data,id:frame.id};
                else updated.frames.push({...data,id:uid()});
                if (!commit(updated)) return tr('保存失败','Save failed');
                $('editor').close();
                notify(tr('已保存到 ','Recorded in ')+roll.name);
            });
    }
    function draw() {
        const top=node('div',null,'spread');
        top.append(node('h1',tr('拍摄记录','Film log')),action(tr('＋ 新建胶卷','＋ New roll'),()=>rollEditor(), 'link'));
        panel.replaceChildren(top);
        const roll=current();
        if (!roll) {
            panel.append(node('p',tr('新建胶卷，或从曝光结果保存第一张。','Create a roll or save your first frame from Exposure.'),'card pad'));
            return;
        }
        const select=node('select');
        select.id='roll-select';
        populate(select,all().map(r=>[r.id,r.name+' · '+r.film]),roll.id);
        select.onchange=()=>{write('activeRoll',select.value);draw();};
        const card=node('section',null,'card pad stack');
        const edits=node('div',null,'pair');
        edits.append(action(tr('编辑胶卷','Edit roll'),()=>rollEditor(roll)), action(tr('删除胶卷','Delete roll'),()=>{
            if (!confirm(tr('删除整卷记录？此操作不可撤销。','Delete this roll and all its frames?'))) return;
            write('rolls',all().filter(r=>r.id!==roll.id));draw();
        }));
        const count=roll.frames.length;
        const meta=[roll.camera,roll.lens].filter(Boolean);
        if (roll.capacity) {
            const left=Math.max(0,roll.capacity-count);
            meta.push(tr(`剩余 ${left} / ${roll.capacity} 张`,`${left} of ${roll.capacity} left`));
        }
        card.append(select);
        if (meta.length) card.append(node('small',meta.join(' · ')));
        card.append(edits,action(tr('＋ 记录第 ','＋ Frame ')+(count+1)+tr(' 张',''),()=>frameEditor(roll),'btn-primary'));
        if (count) card.append(action(tr('沿用上一张参数','Use previous settings'),()=>{
            const {film,lens,iso,aperture,metered,seconds,ev,filters}=roll.frames[count-1];
            frameEditor(roll,null,{film,lens,iso,aperture,metered,seconds,ev,filters});
        }));
        card.append(action(tr('导出全部胶卷 CSV','Export all rolls · CSV'),()=>saveFile('FilmTools-rolls.csv',csv(all()))));
        panel.append(card);
        roll.frames.forEach((frame,i)=>{
            const item=node('details',null,'card pad');
            item.append(node('summary','#'+(i+1)+'   '+frame.time.replace('T',' ')+'   '+frame.seconds+ (frame.seconds?' s':'')),
                row(frame.film,frame.lens),row('ISO '+(frame.iso||'—'),'f/'+(frame.aperture||'—')),
                row((frame.metered||'—')+' s',(frame.ev||'—')+' EV'),node('p',frame.filters),node('p',frame.location),node('p',frame.notes),
                action(tr('编辑','Edit'),()=>frameEditor(roll,frame)),action(tr('删除','Delete'),()=>{
                    if (confirm(tr('删除后将重新编号，继续？','Delete frame and renumber?')))
                        commit({...roll,frames:roll.frames.filter(f=>f.id!==frame.id)});
                },'link'));
            panel.append(item);
        });
    }
    draw();
    return function record(exposure=app.lastExposure,offset='') {
        const result=app.lastExposure;
        const shot={...app.transfer,film:filmName(),metered:String(result.metered),seconds:String(Number(exposure.seconds.toPrecision(8))),
            ev:String(round(Math.log2(exposure.seconds/result.metered),3)),
            notes:offset ? tr('包围曝光 ','Bracket ')+offset+' EV' : '',
            filters:'ND ×'+round(result.nd,3)+' · '+tr('皮腔','Bellows')+' ×'+round(result.bellows,3)};
        const roll=current();
        if (!roll) rollEditor(null,shot);
        else if (roll.film!==shot.film && !confirm(tr('当前胶卷型号不同，仍保存到 ','Different stock. Save to ')+roll.name+'?')) rollEditor(null,shot);
        else frameEditor(roll,null,shot);
    };
}
