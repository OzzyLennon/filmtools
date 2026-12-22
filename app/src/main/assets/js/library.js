import { $, tr, node, row, action, write, read, populate, openDialog, uid, round } from './common.js';
import { compensate } from './reciprocity.js';
import { validFilm } from './records.js';
import { grade } from './optics.js';
import { saveFile, openJson } from './files.js';

export const grades = () => ({
    A: tr('厂商数据','Manufacturer'), B:tr('厂商数据换算','Derived from data sheet'),
    C:tr('试拍参考','Field estimate'), D:tr('待核验','Unverified'), U:tr('自定义','Custom')
});

function basis(film) {
    const first = grade(film);
    if (!film.estimateAfter) return first+' · '+grades()[first];
    const later = grade(film,{indicated:Infinity});
    return first+'/'+later+' · '+tr('分段','Mixed')+' > '+film.estimateAfter+' s '+grades()[later];
}

function curve(el, films) {
    const x = t => 35 + (Math.log10(t) + 1) * 67;
    const y = t => 160 - (Math.log10(t) + 1) * 24;
    const samples = Array.from({length:161},(_,i)=>10 ** (i/40-1));
    let body = '';
    for (let i=0;i<5;i++) {
        const a = x(10**(i-1));
        body += `<path d="M${a} 10v150" stroke="currentColor" opacity=".2"/>
            <text x="${a}" y="176" text-anchor="middle">${10**(i-1)}</text>`;
    }
    for (const t of [1,100,10000]) body += `<text x="32" y="${y(t)+4}" text-anchor="end">${t}</text>
        <path d="M35 ${y(t)}h268" stroke="currentColor" opacity=".25"/>`;
    body += '<path d="M35 160L303 64" stroke="currentColor" stroke-dasharray="4 4"/>';
    films.forEach((f,i) => {
        const points = samples.map(t => [t,compensate(t,f)?.seconds]).filter(([,v])=>v && v<=1e5);
        if (points.length) body += `<polyline fill="none" stroke="${i?'#309d9a':'var(--accent-primary)'}" stroke-width="2.5"
            points="${points.map(([t,v])=>x(t)+','+y(v)).join(' ')}"/>`;
    });
    el.innerHTML = `<svg class="plot" viewBox="0 0 324 184">${body}</svg>`;
    el.append(node('small',tr('横轴测光秒数 · 纵轴校正秒数 · 双对数刻度','Metered vs corrected seconds · log scales')));
    films.forEach((f,i) => {
        const key = node('p','━  '+f.name);
        key.style.color = i ? '#309d9a' : 'var(--accent-primary)';
        el.append(key);
    });
}

function heading(root, title) {
    root.replaceChildren();
    const header = node('div',null,'spread');
    header.append(node('h2',title), action('×',()=>root.close()));
    root.append(header);
    const content = node('div',null,'stack');
    root.append(content);
    return content;
}

export function library(app, changed) {
    const select = $('film-select');
    const custom = () => read('customFilms', []);
    const films = () => [...app.films, ...custom()];
    const favorites = () => read('favorites',[]);
    const selected = () => films().find(f=>f.id === select.value);
    const label = f => f.id === 'custom' ? tr('自定义 P 值','Custom exponent') : f.name;
    function refresh(id = select.value) {
        populate(select,films().map(f=>[f.id,label(f)]),id || 'ilford_hp5_plus');
    }
    function update() {
        const f = selected();
        $('choose-film').textContent = label(f);
        $('favorite').hidden = f.id === 'custom';
        $('favorite').textContent = favorites().includes(f.id) ? '★' : '☆';
        $('favorite').setAttribute('aria-pressed',String(favorites().includes(f.id)));
        $('film-info').textContent = basis(f) + ' ⓘ';
        $('custom-factor-group').classList.toggle('hidden',f.id !== 'custom');
        $('delete-film-area').classList.toggle('hidden',!f.id.startsWith('custom_'));

    }
    function choose(id) {
        refresh(id);
        if (id !== 'custom') write('recent',[id,...read('recent',[]).filter(k=>k!==id)].slice(0,8));
        update();
        $('message-area').replaceChildren();
        changed();
        $('library').close();
    }
    $('favorite').onclick = () => {
        const ids = favorites(), id = select.value;
        write('favorites',ids.includes(id) ? ids.filter(k=>k!==id) : [id,...ids]);
        update();
    };
    $('choose-film').onclick = () => {
        const root = heading($('library'),tr('选择胶片','Choose film'));
        const search = node('input');
        search.type='search';
        search.placeholder = tr('搜索型号或品牌','Search film or brand');
        const filter = node('select');
        const list = films().filter(f=>f.id!=='custom');
        const brands = list.map(f=>f.id.startsWith('custom_') ? 'user' : f.name.split(' ')[0].replace(/^Fujifilm$/,'Fuji'));
        const groups = [...new Set(brands)].filter(x=>x!=='user').sort();
        populate(filter,[['all',tr('所有品牌','All brands')],['fav',tr('★ 收藏','★ Favorites')],
            ['recent',tr('最近使用','Recent')],['user',tr('我的胶片','My films')],...groups.map(k=>[k,k])]);
        const menu=node('div',null,'seg');
        for (const [id,text] of [['all',tr('全部','All')],['fav',tr('收藏','Favorites')],['recent',tr('最近','Recent')]]) {
            menu.append(action(text,()=>{filter.value=id;draw();},''));
        }
        const results=node('div');
        const buttons=node('div',null,'pair');
        buttons.append(action(tr('＋ P 值','＋ Exponent'),()=>choose('custom')), action(tr('＋ 数据曲线','＋ Curve'),()=>edit()));
        root.append(search,menu,filter,buttons,results);
        function draw() {
            const key=filter.value;
            const simplify = value=>value.toLowerCase().replace(/[\s_-]+/g,'');
            const query=simplify(search.value);
            [...menu.children].forEach((b,i)=>b.classList.toggle('active',['all','fav','recent'][i]===key));
            const ids=key==='fav'?favorites():read('recent',[]);
            const visible=list.filter((f,i)=>(key==='all' || (['fav','recent'].includes(key) ? ids.includes(f.id) : brands[i]===key))
                && simplify(f.name).includes(query));
            if (['fav','recent'].includes(key)) visible.sort((a,b)=>ids.indexOf(a.id)-ids.indexOf(b.id));
            else visible.sort((a,b)=>a.name.localeCompare(b.name));
            results.replaceChildren();
            for (const f of visible) {
                const b=action((favorites().includes(f.id)?'★  ':'')+f.name,()=>choose(f.id),'option');
                b.append(node('small',basis(f)));
                results.append(b);
            }
            if (!visible.length) results.append(node('p',tr('没有匹配的胶片','No matching films')));
        }
        filter.onchange=draw;
        search.oninput=draw;
        draw();
        openDialog('library');
    };
    function edit(existing, power = false) {
        $('library').close();
        const root = heading($('editor'),power ? tr('保存系数','Save exponent') : tr('自定义曲线','Custom curve'));
        const name=node('input');
        name.maxLength=100;
        name.placeholder=tr('胶片名称','Film name');
        const points=node('textarea');
        points.placeholder='1, 1\n10, 18\n30, 75\n60, 180';
        const status=node('p',null,'help');
        const plot=node('div');
        root.append(name);
        if (!power) {
            root.append(node('small',tr('每行输入测光秒数和校正秒数，以逗号分隔。至少两行，测光时间严格递增。','Enter metered, corrected seconds per line. At least two rows in ascending order.')),points,plot);
        }
        const render = () => {
            const table=points.value.trim().split(/\n/).map(r=>r.trim().split(/[,，\s]+/).map(Number));
            const f={name:name.value.trim(),id:existing?.id || 'custom_'+uid(),...(power ? {p:Number($('custom-factor').value)} : {points:table})};
            plot.replaceChildren();
            if (validFilm({...f,name:'preview'}) && !power) curve(plot,[{...f,name:f.name || 'Custom'},selected()]);
            return f;
        };
        const fill = f => {
            if (!validFilm(f) || !f.points) {status.textContent=tr('曲线文件无效','Invalid curve');return;}
            status.textContent='';
            name.value=f.name;
            points.value=f.points.map(p=>p.join(', ')).join('\n');
            render();
        };
        if (existing) fill(existing);
        points.oninput=render;
        if (!power) root.append(action(tr('从 JSON 导入曲线','Load curve from JSON'),()=>openJson(fill)));
        root.append(status,action(tr('保存并使用','Save and use'),()=>{
            const f=render();
            if (!validFilm(f) || films().some(v=>v.id!==f.id && v.name.toLowerCase()===f.name.toLowerCase())) {
                status.textContent=tr('请检查名称是否重复、系数或曲线数据是否有效','Check for duplicate names, invalid factors or curve data');
                return;
            }
            if (write('customFilms',[...custom().filter(v=>v.id!==f.id),f])) {
                $('editor').close();
                choose(f.id);
            }
        },'btn-primary'));
        openDialog('editor');
    }
    $('save-custom-btn').onclick=()=>edit(null,true);
    $('delete-film-btn').onclick=()=>{
        const id=select.value;
        if (!id.startsWith('custom_') || !confirm(tr('删除该自定义胶片？','Delete this custom film?'))) return;
        if (!write('customFilms',custom().filter(f=>f.id!==id))) return;
        for (const key of ['recent','favorites']) write(key,read(key,[]).filter(k=>k!==id));
        choose('ilford_hp5_plus');
    };
    function info() {
        const f=selected();
        const root=heading($('details'),label(f));
        const table=f.points || f.stops;
        const max=f.step?.through || table?.[table.length-1][0];
        const p=f.id==='custom'?Number($('custom-factor').value):f.p;
        root.append(row(tr('依据','Basis'),basis(f)),row(tr('数据来源','Source'),f.source || grades().U));
        if (max) root.append(row(tr('测光上限','Metered limit'),max+' s'));
        const minimum=f.minSeconds ?? (f.id.startsWith('custom_') && table?.[0][0]);
        if (minimum) root.append(row(tr('测光下限','Metered minimum'),round(minimum,6)+' s'));
        if (p) root.append(row('P',round(p,5)));
        if (f.step) root.append(row(f.step.from+' – '+max+' s','+'+f.step.stops+' EV'));
        if (f.estimateAfter) root.append(row('> '+f.estimateAfter+' s',f.estimateSource+' · '+tr('估算','Estimate')));
        if (f.ranges) root.append(node('p',tr('1 秒和 2 秒按厂家范围中点估算。','1 and 2 seconds use the midpoint of the suggested ranges.')));
        for (const key of [f.ref, f.estimateSource==='F8t'?'porp':null]) {
            const url=app.sources[key];
            if (typeof url === 'string') root.append(action(new URL(url).hostname+' ↗',()=>{
                if (window.Android?.viewSource) window.Android.viewSource(url);
                else window.open(url,'_blank','noopener');
            }));
        }
        if (f.id !== 'custom') {
            const compare=node('select'), graph=node('div');
            const others=films().filter(o=>o.id!==f.id && o.id!=='custom');
            populate(compare,[['',tr('对比其他胶片…','Compare with…')],...others.map(o=>[o.id,o.name])]);
            compare.onchange=()=>curve(graph,[f,others.find(o=>o.id===compare.value)].filter(Boolean));
            compare.onchange();
            root.append(compare,graph);
        }
        if (f.points && f.id.startsWith('custom_')) root.append(action(tr('编辑曲线','Edit curve'),()=>{$('details').close();edit(f);}),
            action(tr('导出曲线 JSON','Export curve JSON'),()=>saveFile('curve.json',f)));
        openDialog('details');
    }
    $('film-info').onclick=info;
    select.onchange=()=>choose(select.value);
    return { refresh, update, selected, info };
}
