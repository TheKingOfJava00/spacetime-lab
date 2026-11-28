# Browser provera pona?anja aplikacije. Putanju do Chromium-a prilagoditi lokalnom okru?enju; la?ni WebGL ne potvr?uje stvarni GPU prikaz.
"""Chromium UI smoke for unbounded grid warping / node picking (WebGL2 mock)."""
from pathlib import Path
from playwright.sync_api import sync_playwright
HTML=Path(__file__).resolve().parents[1].joinpath('demo-standalone.html').read_text(encoding='utf8')
FAKE='''() => {const old=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){if(t==='webgl2')return new Proxy({}, {get(_o,p){if(p==='getShaderParameter'||p==='getProgramParameter')return ()=>true;if(p==='getShaderInfoLog'||p==='getProgramInfoLog')return ()=>'';if(p==='getAttribLocation')return (_p,n)=>n==='aPosition'?0:1;if(p==='getUniformLocation')return ()=>({});if(['createShader','createProgram','createBuffer'].includes(p))return ()=>({});if(p==='getError')return ()=>0;return ()=>{};}});return old.call(this,t,...a);}}'''
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':1536,'height':900},device_scale_factor=1)
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.evaluate(FAKE)
 page.set_content(HTML,wait_until='load')
 page.wait_for_function('Boolean(window.app && app.glView)')
 page.locator('#btn2d').click()
 page.evaluate('''() => {
  app.settings.dimX=2e6;app.settings.dimY=2e6;app.settings.dimZ=2e6;
  app.settings.worldScale=1e4;app.settings.lines=16;app.settings.amplifier=1e7;
  app.bodies=[{id:'bh-demo',name:'Test crna rupa',kind:'blackhole',diameter:20,mass:null,pos:[0,0,0],gravityG:0,color:'#111111',specular:0}];
  app.updateObjectList();app.invalidate();
  for(const v of Object.values(app.views)){v.fit();}
  app.dirty2d=true;
 }''')
 page.wait_for_timeout(400)
 proj=page.evaluate('''() => {
  const v=app.views.top,n=v.gridNodes()[16*8+8],p=v.screen(n.display);
  return {shown:p,neutral:v.screen(n.pos),neutralPos:n.pos,found:v.findNode(...p),snap:v.findSnapPoint(...p).pos};
 }''')
 assert proj['found']==proj['neutralPos'],proj
 assert proj['snap']==proj['neutralPos'],proj
 assert abs(proj['shown'][0]-proj['neutral'][0])>40 or abs(proj['shown'][1]-proj['neutral'][1])>40,proj
 page.evaluate('app.select({type:"node",pos:app.views.top.gridNodes()[16*8+8].pos});app.dirty2d=true;')
 page.wait_for_timeout(200)
 assert 'METRIČKI VIŠAK' in page.locator('#inspectorContent').inner_text()
 old=page.locator('[data-metric-excess]').get_attribute('data-metric-excess')
 page.evaluate('app.settings.amplifier=500;app.updateInspector();app.invalidate();')
 assert page.locator('[data-metric-excess]').get_attribute('data-metric-excess')==old
 page.evaluate('app.settings.amplifier=1e7;app.updateInspector();app.invalidate();')
 page.wait_for_timeout(450)
 page.screenshot(path='/mnt/data/spacetime-lab-0.3.3-preview.png',full_page=True)
 page.locator('#btn3d').click()
 page.locator('#gridType').select_option('volume')
 page.wait_for_timeout(250)
 assert page.evaluate('app.glView.gridReach')>0
 assert not errors,errors
 print('BROWSER PASS: warped-node selection, snap, independent metric, 2D/3D switch; no JS exceptions')
 browser.close()
