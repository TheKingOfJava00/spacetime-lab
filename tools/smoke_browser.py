# Browser provera pona?anja aplikacije. Putanju do Chromium-a prilagoditi lokalnom okru?enju; la?ni WebGL ne potvr?uje stvarni GPU prikaz.
from pathlib import Path
from playwright.sync_api import sync_playwright
html=Path('/mnt/data/spacetime-lab-3d-repaired.html').read_text(encoding='utf-8')
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':1530,'height':900},device_scale_factor=1)
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.evaluate('''() => {
  const original=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(t,...args){
   if(t==='webgl2'){
    return new Proxy({}, {get(_,prop){
     if(prop==='getShaderParameter'||prop==='getProgramParameter')return ()=>true;
     if(prop==='getShaderInfoLog'||prop==='getProgramInfoLog')return ()=>'';
     if(prop==='getAttribLocation')return (_,name)=>name==='aPosition'?0:1;
     if(prop==='getUniformLocation')return ()=>({});
     if(prop==='createShader'||prop==='createProgram'||prop==='createBuffer')return ()=>({});
     if(prop==='getError')return ()=>0;
     return ()=>{};
    }});
   }
   return original.call(this,t,...args);
  };
 }''')
 page.set_content(html,wait_until='load')
 page.wait_for_timeout(400)
 print('app', page.evaluate('!!window.app'), 'errors',errors[:3])
 assert page.evaluate('!!window.app'), 'app missing'
 assert page.evaluate('window.app.bodies.length')==9
 page.locator('#objectList button').filter(has_text='Neptun').click()
 page.locator('#focusSelected').click()
 page.wait_for_timeout(100)
 print('neptune focused',page.evaluate('window.app.glView.positionToScreen(window.app.selectedBody().pos)'))
 assert page.evaluate('window.app.mode')=='3d'
 page.locator('#btn2d').click();page.wait_for_timeout(100)
 assert page.evaluate('window.app.mode')=='2d'
 page.locator('#btn3d').click();page.wait_for_timeout(100)
 assert page.evaluate('window.app.mode')=='3d'
 page.locator('#gridLines').select_option('64');page.wait_for_timeout(200)
 assert page.evaluate('window.app.settings.lines')==64
 page.locator('#gridType').select_option('volume');page.wait_for_timeout(500)
 print('gridQuality',page.evaluate('window.app.glView.gridQuality'),'gridVertices',page.evaluate('window.app.glView.gridData.length/6'))
 assert page.evaluate('window.app.glView.gridData.length')>0
 page.keyboard.press('Space');page.wait_for_timeout(100)
 print('menu visible',page.evaluate('window.app.showMenu'))
 assert page.evaluate('window.app.showMenu')
 page.screenshot(path='/mnt/data/spacetime-lab-ui-smoke.png')
 assert not errors,errors
 print('SMOKE PASS. Errors:',errors)
 browser.close()
