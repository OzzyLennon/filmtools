"""Run with Python + Playwright and its Chromium browser. No network or device required."""
import csv
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

assets = Path(__file__).resolve().parents[1] / 'app/src/main/assets'
origin = 'https://appassets.androidplatform.net/assets/'


def serve(route):
    path = assets / route.request.url.removeprefix(origin)
    mime = {'.json': 'application/json', '.js': 'application/javascript', '.html': 'text/html; charset=utf-8', '.css': 'text/css'}
    route.fulfill(body=path.read_bytes(), content_type=mime.get(path.suffix, 'font/woff2'))


def dial(page, name, label, value):
    selector = '#' + name + '-dial'
    page.locator(selector).get_by_text(label, exact=True).evaluate('el => el.click()')
    page.wait_for_function("""([selector,label]) => {
        const dial = document.querySelector(selector);
        const item = dial.querySelector('.active');
        const x = el => el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2;
        return item?.textContent === label && Math.abs(x(item) - x(dial)) < 1;
    }""", arg=[selector,label], timeout=3000)
    input_id = name + '-select' if name == 'shutter-speed' else name
    assert page.input_value('#' + input_id) == value


def check(page):
    page.wait_for_selector('#startup',state='hidden')
    assert page.inner_text('#tab-reciprocity')=='曝光补偿'
    assert page.input_value('#metered-time-sec') == '30'
    assert page.input_value('#flash-iso') == '100'
    dial(page, 'shutter-speed', '1/4 s', '0.25')
    assert page.input_value('#metered-time-sec') == '0.25'
    page.click('#tab-tools')
    assert '带入曝光补偿页' in page.inner_text('#transfer')
    page.click('#tab-dof')
    dial(page, 'dof-aperture', 'f/11', '11')
    dial(page, 'dof-aperture', 'f/8', '8')
    page.click('#tab-flash')
    dial(page, 'flash-iso', '400', '400')
    page.locator('#calc-distance').evaluate('el => el.click()')
    dial(page, 'flash-aperture', 'f/5.6', '5.6')
    page.click('#tab-reciprocity')
    page.fill('#metered-time-min', '1')
    page.fill('#metered-time-sec', '30')
    selections = {'nd-filter-select':'64', 'dof-format':'0.06', 'flash-modifier':'2', 'flash-power':'0.25'}
    for key, val in selections.items():
        page.locator('#' + key).evaluate(" (el,v) => {el.value=v;el.dispatchEvent(new Event('change'));}", val)
    page.click('#lang-switcher')
    page.wait_for_function("document.querySelector('#main-content')?.style.opacity==='1'")
    assert page.inner_text('#tab-reciprocity')=='Exposure'
    for key, val in selections.items():
        assert page.input_value('#' + key) == val
    # Softbox and silver umbrella have the same light loss but distinct identities.
    page.locator('#flash-modifier').evaluate("el => {el.selectedIndex=3;el.dispatchEvent(new Event('change'));}")
    page.click('#lang-switcher')
    page.wait_for_function("document.querySelector('#main-content')?.style.opacity==='1'")
    page.click('#lang-switcher')
    page.wait_for_function("document.querySelector('#main-content')?.style.opacity==='1'")
    assert page.locator('#flash-modifier').evaluate('el => el.selectedIndex') == 3
    page.wait_for_timeout(400)
    page.reload()
    page.wait_for_timeout(450)
    assert page.locator('#flash-modifier').evaluate('el => el.selectedIndex') == 3
    assert page.input_value('#metered-time-min') == '1'
    assert page.input_value('#metered-time-sec') == '30'
    assert page.input_value('#flash-iso') == '400'
    page.select_option('#film-select', 'fujifilm_acros_100_ii',force=True)
    page.fill('#metered-time-min', '0')
    page.fill('#metered-time-sec', '1')
    page.click('#calculate-btn')
    assert '1 min 4 sec' in page.inner_text('#animated-result')
    page.click('#start-timer-btn')
    page.wait_for_selector('#timer-card', state='visible')
    assert page.evaluate('window.lastStart') == 64000
    page.evaluate('window.onTimerChanged(0,0)')
    page.wait_for_selector('#timer-card', state='hidden')
    assert not page.evaluate('window.screenOn')
    page.select_option('#nd-filter-select', '1')
    page.fill('#metered-time-sec', '1.4')
    page.click('#calculate-btn')
    page.click('#start-timer-btn')
    assert page.evaluate('window.lastStart') == 1400
    page.evaluate('window.onTimerChanged(0,1400)')
    assert page.locator('#timer-card.finished').count() == 1
    page.evaluate('window.onTimerChanged(0,0)')
    page.wait_for_selector('#timer-card', state='hidden')
    page.fill('#metered-time-sec', '0.25')
    page.click('#calculate-btn')
    assert '1/4' in page.inner_text('#animated-result')
    assert not page.locator('#start-timer-btn').count()


def upgrade(page):
    page.set_default_timeout(5000)
    page.evaluate('localStorage.clear();sessionStorage.clear()')
    page.reload()
    ready = "typeof window.onTimerChanged==='function'"
    page.wait_for_function(ready)
    page.click('#choose-film')
    page.fill('#library input[type=search]', 'portra400')
    page.click('#library .option')
    assert 'A/C' in page.inner_text('#film-info')
    page.click('#favorite')
    page.click('#choose-film')
    page.locator('#library .seg button').nth(1).click()
    assert page.locator('#library .option').count() == 1
    page.locator('#library .pair button').last.click()
    page.fill('#editor input', 'Lab 100')
    page.fill('#editor textarea', '1,1\n10,20\n30,90')
    page.click('#editor .btn-primary')
    assert page.inner_text('#choose-film') == 'Lab 100'
    page.click('#film-info')
    page.select_option('#details select','ilford_hp5_plus')
    assert page.locator('#details polyline').count() == 2
    with page.expect_download() as exported:
        page.locator('#details button').last.click()
    curve=json.loads(exported.value.path().read_bytes())
    page.keyboard.press('Escape')
    page.click('#choose-film')
    page.locator('#library .pair button').last.click()
    curve['name']='Lab copy'
    with page.expect_file_chooser() as chooser:
        page.get_by_text('从 JSON 导入曲线',exact=True).click()
    chooser.value.set_files({'name':'curve.json','mimeType':'application/json','buffer':json.dumps(curve).encode()})
    page.wait_for_function("document.querySelector('#editor input').value==='Lab copy'")
    page.click('#editor .btn-primary')
    page.click('#open-equivalent')
    page.click('#transfer')
    assert page.locator('#compact-seconds').is_visible()
    assert page.inner_text('#compact-seconds')=='17.41'
    assert abs(float(page.input_value('#metered-time-sec'))-17.41496598639456)<1e-10
    page.click('#open-equivalent')
    page.fill('#from-iso','1600')
    page.fill('#from-time','1/64')
    page.fill('#from-f','4')
    page.click('#transfer')
    assert page.input_value('#metered-time-sec') == '1'
    page.click('#add-filter')
    page.select_option('#filter-stack select','density')
    page.click('#add-filter')
    page.fill('#filter-stack .filter:last-child input','0')
    page.click('#calculate-btn')
    assert '20' in page.inner_text('#animated-result')
    page.wait_for_timeout(500)
    assert page.locator('header').bounding_box()['y']==0
    page.click('#message-area .secondary')
    page.fill('#edit-name','Roll <01>')
    page.fill('#edit-camera','Field')
    page.fill('#edit-capacity','12')
    page.click('#editor [type=submit]')
    assert page.input_value('#edit-seconds') == '20'
    assert page.input_value('#edit-iso') == '100'
    assert page.inner_text('#editor h2').startswith('Roll <01>')
    page.fill('#edit-notes','北京, "test"')
    page.fill('#edit-location','Location 1')
    page.fill('#edit-time','2025-01-01T08:00')
    page.click('#editor [type=submit]')
    page.click('#tab-rolls')
    assert '剩余 11 / 12 张' in page.inner_text('#panel-rolls')
    page.get_by_text('沿用上一张参数',exact=True).click()
    assert page.input_value('#edit-seconds')=='20'
    assert page.input_value('#edit-iso')=='100'
    assert page.input_value('#edit-notes')==page.input_value('#edit-location')==''
    assert page.input_value('#edit-time')!='2025-01-01T08:00'
    page.click('#editor button[type=button]')
    page.click('#panel-rolls summary')
    with page.expect_download() as exported:
        page.locator('#panel-rolls button').filter(has_text='CSV').click()
    rows=list(csv.reader(exported.value.path().read_text(encoding='utf-8-sig').splitlines()))
    assert rows[1][0]=='Roll <01>' and rows[1][-1]=='北京, "test"'
    page.click('#tab-prefs')
    page.select_option('#increment','3')
    page.select_option('#prepare','3')
    page.click('#tab-tools')
    page.click('#tab-dof')
    page.fill('#dof-aperture','9.8')
    page.fill('#dof-focal-length','50')
    assert page.inner_text('#dof-aperture-dial .active')=='f/9.8'
    page.fill('#dof-distance','2.5')
    page.select_option('#dof-format','custom')
    page.fill('#custom-coc','0.03')
    page.click('#calculate-dof-btn')
    page.wait_for_selector('.focus-band')
    page.click('[data-tool=large]')
    page.fill('#lf-b','300')
    assert 'f/32' in page.inner_text('#lf-result')
    page.click('#use-bellows')
    assert page.input_value('#bellows-extension')=='300'
    page.fill('#bellows-extension','150')
    page.click('#calculate-btn')
    page.click('#start-timer-btn')
    assert page.evaluate('window.lastStart') == 23000
    assert '准备' in page.inner_text('#timer-stage')
    page.evaluate('window.onTimerChanged(20000,23000)')
    assert '曝光' in page.inner_text('#timer-stage')
    page.evaluate('window.onTimerChanged(0,0)')
    page.click('#tab-lab')
    page.fill('#recipe-name','Test')
    stages = page.locator('#stage-list .phase')
    stages.nth(1).locator('input').nth(1).fill('0:04')
    stages.nth(1).locator('input').nth(2).fill('2')
    stages.nth(2).locator('input').nth(1).fill('2')
    page.click('#save-recipe')
    page.check('#red-light')
    page.click('#start-lab')
    assert page.evaluate('window.lastStart') == 6000
    assert page.locator('#timer-card.red').is_visible()
    page.evaluate('window.onTimerChanged(4000,6000)')
    assert '搅动' in page.inner_text('#timer-event')
    page.evaluate('window.onTimerChanged(2000,6000)')
    assert '停显' in page.inner_text('#timer-stage')
    page.evaluate('window.onTimerChanged(0,0)')
    page.click('#tab-prefs')
    with page.expect_download() as exported:
        page.click('#export-backup')
    data=json.loads(exported.value.path().read_bytes())
    assert data['data']['rolls'][0]['name']=='Roll <01>'
    assert data['data']['rolls'][0]['capacity']==12
    assert data['data']['recipes'][0]['name']=='Test'
    # An invalid backup and a cancelled restore must both leave the local roll alone.
    with page.expect_file_chooser() as chooser:
        page.click('#restore-backup')
    chooser.value.set_files({'name':'bad.json','mimeType':'application/json','buffer':b'{}'})
    page.wait_for_function("document.querySelector('#toast').textContent.includes('文件无效')")
    assert page.evaluate("JSON.parse(localStorage.rolls)")[0]['name']=='Roll <01>'
    page.evaluate("localStorage.removeItem('rolls')")
    page.once('dialog',lambda dialog:dialog.dismiss())
    with page.expect_file_chooser() as chooser:
        page.click('#restore-backup')
    with page.expect_event('dialog'):
        chooser.value.set_files({'name':'FilmTools.json','mimeType':'application/json','buffer':json.dumps(data).encode()})
    assert page.evaluate("localStorage.getItem('rolls')") is None
    page.on('dialog',lambda dialog:dialog.accept())
    with page.expect_file_chooser() as chooser:
        page.click('#restore-backup')
    with page.expect_navigation():
        chooser.value.set_files({'name':'FilmTools.json','mimeType':'application/json','buffer':json.dumps(data).encode()})
    page.wait_for_function(ready)
    assert page.evaluate("JSON.parse(localStorage.rolls)")[0]['frames'][0]['notes']=='北京, "test"'
    assert page.input_value('#prepare') == '3'
    assert page.inner_text('#choose-film')=='Lab copy'
    assert page.input_value('#recipe-name')=='Test'
    assert page.locator('.filter').count()==2


def camera_meter(page):
    page.set_default_timeout(5000)
    assert page.is_hidden('#open-meter')
    # Prevent the outgoing page from saving the previous test's film on pagehide.
    page.evaluate('window.restoringBackup=true;localStorage.clear();sessionStorage.clear();sessionStorage.testCamera="yes"')
    page.reload()
    page.wait_for_selector('#open-meter')
    assert page.evaluate('window.meterId') is None
    page.select_option('#nd-filter-select','4')
    page.click('#open-meter')
    assert page.input_value('#meter-iso')=='400'
    assert page.is_disabled('#meter-use')
    assert page.evaluate('preview.w > 0.9 && preview.h > 0.2')
    page.evaluate("window.onMeterEvent(meterId,'denied',0)")
    assert page.is_visible('#meter-error') and page.is_disabled('#meter-use')
    page.click('#meter-error button')
    page.evaluate("window.onMeterEvent(meterId-1,'reading',10)")
    assert page.is_disabled('#meter-use')
    page.evaluate("window.onMeterEvent(meterId,'regions',0)")
    page.click('#meter-spot')
    assert page.evaluate('preview.spot')
    finder_height=page.locator('#meter-finder').bounding_box()['height']
    page.evaluate("window.onMeterEvent(meterId,'reading',12)")
    assert page.locator('#meter-finder').bounding_box()['height']==finder_height
    assert '1/256' in page.inner_text('#meter-result')
    assert 'ND +2 EV' in page.inner_text('#meter-factors')
    assert '1/64' in page.inner_text('#meter-corrected')
    assert '1/60 秒 · +0.09 EV' in page.inner_text('#meter-reference')
    page.evaluate("window.onMeterEvent(meterId,'seeking',0)")
    assert page.locator('#meter-finder').bounding_box()['height']==finder_height
    page.evaluate("window.onMeterEvent(meterId,'reading',12)")
    assert page.locator('#meter-finder').bounding_box()['height']==finder_height
    page.click('#meter-plus')
    assert page.input_value('#meter-f')=='11'
    page.click('#meter-minus')
    page.fill('#meter-iso','100')
    page.click('#meter-default')
    assert page.input_value('#meter-iso')=='400'
    page.fill('#meter-iso','100')
    assert '1/64' in page.inner_text('#meter-result')
    page.click('#meter-lock')
    page.evaluate("window.onMeterEvent(meterId,'reading',8)")
    assert page.is_disabled('#meter-center') and '1/64' in page.inner_text('#meter-result')
    for width,height in [(640,320),(850,370),(1024,700)]:
        page.set_viewport_size({'width':width,'height':height})
        page.wait_for_function("""() => {
            const finder=document.querySelector('#meter-finder').getBoundingClientRect();
            return Math.abs(preview.w*innerWidth-finder.width)<1 && Math.abs(preview.h*innerHeight-finder.height)<1;
        }""")
        assert page.evaluate("""() => {
            const box=selector=>document.querySelector(selector).getBoundingClientRect();
            const action=box('#meter-use'), finder=box('#meter-finder');
            return preview.spot && finder.height>100 && finder.right<=box('.meter-controls').left &&
                box('.meter-controls').bottom<=action.top && action.bottom<=innerHeight && action.right<=innerWidth;
        }""")
    page.set_viewport_size({'width':430,'height':840})
    page.wait_for_function('preview.w > 0.9 && preview.h > 0.2')
    assert page.input_value('#meter-iso')=='100' and '1/64' in page.inner_text('#meter-result')
    page.fill('#meter-iso','200')
    assert '1/128' in page.inner_text('#meter-result')
    page.click('#meter-adjust summary')
    page.locator('#meter-offset').evaluate("""el=>{el.value='1';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change'))}""")
    assert '1/64' in page.inner_text('#meter-result')
    page.select_option('#meter-solve','aperture')
    assert page.input_value('#meter-t')=='1/60'
    page.click('#meter-minus')
    assert page.input_value('#meter-t')=='1/125'
    page.click('#meter-plus')
    assert page.input_value('#meter-t')=='1/60'
    page.fill('#meter-t','1/0')
    assert page.is_disabled('#meter-use')
    assert not page.inner_text('#meter-corrected')
    assert page.is_hidden('#meter-reference')
    page.fill('#meter-t','1/64')
    assert page.inner_text('#meter-result')=='f/8'
    page.click('#meter-use')
    page.wait_for_function('window.stopped===meterId')
    assert float(page.input_value('#metered-time-sec'))==1/64
    assert page.input_value('#nd-filter-select')=='4'
    assert page.inner_text('#meter-target')=='ISO 200 · f/8'
    assert '1/16' in page.inner_text('#animated-result')
    assert '1/15 秒 · +0.09 EV' in page.inner_text('.shutter-reference')
    page.click('#message-area .secondary')
    page.fill('#edit-name','Test 01')
    page.click('#editor [type=submit]')
    assert page.input_value('#edit-metered')=='1/64'
    assert page.input_value('#edit-seconds')=='1/16'
    assert page.input_value('#edit-ev')=='2'
    assert page.evaluate("document.querySelector('#editor [type=submit]').getBoundingClientRect().bottom < innerHeight")
    page.click('#use-shutter')
    assert page.input_value('#edit-seconds')=='1/15'
    assert page.input_value('#edit-ev')=='2.093'
    page.click('#use-shutter')
    assert page.input_value('#edit-seconds')=='1/16'
    assert page.input_value('#edit-ev')=='2'
    page.fill('#edit-seconds','1/60')
    assert page.is_hidden('#use-shutter')
    assert page.input_value('#edit-ev')=='0.093'
    page.fill('#edit-seconds','1/16')
    page.click('#use-shutter')
    page.click('#editor [type=submit]')
    saved=page.evaluate('JSON.parse(localStorage.rolls)[0].frames[0]')
    assert (saved['metered'],saved['seconds'],saved['ev'])==('1/64','1/15','2.093')
    assert float(page.input_value('#metered-time-sec'))==1/64
    assert '1/16' in page.inner_text('#animated-result')
    page.reload()
    page.click('#open-meter')
    assert page.input_value('#meter-iso')=='200'
    assert page.input_value('#meter-offset')=='1'
    page.evaluate("window.onMeterEvent(meterId,'auto',0);window.onMeterEvent(meterId,'dim',10)")
    assert page.is_hidden('#meter-regions') and '光线不足' in page.inner_text('#meter-state')
    page.click('#meter-lock')
    page.evaluate("window.onMeterEvent(meterId,'paused',0)")
    assert page.is_disabled('#meter-use')
    page.evaluate('window.goBackInApp()')
    page.wait_for_function('window.stopped===meterId')
    assert float(page.input_value('#metered-time-sec'))==1/64
    page.click('#choose-film')
    page.fill('#library input[type=search]', 'fp4')
    page.click('#library .option')
    assert '上次读数 ISO 200' in page.inner_text('#meter-target')
    assert float(page.input_value('#metered-time-sec'))==1/64
    page.reload()
    page.click('#open-meter')
    assert page.input_value('#meter-iso')=='125'
    page.click('#meter-close')
    page.select_option('#film-select','efke_25_50_100',force=True)
    page.click('#open-meter')
    page.evaluate("window.onMeterEvent(meterId,'reading',12)")
    assert not page.input_value('#meter-iso') and page.is_disabled('#meter-use')
    page.fill('#meter-iso','50')
    assert page.is_enabled('#meter-use')
    page.click('#meter-close')
    page.select_option('#film-select','ilford_hp5_plus',force=True)
    page.click('#bellows-panel summary')
    page.fill('#focal-length','100')
    page.fill('#bellows-extension','200')
    page.click('#open-meter')
    page.click('#meter-adjust summary')
    page.click('#meter-reset')
    page.fill('#meter-iso','100')
    page.evaluate("window.onMeterEvent(meterId,'reading',7)")
    assert '皮腔 +2 EV' in page.inner_text('#meter-factors')
    assert '倒易律' in page.inner_text('#meter-factors')
    preview=page.inner_text('#meter-corrected')
    page.click('#meter-use')
    assert float(page.input_value('#metered-time-sec'))==0.5
    assert page.inner_text('#animated-result') in preview and '15 秒' in preview
    page.fill('#bellows-extension','50')
    page.click('#open-meter')
    page.evaluate("window.onMeterEvent(meterId,'reading',8)")
    assert '皮腔参数无效' in page.inner_text('#meter-factors')
    assert '仅带入' in page.inner_text('#meter-use')
    page.click('#meter-use')
    assert float(page.input_value('#metered-time-sec'))==0.25 and page.is_hidden('#animated-result')
    page.click('#clear-optics')
    page.click('#add-filter')
    page.select_option('#nd-filter-select','4')
    page.select_option('#film-select','custom',force=True)
    page.fill('#custom-factor','1.5')
    page.click('#open-meter')
    page.fill('#meter-iso','100')
    page.evaluate("window.onMeterEvent(meterId,'reading',7)")
    assert 'ND +3 EV' in page.inner_text('#meter-factors')
    assert '8 秒' in page.inner_text('#meter-corrected')
    page.click('#meter-use')
    assert float(page.input_value('#metered-time-sec'))==0.5
    assert page.inner_text('#animated-result')=='8 秒'
    page.select_option('#film-select','fujifilm_acros_100_ii',force=True)
    page.click('#open-meter')
    page.evaluate("window.onMeterEvent(meterId,'dim',-2)")
    assert 'ND +3 EV' in page.inner_text('#meter-factors')
    assert '超出可用数据范围' in page.inner_text('#meter-corrected')
    assert '仅带入' in page.inner_text('#meter-use')
    page.evaluate("window.onMeterEvent(meterId,'reading',Math.log2(64/0.1512))")
    assert page.inner_text('#meter-result')=='≈0.15 秒'
    page.click('#meter-use')
    assert abs(float(page.input_value('#metered-time-sec'))-0.1512)<1e-12
    assert page.inner_text('#animated-result')=='1.2 秒'
    assert page.is_hidden('.shutter-reference')
    page.fill('#metered-time-sec','2')
    assert page.inner_text('#meter-target')==''


def roll_meter(page):
    page.evaluate('window.restoringBackup=true;localStorage.clear();sessionStorage.clear();sessionStorage.testCamera="yes"')
    page.reload()
    page.wait_for_selector('#open-meter')
    assert page.is_hidden('#loaded-roll')
    page.click('#open-meter')
    page.fill('#meter-iso','100')
    page.fill('#meter-f','8')
    page.evaluate("onMeterEvent(meterId,'auto',0);onMeterEvent(meterId,'reading',Math.log2(8000))")
    page.click('#meter-adjust summary')
    assert page.is_hidden('#calibration-fields')
    page.click('#meter-lock')
    for ref in ('1/0','5','1/2000'):
        page.fill('#calibration-reference',ref)
        assert page.is_disabled('#calibration-apply')
    page.fill('#calibration-reference','1/60')
    assert '1/125' in page.inner_text('#calibration-preview') and '+1.1 EV' in page.inner_text('#calibration-preview')
    assert page.input_value('#meter-offset')=='0'
    page.click('#calibration-apply')
    assert page.input_value('#meter-offset')=='1.1' and page.is_disabled('#calibration-apply')
    page.fill('#meter-f','11')
    assert not page.input_value('#calibration-reference')
    page.click('#meter-reset')
    assert page.input_value('#meter-offset')=='0'
    page.click('#meter-close')

    def new_roll(name, preset, iso):
        page.click('#tab-rolls')
        page.locator('#panel-rolls .spread button').first.click()
        page.fill('#edit-name',name)
        page.select_option('#roll-preset',preset)
        assert page.is_hidden('#edit-film') and page.input_value('#roll-iso')==iso
        if name=='026':
            page.fill('#roll-iso','800')
        page.fill('#edit-capacity','36')
        page.click('#editor [type=submit]')
        page.click('#tab-reciprocity')
        assert page.input_value('#film-select')==preset
        return page.input_value('#exposure-roll')

    hp5=new_roll('026','ilford_hp5_plus','400')
    assert 'ISO 800 · #1/36' in page.inner_text('#loaded-roll')
    page.click('#open-meter')
    assert page.input_value('#meter-iso')=='800'
    page.fill('#meter-iso','400')
    page.evaluate("onMeterEvent(meterId,'regions',0);onMeterEvent(meterId,'reading',12)")
    page.click('#meter-use')
    page.click('#message-area .secondary')
    assert page.input_value('#edit-iso')=='400'
    page.click('#editor [type=submit]')
    assert 'ISO 800 · #2/36' in page.inner_text('#loaded-roll')
    page.evaluate("""() => {
        const rolls=JSON.parse(localStorage.rolls);
        for (let i=2;i<=11;i++) rolls[0].frames.push({...rolls[0].frames[0],id:'test-'+i});
        localStorage.rolls=JSON.stringify(rolls);
    }""")
    old=page.input_value('#metered-time-sec')
    acros=new_roll('027','fujifilm_acros_100_ii','100')
    assert '上次读数 ISO 400' in page.inner_text('#meter-target')
    assert page.input_value('#metered-time-sec')==old
    page.reload()
    page.wait_for_selector('#open-meter')
    assert page.input_value('#exposure-roll')==acros and '上次读数' in page.inner_text('#meter-target')
    page.set_viewport_size({'width':360,'height':750})
    assert page.evaluate("""() => {
        const box=id=>document.getElementById(id).getBoundingClientRect();
        return box('roll-settings').right < box('loaded-roll').right &&
            box('calculate-btn').top >= box('bellows-panel').bottom &&
            document.querySelector('main').scrollWidth <= innerWidth;
    }""")
    page.set_viewport_size({'width':430,'height':840})
    page.click('#open-meter')
    assert page.input_value('#meter-iso')=='100'
    page.click('#meter-close')
    page.select_option('#exposure-roll',hp5)
    assert page.input_value('#film-select')=='ilford_hp5_plus'
    assert 'ISO 800 · #12/36' in page.inner_text('#loaded-roll')
    page.click('#open-meter')
    assert page.input_value('#meter-iso')=='800'
    page.click('#meter-close')
    page.click('#choose-film')
    page.fill('#library input[type=search]', 'fp4')
    page.click('#library .option')
    assert page.input_value('#exposure-roll')==''
    page.select_option('#exposure-roll',hp5)
    assert page.input_value('#film-select')=='ilford_hp5_plus'
    assert page.evaluate("JSON.parse(localStorage.rolls).find(r=>r.name==='026').frames[0].iso")=='400'
    page.click('#tab-rolls')
    page.select_option('#roll-select',acros)
    page.click('#tab-reciprocity')
    assert page.input_value('#film-select')=='fujifilm_acros_100_ii'
    page.click('#calculate-btn')
    page.once('dialog',lambda dialog:dialog.dismiss())
    page.click('#message-area .secondary')
    assert page.is_hidden('#editor')
    page.click('#tab-rolls')
    page.locator('#panel-rolls .spread button').first.click()
    page.fill('#edit-name','028')
    page.fill('#edit-film','Handwritten')
    page.select_option('#roll-preset','ilford_hp5_plus')
    page.select_option('#roll-preset','')
    assert page.input_value('#edit-film')=='Handwritten' and page.is_hidden('#roll-iso')
    page.click('#editor [type=submit]')
    page.click('#tab-reciprocity')
    assert page.input_value('#exposure-roll')=='' and page.input_value('#film-select')=='fujifilm_acros_100_ii'
    page.select_option('#exposure-roll',hp5)
    page.locator('#bottom button').last.click()
    with page.expect_download() as exported:
        page.click('#export-backup')
    saved=exported.value.path()
    assert 'meterCalibration' not in json.loads(saved.read_text(encoding='utf-8-sig'))['data']
    page.evaluate("localStorage.removeItem('rolls')")
    page.once('dialog',lambda dialog:dialog.accept())
    with page.expect_file_chooser() as chooser:
        page.click('#restore-backup')
    with page.expect_navigation():
        chooser.value.set_files(str(saved))
    page.click('#tab-reciprocity')
    assert page.input_value('#exposure-roll')==hp5 and 'ISO 800 · #12/36' in page.inner_text('#loaded-roll')
    assert page.evaluate("JSON.parse(localStorage.rolls).find(r=>r.name==='028').film")=='Handwritten'


def advanced_meter(page):
    page.evaluate('window.restoringBackup=true;localStorage.clear();sessionStorage.clear();sessionStorage.testCamera="yes"')
    page.reload()
    page.wait_for_selector('#open-meter')
    page.select_option('#nd-filter-select','4')
    page.click('#open-meter')
    page.evaluate("onMeterEvent(meterId,'regions',0)")
    page.click('#meter-spot')
    page.fill('#meter-iso','100')
    page.evaluate("onMeterEvent(meterId,'reading',10)")
    assert not page.locator('#meter-advanced').evaluate('el=>el.open')
    page.click('#meter-advanced summary')
    page.click('[data-mode=zone]')
    assert page.is_disabled('#meter-zone') and page.is_disabled('#meter-use')
    page.click('#meter-lock')
    page.select_option('#meter-zone','3')
    assert '1/64' in page.inner_text('#meter-result')
    assert '1/16' in page.inner_text('#meter-corrected')
    page.evaluate("onMeterEvent(meterId,'reading',14)")
    assert '1/64' in page.inner_text('#meter-result')
    page.click('#zone-up')
    assert '1/32' in page.inner_text('#meter-result')
    page.click('#zone-down')
    page.click('#meter-advanced summary')
    assert 'Zone III' in page.inner_text('#meter-mode-summary')
    page.click('#meter-use')
    assert float(page.input_value('#metered-time-sec'))==1/64
    assert '1/16' in page.inner_text('#animated-result')
    assert 'Zone III' in page.inner_text('.meter-note')
    page.reload()
    page.wait_for_selector('#open-meter')
    assert 'Zone III' in page.inner_text('#meter-origin')
    page.click('#calculate-btn')
    assert 'Zone III' in page.inner_text('.meter-note')
    page.click('#open-meter')
    page.evaluate("onMeterEvent(meterId,'regions',0);onMeterEvent(meterId,'reading',8)")
    assert '1/4' in page.inner_text('#meter-result')
    page.click('#meter-advanced summary')
    page.click('[data-mode=zone]')
    page.click('#meter-lock')
    page.select_option('#meter-zone','7')
    assert page.inner_text('#meter-result')=='1 秒'
    page.click('[data-mode=single]')
    assert '1/4' in page.inner_text('#meter-result')
    page.click('[data-mode=zone]')
    assert page.input_value('#meter-zone')=='7'
    page.click('#meter-lock')
    assert page.input_value('#meter-zone')=='5' and page.is_disabled('#meter-use')
    page.evaluate("onMeterEvent(meterId,'reading',8)")
    page.click('[data-mode=average]')
    assert page.is_disabled('#meter-use')
    page.click('#meter-sample')
    assert page.is_disabled('#meter-sample') and page.is_disabled('#meter-use')
    assert '已采 1 点' in page.inner_text('#meter-mode-summary')
    assert page.is_disabled('#meter-spot')
    page.evaluate("onMeterEvent(meterId,'dim',12)")
    page.click('#meter-sample')
    assert '暗光' in page.inner_text('#meter-state')
    assert '1/16' in page.inner_text('#meter-result')
    assert '1/4' in page.inner_text('#meter-corrected')
    assert '10.0' in page.inner_text('#meter-mode-summary') and '4.0 EV' in page.inner_text('#meter-mode-summary')
    page.evaluate("onMeterEvent(meterId,'reading',17)")
    assert '1/16' in page.inner_text('#meter-result') and '17.0' in page.inner_text('#meter-ev')
    page.locator('#meter-samples button').last.click()
    assert '暗光' not in page.inner_text('#meter-state') and page.is_disabled('#meter-use')
    page.click('#meter-clear')
    assert page.is_enabled('#meter-spot') and page.is_disabled('#meter-use')
    for i in range(8):
        page.evaluate("i=>onMeterEvent(meterId,'reading',i+5)",i)
        page.click('#meter-sample')
    page.evaluate("onMeterEvent(meterId,'reading',15)")
    assert page.is_disabled('#meter-sample') and page.locator('#meter-samples button').count()==8
    assert '按平均值曝光' in page.inner_text('#meter-state')
    page.click('[data-mode=single]')
    assert '1/512' in page.inner_text('#meter-result')
    page.click('[data-mode=average]')
    assert '8 点均值' in page.inner_text('#meter-mode-summary')
    page.evaluate("onMeterEvent(meterId,'paused',0)")
    assert page.is_disabled('#meter-use') and page.locator('#meter-samples button').count()==0
    page.evaluate("onMeterEvent(meterId,'opening',0);onMeterEvent(meterId,'auto',0)")
    page.click('#meter-advanced summary')
    page.click('[data-mode=average]')
    for ev in (8.012,12.066):
        page.evaluate("ev=>onMeterEvent(meterId,'reading',ev)",ev)
        page.click('#meter-sample')
    page.click('#meter-advanced summary')
    assert '2 点均值' in page.inner_text('#meter-mode-summary')
    page.click('#meter-use')
    assert abs(float(page.input_value('#metered-time-sec'))-64/2**10.039)<1e-12
    assert page.inner_text('#compact-seconds')=='≈1/16'
    assert '2 点均值' in page.inner_text('.meter-note')
    page.click('#message-area .secondary')
    page.fill('#edit-name','Average')
    page.click('#editor [type=submit]')
    assert '2 点均值' in page.input_value('#edit-notes')
    page.click('#editor .editor-footer .secondary')
    assert page.is_hidden('#editor')
    page.fill('#metered-time-sec','1')
    assert not page.inner_text('#meter-target')
    assert page.is_hidden('#meter-origin')
    page.click('#calculate-btn')
    assert page.is_hidden('.meter-note')


def field_use(page):
    page.evaluate('localStorage.clear();sessionStorage.clear()')
    page.reload()
    ready="typeof window.onTimerChanged==='function'"
    page.wait_for_function(ready)
    page.select_option('#film-select','fujifilm_acros_100_ii',force=True)
    page.fill('#metered-time-sec','91.875')
    page.click('#bellows-panel summary')
    page.fill('#focal-length','210')
    page.fill('#bellows-extension','240')
    page.click('#calculate-btn')
    assert page.inner_text('#animated-result')=='2 分 50 秒'
    page.get_by_text('计算明细',exact=True).click()
    assert '2 分 49.706 秒' in page.inner_text('#message-area')
    page.click('#start-timer-btn')
    assert page.evaluate('window.lastStart')==169706
    page.evaluate('window.onTimerChanged(0,0)')
    page.click('#bracket summary')
    page.get_by_text('±1 EV',exact=True).click()
    rows=page.locator('#bracket .line')
    assert rows.nth(0).locator('strong').inner_text()=='1 分 0 秒'
    rows.nth(2).get_by_text('记录',exact=True).click()
    page.fill('#edit-name','Bracket')
    page.click('#editor [type=submit]')
    assert page.input_value('#edit-notes')=='包围曝光 +1 EV'
    assert abs(float(page.input_value('#edit-seconds'))-339.411255)<0.00001
    page.click('#editor button[type=button]')
    rows.nth(2).get_by_text('计时',exact=True).click()
    assert page.evaluate('window.lastStart')==339411
    page.evaluate('window.onTimerChanged(0,0)')
    page.select_option('#nd-filter-select','64')
    page.click('#add-filter')
    page.click('#clear-optics')
    assert page.locator('#clear-optics').is_hidden()
    assert page.locator('#message-area').inner_text()==''
    page.reload()
    page.wait_for_function(ready)
    assert page.input_value('#nd-filter-select')=='1' and not page.locator('.filter').count()
    assert page.input_value('#bellows-extension')==page.input_value('#focal-length')==''
    assert page.input_value('#metered-time-sec')=='91.875'
    assert page.input_value('#film-select')=='fujifilm_acros_100_ii'
    page.click('#tab-lab')
    page.fill('#recipe-name','Draft')
    page.fill('#temperature','21.5')
    page.check('#red-light')
    page.click('#add-stage')
    inputs=page.locator('#stage-list .phase').last.locator('input')
    inputs.nth(0).fill('显影（A）')
    duration,interval=inputs.nth(1),inputs.nth(2)
    duration.fill('４：３０')
    assert duration.input_value()=='4:30'
    for invalid in ['4.30','4::30','4分30秒','4：300','-5','4；30','abc']:
        duration.fill(invalid)
        assert duration.input_value()=='4:30'
    interval.fill('３０')
    interval.fill('1e2')
    interval.fill('1:30')
    assert interval.input_value()=='30'
    duration.fill('4:60')
    page.click('#start-lab')
    assert page.locator('#timer-card').is_hidden()
    assert duration.evaluate('el=>el===document.activeElement')
    duration.fill('4')
    page.keyboard.insert_text('：')
    assert duration.input_value()=='4:'
    page.click('#lang-switcher')
    page.wait_for_function("document.documentElement.lang==='en' && "+ready)
    assert page.input_value('#recipe-name')=='Draft'
    assert page.input_value('#temperature')=='21.5' and page.is_checked('#red-light')
    assert inputs.nth(1).input_value()=='4:' and inputs.nth(2).input_value()=='30'
    assert inputs.nth(0).input_value()=='显影（A）'
    inputs.nth(1).evaluate("""el=>{
        el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
        el.value='４：３０';
        el.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
        el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));
    }""")
    assert inputs.nth(1).input_value()=='4:30'
    page.click('#start-lab')
    assert page.evaluate('window.lastStart')==270000
    page.evaluate('window.onTimerChanged(0,0)')
    page.click('#save-recipe')
    assert page.locator('#draft-info').is_hidden()
    recipe=page.input_value('#recipes')
    page.fill('#temperature','23')
    page.select_option('#recipes','')
    page.fill('#recipe-name','Other draft')
    page.select_option('#recipes',recipe)
    assert page.input_value('#temperature')=='23'
    page.once('dialog',lambda dialog:dialog.accept())
    page.click('#discard-draft')
    assert page.input_value('#temperature')=='21.5'
    page.select_option('#recipes','')
    assert page.input_value('#recipe-name')=='Other draft'

    # UTF-8 file size may exceed 6 MiB while WebView storage still has space.
    page.click('#tab-prefs')
    page.evaluate("""() => {
        const rolls=Array.from({length:120},(_,i)=>({name:'R'+i,id:'r'+i,film:'HP5',camera:'A',lens:'B',
          frames:Array.from({length:36},(_,j)=>({id:'f'+j,time:'2026-10-12T14:03',location:'地'.repeat(240),
            aperture:'8',lens:'B',notes:'记'.repeat(240),film:'HP5',filters:'',iso:'400',metered:'10',seconds:'20',ev:'1'}))}));
        localStorage.setItem('rolls',JSON.stringify(rolls));
    }""")
    with page.expect_download() as exported:
        page.click('#export-backup')
    path=exported.value.path()
    assert path.stat().st_size>6*1024*1024
    page.evaluate("localStorage.removeItem('rolls')")
    page.once('dialog',lambda dialog:dialog.accept())
    with page.expect_file_chooser() as chooser:
        page.click('#restore-backup')
    with page.expect_navigation():
        chooser.value.set_files(str(path))
    page.wait_for_function(ready)
    assert page.evaluate("JSON.parse(localStorage.rolls)[119].frames[35].notes")=='记'*240
    assert page.is_checked('#red-light') and page.locator('#draft-info').is_hidden()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch()
    for width in (360, 390, 412, 430):
        page = browser.new_page(viewport={'width': width, 'height': 840}, is_mobile=True, has_touch=True)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.route(origin + '**', serve)
        page.add_init_script("""window.Android = {
                vibrate(){},playTickSound(){},keepScreenOn(v){window.screenOn=v},
                syncTimer(){window.onTimerChanged(0,0)},
                startSchedule(data){const t=JSON.parse(data).total;window.lastStart=t;window.onTimerChanged(t,t);return true}
            };
            if(sessionStorage.testCamera==='yes') Object.assign(window.Android,{
                startMeter(id){window.meterId=id},
                positionMeter(id,x,y,w,h,spot){window.preview={id,x,y,w,h,spot}},
                stopMeter(id){window.stopped=id}
            });""")
        page.goto(origin + 'index.html')
        page.wait_for_timeout(400)
        check(page)
        if width==390:
            upgrade(page)
        if width==412:
            field_use(page)
        if width==430:
            camera_meter(page)
            advanced_meter(page)
            roll_meter(page)
        if width==360:
            page.route(origin+'app_data.json',lambda route:route.fulfill(status=500),times=1)
            page.reload()
            page.wait_for_selector('#retry-load')
            page.click('#retry-load')
            page.wait_for_selector('#startup',state='hidden')
            assert page.input_value('#metered-time-sec') == '0.25'
        assert not errors, errors
        print('Passed', width)
        page.close()
    browser.close()
