# Browser provera pona?anja aplikacije. Putanju do Chromium-a prilagoditi lokalnom okru?enju; la?ni WebGL ne potvr?uje stvarni GPU prikaz.
"""Regression test for initial empty scene, per-row trash, and 2D viewport headers."""
from pathlib import Path
from playwright.sync_api import sync_playwright
HTML=Path(__file__).resolve().parents[1].joinpath('demo-standalone.html').read_text(encoding='utf8')
FAKE_WEBGL='''() => {
const old=HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext=function(type,...args){
 if(type==='webgl2')return new Proxy({}, {get(_obj,prop){
  if(prop==='getShaderParameter'||prop==='getProgramParameter')return ()=>true;
  if(prop==='getShaderInfoLog'||prop==='getProgramInfoLog')return ()=>'';
  if(prop==='getAttribLocation')return (_,name)=>name==='aPosition'?0:1;
  if(prop==='getUniformLocation')return ()=>({});
  if(prop==='createShader'||prop==='createProgram'||prop==='createBuffer')return ()=>({});
  if(prop==='getError')return ()=>0;
  return ()=>{};
 }});
 return old.call(this,type,...args);
}
}'''
with sync_playwright() as p:
 b=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=b.new_page(viewport={'width':1440,'height':900},device_scale_factor=1)
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.evaluate(FAKE_WEBGL)
 page.set_content(HTML,wait_until='load')
 page.wait_for_function('Boolean(window.app && window.app.glView)')
 assert page.evaluate('window.app.bodies.length')==0
 assert page.locator('#objectCount').inner_text()=='0'
 assert page.locator('#objectList .object-trash').count()==0
 assert page.locator('#objectList .empty-scene-list').is_visible()
 assert page.locator('#restoreScene').count()==0
 assert 'PRAZNA SCENA' in page.locator('.date-label').inner_text()
 page.locator('#btn2d').click()
 page.wait_for_timeout(180)
 assert page.locator('.view-name').count()==3
 assert [' '.join(x.split()) for x in page.locator('.view-name').all_inner_texts()]==['TOP XY · Z=0','FRONT XZ · Y=0','LEFT YZ · X=0']
 page.screenshot(path='/mnt/data/spacetime-lab-2d-0.2.2.png')
 # Create through actual UI workflow: Space > planet > Top click.
 page.keyboard.press('Space')
 assert page.locator('#radialMenu').is_visible()
 page.locator('.radial-item').filter(has_text='PLANETA').click()
 rect=page.locator('#canvasTop').bounding_box()
 page.mouse.click(rect['x']+rect['width']*.52,rect['y']+rect['height']*.55)
 assert page.evaluate('window.app.bodies.length')==1
 assert page.locator('#objectCount').inner_text()=='1'
 assert page.locator('#objectList .object-trash').count()==1
 assert page.locator('#inspector').is_visible()
 assert 'Nova planeta' in page.locator('#objectList').inner_text()
 # Rename body to verify specific object gets deleted by its bin.
 page.locator('[data-edit="name"]').fill('Zvezdica 12')
 page.locator('[data-edit="name"]').press('Tab')
 assert 'Zvezdica 12' in page.locator('#objectList').inner_text()
 page.locator('#objectList .object-trash').click()
 assert page.evaluate('window.app.bodies.length')==0
 assert page.locator('#objectCount').inner_text()=='0'
 assert not page.locator('#inspector').is_visible()
 # Insert multiple item types and ensure selected item deletion does not clear others.
 page.evaluate('''() => {
 window.app.createAt([0,0,0],'planet');
 window.app.createAt([100000,0,0],'star');
 window.app.clocks.push({id:'clock-test',pos:[0,0,0]});
 window.app.rulers.push({id:'ruler-test',a:[0,0,0],b:[1,0,0]});
 window.app.updateObjectList();
 }''')
 assert page.locator('#objectCount').inner_text()=='4'
 assert page.locator('#objectList .object-trash').count()==4
 page.locator('[data-delete-id="clock-test"]').click()
 assert page.evaluate('window.app.clocks.length')==0
 assert page.evaluate('window.app.bodies.length')==2
 assert page.evaluate('window.app.rulers.length')==1
 page.locator('[data-delete-id="ruler-test"]').click()
 assert page.evaluate('window.app.rulers.length')==0
 assert page.locator('#objectCount').inner_text()=='2'
 # Select the first, remove the second and keep selection.
 ids=page.evaluate('window.app.bodies.map(b=>b.id)')
 page.locator(f'[data-select-id="{ids[0]}"]').click()
 page.locator(f'[data-delete-id="{ids[1]}"]').click()
 assert page.evaluate('window.app.selection.id')==ids[0]
 assert page.evaluate('window.app.bodies.length')==1
 # Clear scene should leave an empty scene.
 page.locator('#clearScene').click()
 assert page.locator('#sceneConfirm').is_visible()
 page.locator('#sceneConfirmApply').click()
 assert page.evaluate('window.app.bodies.length')==0
 assert page.locator('#objectCount').inner_text()=='0'
 page.locator('#btn3d').click()
 assert page.locator('#view3d').is_visible()
 assert not errors, errors
 print('BROWSER PASS: blank first scene, single 2D header, create via radial UI, delete body/clock/ruler, selection, clear, view switch; no JS exceptions')
 b.close()
