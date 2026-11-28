# Istorijski alat za migraciju na 0.3.0; nije deo pokretanja aplikacije.
from pathlib import Path
root=Path(__file__).resolve().parents[1]
html=(root/'index.html').read_text()
html=html.replace('ALPHA 0.2.2','ALPHA 0.3.0')
html=html.replace('<div id="view3d" class="view3d hidden"><canvas id="canvas3d"></canvas>', '''<div id="view3d" class="view3d hidden"><canvas id="canvas3d"></canvas>
        <div class="grid3d-toolbar" role="group" aria-label="Vrsta 3D mreže"><span>3D GRID</span><button type="button" id="gridSurfaceQuick" data-grid-choice="surface" aria-pressed="true" class="active">Ravanska</button><button type="button" id="gridVolumeQuick" data-grid-choice="volume" aria-pressed="false">Full 3D</button></div>''')
html=html.replace('      <div class="viewport-info">','      <button type="button" id="snapToggle" class="snap-overlay hidden" aria-pressed="false" title="Lepljenje za čvorove 2D mreže (samo 2D)">⌖ SNAP · OFF</button>\n      <div class="viewport-info">')
html=html.replace('      <div id="radialMenu" class="radial-menu hidden" role="menu" aria-label="Brzi alati"></div>', '      <div id="radialMenu" class="radial-menu hidden" role="menu" aria-label="Brzi alati"></div>\n      <div id="quickPanels" class="quick-panels" aria-label="Plutajući paneli sa prečica 1 do 6"></div>')
html=html.replace('<span>SCENE CONTROL</span>', '<span>SCENE CONTROL <small>1–6</small></span>')
html=html.replace('<details open><summary>SCENE OBJECTS','<details open data-quick-index="1"><summary>SCENE OBJECTS')
html=html.replace('<details open><summary>CAMERA / NAVIGATION','<details open data-quick-index="2"><summary>CAMERA / NAVIGATION')
html=html.replace('<details open><summary>GRID GEOMETRY','<details open data-quick-index="3"><summary>GRID GEOMETRY')
html=html.replace('<details open><summary>RENDER & SCALE','<details open data-quick-index="4"><summary>RENDER & SCALE')
html=html.replace('<details open><summary>TIME COLOR GRADIENT','<details open data-quick-index="5"><summary>TIME COLOR GRADIENT')
html=html.replace('<details><summary>MODEL & OGRANIČENJA','<details data-quick-index="6"><summary>MODEL & OGRANIČENJA')
html=html.replace('<span id="scaleLabel">1 u = 10.000.000 km</span>','<label class="footer-scale-input" for="footerWorldScale">1 u = <input id="footerWorldScale" inputmode="decimal" data-num value="10.000.000" aria-label="Jedinična razmera u kilometrima"> km</label>')
html=html.replace('<span>TOOLS</span><span id="fps">','<span>TOOLS</span><span class="quick-keys-hint">1–6 PANELS</span><span id="fps">')
(root/'index.html').write_text(html)
css=(root/'style.css').read_text()
css=css.replace('.footer-scale{display:none}.bottom-bar{gap:12px}', '.footer-scale{display:flex}.bottom-bar{gap:10px}')
css+='''\n/* 0.3.0: docked viewport tools, bottom unit-scale editor and shortcut windows. */
.footer-scale-input{display:inline-flex;align-items:center;gap:6px;color:#c8dfec;white-space:nowrap;font-size:11px}
.footer-scale-input input{width:112px;min-width:80px;height:30px;padding:5px 7px;color:#a4edee;background:#12283b;border:1px solid #386178;border-radius:6px;font-size:11px;font-variant-numeric:tabular-nums;text-align:right}
.footer-scale-input input:focus{outline:2px solid #72d7e4;outline-offset:1px}
.quick-keys-hint{color:#7d9db2;margin-left:3px;font-size:10px}
.right-top small{color:#729aad;font-size:9px;margin-left:4px;letter-spacing:0}
.snap-overlay{position:absolute;right:16px;bottom:54px;z-index:7;display:inline-flex;align-items:center;justify-content:center;padding:9px 13px;border-radius:8px;border:1px solid #355a70;background:#102538ee;color:#a1cbdc;box-shadow:0 8px 20px #0007;font-size:11px;font-weight:750;letter-spacing:.8px}
.snap-overlay[aria-pressed=true]{background:#204d60;color:#c5ffff;border-color:#6dcddd;box-shadow:0 0 0 1px #2c6a7e,0 5px 20px #0008}
.grid3d-toolbar{position:absolute;right:17px;top:15px;z-index:5;display:flex;align-items:center;gap:4px;padding:5px;border-radius:9px;background:#102235ef;border:1px solid #36536a;box-shadow:0 8px 22px #0008}
.grid3d-toolbar span{color:#7fa6bd;font-size:10px;letter-spacing:1px;margin:0 7px 0 4px}
.grid3d-toolbar button{padding:7px 10px;background:#162e43;border:1px solid transparent;border-radius:6px;color:#9bb9cc;font-size:11px}
.grid3d-toolbar button.active{background:#23566c;border-color:#568ba0;color:#e2faff;font-weight:700}
.grid3d-toolbar button:hover{background:#2a536b}
.quick-panels{position:absolute;inset:0;z-index:15;pointer-events:none;overflow:hidden}
.quick-panel{position:absolute;top:65px;right:22px;width:min(308px,calc(100% - 12px));max-height:calc(100% - 76px);min-height:95px;display:flex;flex-direction:column;pointer-events:auto;background:#112235f7;border:1px solid #47728c;border-radius:12px;box-shadow:0 18px 55px #000b;overflow:hidden;backdrop-filter:blur(12px)}
.quick-header{height:42px;min-height:42px;display:flex;align-items:center;gap:7px;background:#1a3448;border-bottom:1px solid #385b72;padding:0 10px;cursor:grab;user-select:none;touch-action:none}
.quick-header:active{cursor:grabbing}
.quick-number{display:grid;place-items:center;width:22px;height:22px;flex-shrink:0;border-radius:5px;background:#265972;color:#bff6ff;font-size:11px;font-weight:800}
.quick-title{font-size:10px;letter-spacing:.95px;color:#c1dce9;font-weight:700;flex:1}
.quick-title-count{color:#81d4e2;margin-left:5px}
.quick-close{height:26px;width:27px;background:#213d51;border:1px solid #426177;border-radius:5px;color:#cce2eb;font-size:18px;line-height:1;cursor:pointer}
.quick-close:hover{background:#5b3342;color:#fff}
.quick-body{overflow-y:auto;padding:12px 15px 16px;scrollbar-color:#365b75 transparent;overscroll-behavior:contain}
.quick-body> *:first-child{margin-top:0}
.quick-body input:not([type=range]),.quick-body select{width:100%;background:#0a1724;color:#d6e9f2;border:1px solid #29445a;border-radius:6px;padding:8px;font-size:12px;min-width:0}
.quick-body input[type=range]{width:100%;accent-color:#68c8e1;padding:0}
.quick-body input[data-mirror-id=cameraSpeedInput]{margin-top:8px}
.quick-body .object-list{max-height:230px}
@media(max-width:1100px){.quick-keys-hint{display:none}.footer-scale-input input{width:90px}.footer-item input[type=range]{width:90px}}
@media(max-width:750px){.footer-scale-input input{width:85px}.footer-scale{display:flex}.grid3d-toolbar{top:66px;right:9px}.grid3d-toolbar span{display:none}.grid3d-toolbar button{padding:6px}.quick-panel{width:min(285px,calc(100% - 12px))}}\n'''
(root/'style.css').write_text(css)
js=(root/'src/app.js').read_text()
js=js.replace('this.showMenu=false;', 'this.showMenu=false;this.snap2d=false;this.quickWindows=new Map();this.quickZ=30;')
start="  for(const id of ['dimX','dimY','dimZ','worldScale','minimumPixels'])$(id).addEventListener('change',()=>{let x=parseLocale($(id).value);if(!Number.isFinite(x)||x<=0){$(id).value=num(this.settings[id]);return;}if(id==='minimumPixels')x=Math.min(80,Math.max(2,x));this.settings[id]=x;$(id).value=num(x,6);$('scaleLabel').textContent=`1 u = ${num(this.settings.worldScale)} km`;this.invalidate();});"
assert start in js
js=js.replace(start,'''  for(const id of ['dimX','dimY','dimZ','worldScale','minimumPixels'])$(id).addEventListener('change',()=>this.commitSceneSetting(id,$(id)));
  $('footerWorldScale').addEventListener('input',e=>formatLive(e.target));
  $('footerWorldScale').addEventListener('change',()=>this.commitSceneSetting('worldScale',$('footerWorldScale')));''')
js=js.replace("  $('gridType').addEventListener('change',e=>{this.settings.gridType=e.target.value;this.invalidate();});",'''  $('gridType').addEventListener('change',e=>this.setGridType(e.target.value));
  document.querySelectorAll('[data-grid-choice]').forEach(b=>b.addEventListener('click',()=>this.setGridType(b.dataset.gridChoice)));
  $('snapToggle').addEventListener('click',()=>this.setSnap2D(!this.snap2d));''')
js=js.replace("  $('collapseRight').addEventListener('click',()=>{$('rightpanel').classList.toggle('collapsed');$('collapseRight').textContent=$('rightpanel').classList.contains('collapsed')?'›':'‹';this.dirty2d=true;});", "  $('collapseRight').addEventListener('click',()=>{$('rightpanel').classList.toggle('collapsed');$('collapseRight').textContent=$('rightpanel').classList.contains('collapsed')?'›':'‹';this.dirty2d=true;});\n  this.setupQuickPanels();")
old="document.addEventListener('keydown',e=>{if(!($('sceneConfirm').classList.contains('hidden'))){if(e.key==='Escape'){e.preventDefault();this.closeSceneConfirm();}return;}if(e.target.matches('input,textarea,select'))return;if(e.code==='Space')"
new="document.addEventListener('keydown',e=>{if(!($('sceneConfirm').classList.contains('hidden'))){if(e.key==='Escape'){e.preventDefault();this.closeSceneConfirm();}return;}if(e.target.closest('input,textarea,select,[contenteditable=true]')||e.ctrlKey||e.metaKey||e.altKey)return;const digit=/^(Digit|Numpad)([1-6])$/.exec(e.code);if(digit){e.preventDefault();if(!e.repeat)this.toggleQuickPanel(Number(digit[2]));return;}if(e.code==='Space')"
assert old in js
js=js.replace(old,new)
js=js.replace("if(e.code==='Escape'){this.toggleMenu(false);this.activeTool='select';", "if(e.code==='Escape'){if(this.quickWindows.size){this.closeQuickPanel([...this.quickWindows.keys()].at(-1));return;}this.toggleMenu(false);this.activeTool='select';")
js=js.replace("  $('rightpanel').addEventListener('input',e=>{if(e.target.matches('input[data-num]'))formatLive(e.target);});", "  $('rightpanel').addEventListener('input',e=>{if(e.target.matches('input[data-num]'))formatLive(e.target);queueMicrotask(()=>this.syncQuickPanels());});\n  $('rightpanel').addEventListener('change',()=>queueMicrotask(()=>this.syncQuickPanels()));")
js=js.replace("setCameraSpeed(value){const speed=Math.max(.01,Math.min(10000,value));this.glView.cam.speed=speed;$('cameraSpeed').value=Math.log10(speed).toFixed(4);$('cameraSpeedInput').value=num(speed,5);$('cameraSpeedValue').textContent=num(speed,4)+' u/s';}", "setCameraSpeed(value){const speed=Math.max(.01,Math.min(10000,value));this.glView.cam.speed=speed;$('cameraSpeed').value=Math.log10(speed).toFixed(4);$('cameraSpeedInput').value=num(speed,5);$('cameraSpeedValue').textContent=num(speed,4)+' u/s';this.syncQuickPanels();}")
js=js.replace("  toggleMenu(force){",'''  commitSceneSetting(id, input){
    let value=parseLocale(input.value);
    if(!Number.isFinite(value)||value<=0){input.value=num(this.settings[id],6);this.notify('Unesi pozitivnu brojčanu vrednost.');this.syncQuickPanels();return;}
    if(id==='minimumPixels')value=Math.min(80,Math.max(2,value));
    this.settings[id]=value;
    $(id).value=num(value,6);
    $('footerWorldScale').value=num(this.settings.worldScale,6);
    this.syncQuickPanels();this.invalidate();
  }
  setGridType(type){
    if(type!=='surface'&&type!=='volume')return;
    this.settings.gridType=type;$('gridType').value=type;
    document.querySelectorAll('[data-grid-choice]').forEach(b=>{const active=b.dataset.gridChoice===type;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
    this.syncQuickPanels();this.invalidate();
  }
  setSnap2D(enabled){
    if(enabled&&this.mode!=='2d')return;
    this.snap2d=Boolean(enabled);
    const b=$('snapToggle');b.setAttribute('aria-pressed',String(this.snap2d));b.textContent=this.snap2d?'⌖ SNAP · ON':'⌖ SNAP · OFF';
    if(!this.snap2d)for(const v of Object.values(this.views))v.snapHover=null;
    this.dirty2d=true;
  }
  setupQuickPanels(){
    this.quickSources=[...document.querySelectorAll('#rightpanel .right-inner > details')];
    if(this.quickSources.length!==6)console.warn('Očekivano je šest kontrolnih sekcija; pronađeno:',this.quickSources.length);
  }
  toggleQuickPanel(index){this.quickWindows.has(index)?this.closeQuickPanel(index):this.openQuickPanel(index);}
  closeQuickPanel(index){const panel=this.quickWindows.get(index);if(panel){panel.remove();this.quickWindows.delete(index);}}
  openQuickPanel(index){
    const source=this.quickSources[index-1];if(!source)return;
    const panel=document.createElement('section');panel.className='quick-panel';panel.dataset.quickIndex=index;
    panel.setAttribute('role','dialog');panel.setAttribute('aria-label',`Panel ${index}: ${source.querySelector('summary').textContent.trim()}`);
    panel.style.top=`${Math.min(66+(index-1)*38,Math.max(66,$('viewportArea').clientHeight-155))}px`;
    panel.style.right=`${16+(index-1)*14}px`;panel.style.zIndex=String(++this.quickZ);
    const header=document.createElement('div');header.className='quick-header';
    header.innerHTML=`<span class="quick-number">${index}</span><span class="quick-title">${safe(source.querySelector('summary').textContent.trim())}</span><button type="button" class="quick-close" aria-label="Zatvori panel ${index}">×</button>`;
    const copy=source.cloneNode(true),body=document.createElement('div');body.className='quick-body';
    copy.querySelector('summary')?.remove();
    for(const element of [...copy.querySelectorAll('[id]')]){element.dataset.mirrorId=element.id;element.removeAttribute('id');}
    for(const element of copy.querySelectorAll('label[for]'))element.removeAttribute('for');
    while(copy.firstChild)body.appendChild(copy.firstChild);
    panel.append(header,body);$('quickPanels').append(panel);this.quickWindows.set(index,panel);
    header.querySelector('.quick-close').addEventListener('click',()=>this.closeQuickPanel(index));
    header.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;this.bringQuickToFront(panel);
      const area=$('viewportArea').getBoundingClientRect(),r=panel.getBoundingClientRect();
      const dx=e.clientX-r.left,dy=e.clientY-r.top;header.setPointerCapture(e.pointerId);
      const move=ev=>{const x=Math.max(0,Math.min(area.width-panel.offsetWidth,ev.clientX-area.left-dx));const y=Math.max(0,Math.min(area.height-panel.offsetHeight,ev.clientY-area.top-dy));panel.style.left=x+'px';panel.style.top=y+'px';panel.style.right='auto';};
      const finish=()=>{header.removeEventListener('pointermove',move);header.removeEventListener('pointerup',finish);header.removeEventListener('pointercancel',finish);};
      header.addEventListener('pointermove',move);header.addEventListener('pointerup',finish);header.addEventListener('pointercancel',finish);
    });
    panel.addEventListener('pointerdown',()=>this.bringQuickToFront(panel));
    panel.addEventListener('input',e=>this.forwardQuickInput(e,'input'));
    panel.addEventListener('change',e=>this.forwardQuickInput(e,'change'));
    panel.addEventListener('click',e=>this.forwardQuickClick(e));
    this.syncQuickPanels();
  }
  bringQuickToFront(panel){panel.style.zIndex=String(++this.quickZ);}
  forwardQuickInput(event,type){
    const mirror=event.target.closest('[data-mirror-id]');if(!mirror||!mirror.matches('input,select,textarea'))return;
    const original=$(mirror.dataset.mirrorId);if(!original)return;
    if(type==='input'&&mirror.matches('input[data-num]'))formatLive(mirror);
    original.value=mirror.value;if(mirror.type==='checkbox')original.checked=mirror.checked;
    original.dispatchEvent(new Event(type,{bubbles:true}));
    this.syncQuickPanels();
  }
  forwardQuickClick(event){
    const del=event.target.closest('[data-delete-id]');
    if(del){const original=[...$('objectList').querySelectorAll('[data-delete-id]')].find(e=>e.dataset.deleteId===del.dataset.deleteId);original?.click();return;}
    const pick=event.target.closest('[data-select-id]');
    if(pick){const original=[...$('objectList').querySelectorAll('[data-select-id]')].find(e=>e.dataset.selectId===pick.dataset.selectId);original?.click();return;}
    const mirror=event.target.closest('button[data-mirror-id]');if(mirror)$(mirror.dataset.mirrorId)?.click();
  }
  syncQuickPanels(){
    if(!this.quickWindows?.size)return;
    for(const [index,panel]of this.quickWindows){
      for(const mirror of panel.querySelectorAll('[data-mirror-id]')){
        const original=$(mirror.dataset.mirrorId);if(!original)continue;
        if(mirror.matches('input,select,textarea')){
          if(mirror!==document.activeElement)mirror.value=original.value;
          if(mirror.type==='checkbox')mirror.checked=original.checked;
        }else if(mirror.dataset.mirrorId==='objectList')mirror.innerHTML=original.innerHTML;
        else if(!mirror.querySelector('input,select,button'))mirror.textContent=original.textContent;
      }
      const title=panel.querySelector('.quick-title');
      if(index===1&&title)title.textContent=`SCENE OBJECTS · ${$('objectCount').textContent}`;
    }
  }
  toggleMenu(force){''')
js=js.replace("setMode(mode){this.mode=mode;", "setMode(mode){this.mode=mode;$('snapToggle').classList.toggle('hidden',mode!=='2d');")
js=js.replace("list.innerHTML=entries.length?", "list.innerHTML=entries.length?")
js=js.replace(":'<div class=\"empty-scene-list\">Nema objekata na sceni.<small>Space → dodaj planetu, zvezdu, sat…</small></div>';", ":'<div class=\"empty-scene-list\">Nema objekata na sceni.<small>Space → dodaj planetu, zvezdu, sat…</small></div>';this.syncQuickPanels();")
# input/click snapping
js=js.replace("this.handleToolClick(view.fromScreen(x,y));return;", "this.handleToolClick(this.snap2d?view.findSnapPoint(x,y)?.pos||view.fromScreen(x,y):view.fromScreen(x,y));return;")
js=js.replace("can.addEventListener('pointermove',e=>{if(!view.drag)return;const rect=can.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top,d=view.drag;", "can.addEventListener('pointermove',e=>{const rect=can.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;if(this.snap2d&&this.mode==='2d'){view.snapHover=view.findSnapPoint(x,y);this.dirty2d=true;}if(!view.drag)return;const d=view.drag;")
js=js.replace("b.pos[axis]=d.origin[axis]+(axis===i?x-d.x:-(y-d.y))/view.ppu*this.settings.worldScale;this.invalidate(true);", "const proposed=d.origin[axis]+(axis===i?x-d.x:-(y-d.y))/view.ppu*this.settings.worldScale;b.pos[axis]=this.snap2d?view.snapAxis(axis,proposed):proposed;this.invalidate(true);")
js=js.replace("const up=()=>{if(view.drag?.type==='gizmo')", "can.addEventListener('pointerleave',()=>{view.snapHover=null;this.dirty2d=true;});\n  const up=()=>{if(view.drag?.type==='gizmo')")
(root/'src/app.js').write_text(js)
render=(root/'src/render2d.js').read_text()
render=render.replace("this.maximized=false;", "this.maximized=false;this.snapHover=null;")
render=render.replace(" const scaleKm=100/this.ppu*s.worldScale;", " if(this.app.snap2d&&this.snapHover){const p=this.snapHover.screen;ctx.strokeStyle='#c4fff3';ctx.lineWidth=1.6;ctx.beginPath();ctx.arc(p[0],p[1],8,0,Math.PI*2);ctx.moveTo(p[0]-13,p[1]);ctx.lineTo(p[0]+13,p[1]);ctx.moveTo(p[0],p[1]-13);ctx.lineTo(p[0],p[1]+13);ctx.stroke();}\n const scaleKm=100/this.ppu*s.worldScale;")
render=render.replace(" findNode(x,y){", ''' snapAxis(axis,value){
  const size=[this.app.settings.dimX,this.app.settings.dimY,this.app.settings.dimZ][axis],n=this.app.settings.lines,step=size/n,first=-size/2+step/2;
  return first+Math.max(0,Math.min(n-1,Math.round((value-first)/step)))*step;
 }
 findSnapPoint(x,y){
  const s=this.app.settings,dim=[s.dimX,s.dimY,s.dimZ],n=s.lines,[i,j]=AXES[this.kind],at=this.fromScreen(x,y),stepI=dim[i]/n,stepJ=dim[j]/n,firstI=-dim[i]/2+stepI/2,firstJ=-dim[j]/2+stepJ/2;
  const ai=Math.max(0,Math.min(n-1,Math.round((at[i]-firstI)/stepI))),aj=Math.max(0,Math.min(n-1,Math.round((at[j]-firstJ)/stepJ)));
  let nearest=null;
  // Evaluate a local neighbourhood of actual displayed (deformed) grid intersections.
  for(let a=Math.max(0,ai-3);a<=Math.min(n-1,ai+3);a++)for(let b=Math.max(0,aj-3);b<=Math.min(n-1,aj+3);b++){
   const pos=[0,0,0];pos[i]=firstI+a*stepI;pos[j]=firstJ+b*stepJ;
   const d=visualDisplacement(pos,this.app.bodies,s.amplifier,dim),screen=this.screen(pos.map((v,k)=>v+d[k]));
   const distance=Math.hypot(x-screen[0],y-screen[1]);
   if(!nearest||distance<nearest.distance)nearest={pos,screen,distance};
  }
  return nearest;
 }
 findNode(x,y){''')
(root/'src/render2d.js').write_text(render)
package=(root/'package.json').read_text().replace('0.2.2','0.3.0')
(root/'package.json').write_text(package)
print('patched',len(html),len(js),len(render),len(css))
