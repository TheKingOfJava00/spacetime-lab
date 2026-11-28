# Browser provera pona?anja aplikacije. Putanju do Chromium-a prilagoditi lokalnom okru?enju; la?ni WebGL ne potvr?uje stvarni GPU prikaz.
"""UI regression smoke test for scene confirmation and WASD speed in a single-file build."""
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
 assert page.locator('#cameraSpeedInput').input_value()=='85'
 assert page.evaluate('window.app.glView.cam.speed')==85
 # Set speed through slider, and verify WASD translation really uses it.
 page.locator('#cameraSpeed').fill('2')
 assert abs(page.evaluate('window.app.glView.cam.speed')-100)<1e-9
 p0=page.evaluate('window.app.glView.cam.pos')
 p1=page.evaluate('''() => {window.app.glView.updateCamera(new Set(['w']),1);return window.app.glView.cam.pos;}''')
 assert 99.99 < sum((a-b)**2 for a,b in zip(p0,p1))**.5 < 100.01
 p2=page.evaluate('''() => {window.app.glView.updateCamera(new Set(['w','Shift']),1);return window.app.glView.cam.pos;}''')
 assert 399.99 < sum((a-b)**2 for a,b in zip(p1,p2))**.5 < 400.01
 # Numeric speed, focus, and mouse wheel do not override user speed.
 page.locator('#cameraSpeedInput').fill('2,5')
 page.locator('#cameraSpeedInput').press('Tab')
 assert abs(page.evaluate('window.app.glView.cam.speed')-2.5)<1e-9
 page.evaluate("window.app.createAt([0,0,0],'star')")
 page.evaluate('window.app.glView.focusBody(window.app.bodies[0])')
 page.evaluate('window.app.glView.zoom(-100)')
 page.locator('#btnFocus').click()
 assert page.evaluate('window.app.glView.cam.speed')==2.5
 page.locator('#btn2d').click();page.locator('#btn3d').click()
 assert page.evaluate('window.app.glView.cam.speed')==2.5
 # In-app confirmation allows canceling without mutation.
 page.locator('#clearScene').click()
 assert page.locator('#sceneConfirm').is_visible()
 assert page.evaluate('window.app.bodies.length')==1
 page.locator('#sceneConfirmCancel').click()
 assert not page.locator('#sceneConfirm').is_visible()
 assert page.evaluate('window.app.bodies.length')==1
 page.evaluate('''() => {window.app.clocks.push({id:'c1',pos:[0,0,0]});window.app.rulers.push({id:'r1',a:[0,0,0],b:[1,2,3]});window.app.updateObjectList();}''')
 page.locator('#clearScene').click()
 assert page.locator('#sceneConfirm').is_visible()
 page.locator('#sceneConfirmApply').click()
 assert page.evaluate('window.app.bodies.length')==0
 assert page.evaluate('window.app.clocks.length')==0
 assert page.evaluate('window.app.rulers.length')==0
 assert page.evaluate('window.app.selection') is None
 assert page.locator('#objectCount').inner_text()=='0'
 assert not page.locator('#inspector').is_visible()
 assert page.evaluate('window.app.glView.cam.speed')==2.5
 page.wait_for_timeout(260)
 assert page.evaluate('window.app.glView.gridData.length')>0
 # Esc closes in-app confirmation.
 page.locator('#clearScene').click();page.keyboard.press('Escape')
 assert not page.locator('#sceneConfirm').is_visible()
 assert not errors,errors
 print('BROWSER CONTROLS PASS: empty default, clear/cancel/Escape, speed slider/input, WASD, Shift, focus, zoom, 2D/3D; no JS errors')
 b.close()
