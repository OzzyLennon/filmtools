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
    assert page.input_value('#metered-time-sec') == '30'
    assert page.input_value('#flash-iso') == '100'
    dial(page, 'shutter-speed', '1/4 s', '0.25')
    assert page.input_value('#metered-time-sec') == '0.25'
    page.click('#tab-tools')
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
    page.wait_for_function("document.querySelector('#main-content').style.opacity==='1'")
    for key, val in selections.items():
        assert page.input_value('#' + key) == val
    # Softbox and silver umbrella have the same light loss but distinct identities.
    page.locator('#flash-modifier').evaluate("el => {el.selectedIndex=3;el.dispatchEvent(new Event('change'));}")
    page.click('#lang-switcher')
    page.wait_for_function("document.querySelector('#main-content').style.opacity==='1'")
    page.click('#lang-switcher')
    page.wait_for_function("document.querySelector('#main-content').style.opacity==='1'")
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
    page.click('#editor [type=submit]')
    assert page.input_value('#edit-seconds') == '20'
    assert page.input_value('#edit-iso') == '100'
    assert page.inner_text('#editor h2').startswith('Roll <01>')
    page.fill('#edit-notes','北京, "test"')
    page.click('#editor [type=submit]')
    page.click('#tab-rolls')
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
            }""")
        page.goto(origin + 'index.html')
        page.wait_for_timeout(400)
        check(page)
        if width==390:
            upgrade(page)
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
