'use strict';

(() => {
  const {sin,cos,PI,min,max,abs,hypot,exp} = Math;
  const el = id => document.getElementById(id);
  const stage = el('stage'), canvas = el('world'), pins = el('pins'), list = el('list');
  const {giftIds,stackIds,photoIds,parcels,giftTags} = sceneData;
  const gifts = new Map(parcels.filter(o=>giftIds.includes(o.id)).map(o=>[o.id,o]));
  const giftNumbers = new Map(giftIds.map((id,index)=>[id,index+1]));
  const giftsByPhoto = new Map(photoIds.map(id=>[id,[]]));
  for (const gift of gifts.values()) giftsByPhoto.get(gift.f)?.push(gift);
  const photoURL = id => `assets/photos/IMG_79${id}.jpg`;
  const clamp = (value,low,high) => min(high,max(low,value));
  const home = {az:-.07,el:.54,span:790,target:[-53,220,52]};
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let current = {...home}, goal = {...home};
  let width = 0, height = 0;
  let selected = giftIds[0], mode = 'room', tree = true, numbers = true, photo = false, following = false;
  let renderer, request = 0, lastTime = 0, drawnCamera, renderedKey = '';
  let refreshPins = true, redraw = true;
  const pointers = new Map();
  let gesture, wheelTimer = 0;
  const pinNodes = new Map();

  for (const id of giftIds) {
    const gift = gifts.get(id);
    const number = giftNumbers.get(id);
    list.add(new Option(`#${number} · ${gift.group}`,id));
    const pin = document.createElement('button');
    pin.className = 'pin';
    pin.textContent = number;
    pin.setAttribute('aria-label',`Select gift ${number}`);
    pin.onclick = () => choose(id);
    pin.hidden = true;
    pins.append(pin);
    pinNodes.set(id,pin);
  }

  function camera(state) {
    const a = state.az, e = state.el;
    return {...state,width,height,scale:min(width,height/.92)/state.span,
      right:[cos(a),0,sin(a)],up:[sin(a)*sin(e),cos(e),-cos(a)*sin(e)],
      front:[-sin(a)*cos(e),sin(e),cos(a)*cos(e)]};
  }

  function schedule() {
    if (!request && renderer && !photo && width && height) request = requestAnimationFrame(draw);
  }

  function draw(now) {
    request = 0;
    if (!renderer || photo || !width || !height) return;
    const dt = lastTime ? min(50,now-lastTime) : 16;
    lastTime = now;
    const mix = 1-exp(-dt/(pointers.size?32:58));
    const approach = (a,b) => a+(b-a)*mix;
    const changed = abs(goal.az-current.az)>.00025 || abs(goal.el-current.el)>.00025 ||
      abs(goal.span-current.span)>.04 || goal.target.some((v,i)=>abs(v-current.target[i])>.03);
    if (changed && !motion.matches) {
      current = {az:approach(current.az,goal.az),el:approach(current.el,goal.el),
        span:approach(current.span,goal.span),target:goal.target.map((v,i)=>approach(current.target[i],v))};
    } else {
      current = {...goal};
    }
    const nextCamera = camera(current);
    const key = [nextCamera.az,nextCamera.el,nextCamera.span,...nextCamera.target,width,height].join(',');
    const showTree = tree && mode==='room';
    if (redraw || key!==renderedKey) {
      renderer.render(nextCamera,mode,showTree,selected);
      drawnCamera = nextCamera;
      renderedKey = key;
      redraw = false;
      refreshPins = true;
    }
    const moving = (changed&&!motion.matches)||pointers.size>0||wheelTimer!==0;
    if (moving) {
      pins.hidden = true;
    } else if (refreshPins) {
      paintPins(showTree);
      refreshPins = false;
    }
    if (changed && !motion.matches) schedule();
    else lastTime = 0;
  }

  function paintPins(showTree) {
    pins.hidden = !numbers;
    if (!numbers) return;
    const marked = [];
    const visible = new Set();
    const candidates = renderer.pinPositions(drawnCamera,mode,showTree,selected);
    candidates.sort((a,b) => (a.id===selected?-1:b.id===selected?1:a.score-b.score));
    for (const {id,x,y} of candidates) {
      if (x<13||x>width-13||y<13||y>height-13||marked.some(([a,b])=>hypot(a-x,b-y)<28)) continue;
      const node = pinNodes.get(id);
      visible.add(id);
      node.hidden = false;
      node.classList.toggle('sel',id===selected);
      node.style.transform = `translate(${x-13}px,${y-13}px)`;
      marked.push([x,y]);
    }
    for (const [id,pin] of pinNodes) if (!visible.has(id)) pin.hidden = true;
  }

  function resize() {
    width = stage.clientWidth;
    height = stage.clientHeight;
    if (renderer && width && height) {
      const ratio = min(window.devicePixelRatio||1,2,Math.sqrt(2600000/(width*height)));
      const w = max(1,Math.round(width*ratio)), h = max(1,Math.round(height*ratio));
      if (canvas.width!==w) canvas.width=w;
      if (canvas.height!==h) canvas.height=h;
      redraw = true;
      schedule();
    }
    sizePhoto();
  }

  function startRenderer() {
    try {
      renderer = TreeScene.create(canvas);
      canvas.hidden = false;
      el('hint').hidden = el('preview').hidden = true;
      el('zoom').hidden = photo;
      resize();
    } catch (error) {
      renderer = null;
      console.warn('Unable to start the 3D scene',error);
      el('hint').textContent = 'The 3D view could not start. Gift photos are still available.';
      el('zoom').hidden = true;
    }
  }

  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();
    renderer = drawnCamera = null;
    canvas.hidden = pins.hidden = el('zoom').hidden = true;
    el('preview').hidden = el('hint').hidden = false;
    el('hint').textContent = 'The 3D view was interrupted. Gift photos are still available.';
  });
  canvas.addEventListener('webglcontextrestored',startRenderer);

  function sizePhoto() {
    const image = el('ref');
    const ready = image.complete && image.naturalWidth > 0;
    el('spots').hidden = !photo || !ready;
    if (photo && ready) {
      el('pic').style.width = `${min(width,height*image.naturalWidth/image.naturalHeight)}px`;
    }
  }

  function photoPin(record,interactive) {
    const pin = document.createElement(interactive?'button':'span');
    const number = giftNumbers.get(record.id);
    pin.className = `pin${interactive&&record.id===selected?' sel':''}`;
    pin.textContent = number;
    pin.style.left = record.u+'%';
    pin.style.top = record.v+'%';
    if (interactive) {
      pin.setAttribute('aria-label',`Select gift ${number}`);
      pin.onclick = () => choose(record.id);
    }
    return pin;
  }

  function updatePhoto() {
    const hasPhoto = gifts.get(selected).f != null;
    el('view').disabled = !hasPhoto;
    if (!hasPhoto) photo = false;
    el('photo').hidden = !photo;
    el('zoom').hidden = photo || !renderer;
    canvas.tabIndex = photo ? -1 : 0;
    el('view').textContent = photo?'3D view':'Photo';
    el('view').setAttribute('aria-pressed',photo);
    if (!photo) { refreshPins = true; schedule(); return; }
    pins.hidden = true;
    const record = gifts.get(selected), image = el('ref');
    const source = photoURL(record.f);
    if (image.getAttribute('src')!==source) image.src=source;
    sizePhoto();
    const candidates = [record,...giftsByPhoto.get(record.f).filter(g=>g.id!==selected)];
    const shown = [];
    el('spots').replaceChildren();
    for (const gift of candidates) {
      if (shown.some(g=>hypot(g.u-gift.u,g.v-gift.v)<6)) continue;
      el('spots').append(photoPin(gift,true));
      shown.push(gift);
    }
  }

  function update() {
    const gift = gifts.get(selected);
    list.value = selected;
    el('desc').textContent = `#${giftNumbers.get(selected)} · ${gift.group} — ${gift.n}`;
    el('tree').textContent = tree?'Hide tree':'Show tree';
    el('tree').setAttribute('aria-pressed',tree);
    for (const [id,active] of [['spread',mode==='spread'],['solo',mode==='solo'],['findtwo',mode==='stack'],['labels',numbers]]) {
      el(id).setAttribute('aria-pressed',active);
    }
    refreshPins = redraw = true;
    updatePhoto();
    schedule();
  }

  function shortestAngle(a) {
    return current.az+Math.atan2(sin(a-current.az),cos(a-current.az));
  }

  function preset(az,el,span,target) {
    goal = {az:shortestAngle(az),el,span,target};
    schedule();
  }

  function frameGift(id,solo = false) {
    const g = gifts.get(id);
    const height = g.h+([15,37,38,39,46,51,52,53,60].includes(id)?14:0);
    return {span:max(g.w,g.d,height)*1.95,
      target:[solo?0:g.x,(solo?0:g.y)+height*.53,solo?0:g.z]};
  }

  function fitSelected(solo = false) {
    const fit = frameGift(selected,solo);
    goal = {...goal,...fit};
  }

  function showGiftTag(id) {
    const tag = giftTags[id];
    el('gift-tag-card').hidden = !tag;
    if (!tag) return;
    el('gift-tag-title').textContent = `Gift #${giftNumbers.get(id)}`;
    el('gift-tag-from-heading').textContent = tag.closing ?? 'From';
    for (const field of ['to','from']) {
      el(`gift-tag-${field}-row`).hidden = !tag[field];
      el(`gift-tag-${field}`).textContent = tag[field] ?? '';
    }
    const message = el('gift-tag-message');
    message.hidden = !tag.message;
    message.textContent = tag.message ?? '';
  }

  function choose(id) {
    if (!gifts.has(id)) return;
    showGiftTag(id);
    if (selected===id) return;
    selected = id;
    if (mode==='stack' && !stackIds.includes(id)) { mode = 'room'; following = true; }
    if (following || mode==='solo') fitSelected(mode==='solo');
    update();
  }

  function roomView(az,el,showTree) {
    tree = showTree;
    mode = 'room';
    photo = following = false;
    preset(az,el,showTree?home.span:690,showTree?home.target:[-55,65,57]);
    update();
  }

  function zoom(factor,x=width/2,y=height/2,panX=0,panY=0) {
    const view = camera(goal), span = clamp(goal.span*factor,mode==='stack'?12:22,3200);
    const anchorX = x-width/2, anchorY = height/2-y;
    const delta = (goal.span-span)/(min(width,height/.92)||1);
    const nextScale = view.scale*goal.span/span;
    goal.target = goal.target.map((v,i)=>v+(anchorX*delta-panX/nextScale)*view.right[i]+
      (anchorY*delta+panY/nextScale)*view.up[i]);
    goal.span=span;
    if (panX||panY||abs(anchorX)>1||abs(anchorY)>1) following=false;
    schedule();
  }

  function orbit(dx,dy) {
    goal.az += dx;
    goal.el = clamp(goal.el+dy,.07,PI/2);
    schedule();
  }

  el('home').onclick = () => roomView(home.az,home.el,true);
  el('back').onclick = () => roomView(home.az+PI,.88,false);
  el('topview').onclick = () => roomView(0,PI/2,false);
  el('tree').onclick = () => roomView(goal.az,goal.el,!tree);
  el('spread').onclick = () => {
    if (mode==='spread') { roomView(home.az,home.el,tree); return; }
    mode='spread'; photo=following=false;
    preset(0,1.43,1330,[0,38,-27]);
    update();
  };
  el('solo').onclick = () => {
    if (mode==='solo') { roomView(home.az,home.el,tree); return; }
    mode='solo'; photo=following=false;
    const {span,target} = frameGift(selected,true);
    preset(-.45,.58,span,target);
    update();
  };
  el('focus').onclick = () => {
    mode='room'; tree=photo=false; following=true;
    if (goal.el>1.2) goal.el=.62;
    fitSelected();
    update();
  };
  el('findtwo').onclick = () => {
    mode='stack'; photo=true; following=false;
    selected=8;
    showGiftTag(selected);
    preset(-1.39,.32,100,[-27,11,100]);
    update();
  };
  el('labels').onclick = () => { numbers=!numbers; update(); };
  el('left').onclick = () => orbit(-PI/4,0);
  el('right').onclick = () => orbit(PI/4,0);
  el('plus').onclick = () => zoom(.8);
  el('minus').onclick = () => zoom(1.25);
  el('view').onclick = () => { photo=!photo; updatePhoto(); };
  const step = n => choose(giftIds[(giftIds.indexOf(selected)+n+giftIds.length)%giftIds.length]);
  el('prev').onclick = () => step(-1);
  el('next').onclick = () => step(1);
  list.onchange = () => choose(Number(list.value));
  el('ref').addEventListener('load',sizePhoto);

  function local(e) {
    const bounds = stage.getBoundingClientRect();
    return {x:e.clientX-bounds.left-stage.clientLeft,y:e.clientY-bounds.top-stage.clientTop};
  }

  const arrowDirections = new Map([
    ['ArrowLeft',[-1,0]],['ArrowRight',[1,0]],['ArrowUp',[0,-1]],['ArrowDown',[0,1]]
  ]);
  canvas.addEventListener('keydown',e=>{
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const direction = arrowDirections.get(e.key);
    if (direction) {
      e.preventDefault();
      const [x,y] = direction;
      if (e.shiftKey) zoom(1,width/2,height/2,x*24,y*24);
      else orbit(x*.14,-y*.14);
    } else if (e.key==='+' || e.key==='=' || e.key==='-') {
      e.preventDefault();
      zoom(e.key==='-' ? 1.25 : .8);
    }
  });
  canvas.addEventListener('wheel',e=>{
    if (!renderer || photo) return;
    e.preventDefault();
    const p = local(e);
    const delta = e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?height:1);
    zoom(exp(clamp(delta*.0014,-.36,.36)),p.x,p.y);
    clearTimeout(wheelTimer);
    wheelTimer=setTimeout(()=>{ wheelTimer=0; schedule(); },90);
  },{passive:false});

  function pointerDown(e) {
    if (!renderer || photo || (e.button!==0 && e.button!==1 && e.button!==2)) return;
    if (e.target!==canvas && !e.target.matches('#pins .pin')) return;
    if (pointers.size>=2) return;
    const p = local(e);
    pointers.set(e.pointerId,p);
    if (pointers.size===1) {
      gesture={start:p,drag:false,pan:e.button!==0||e.shiftKey,pin:e.target.closest('.pin')};
      if (e.button===0 && !gesture.pin) canvas.focus({preventScroll:true});
      // The pin keeps its native click unless the gesture turns into a drag.
      if (!gesture.pin) stage.setPointerCapture(e.pointerId);
    } else {
      gesture.drag=true;
      for (const id of pointers.keys()) stage.setPointerCapture(id);
      stage.classList.add('dragging');
      schedule();
    }
  }

  function pointerMove(e) {
    const before = pointers.get(e.pointerId);
    if (!before || !gesture) return;
    const p = local(e);
    const other = [...pointers.entries()].find(([id])=>id!==e.pointerId)?.[1];
    if (!gesture.drag && hypot(p.x-gesture.start.x,p.y-gesture.start.y)<5) return;
    if (!gesture.drag) {
      gesture.drag=true;
      stage.setPointerCapture(e.pointerId);
      stage.classList.add('dragging');
    }
    pointers.set(e.pointerId,p);
    if (other) {
      const prevDistance = hypot(before.x-other.x,before.y-other.y), nextDistance = hypot(p.x-other.x,p.y-other.y);
      zoom(max(6,prevDistance)/max(6,nextDistance),(before.x+other.x)/2,(before.y+other.y)/2,
        (p.x-before.x)/2,(p.y-before.y)/2);
    } else if (gesture.pan) {
      zoom(1,width/2,height/2,p.x-before.x,p.y-before.y);
    } else {
      orbit((p.x-before.x)*.008,(before.y-p.y)*.008);
    }
  }

  function pointerEnd(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (renderer && e.type==='pointerup' && gesture && !gesture.drag && !gesture.pan && !gesture.pin && drawnCamera) {
      const {x,y} = local(e);
      if (x>=0 && x<width && y>=0 && y<height) choose(renderer.pick(drawnCamera,mode,tree&&mode==='room',selected,x,y));
    }
    if (!pointers.size) {
      gesture=null;
      stage.classList.remove('dragging');
    }
    schedule();
  }

  stage.addEventListener('pointerdown',pointerDown);
  stage.addEventListener('pointermove',pointerMove);
  stage.addEventListener('pointerup',pointerEnd);
  stage.addEventListener('pointercancel',pointerEnd);
  stage.addEventListener('lostpointercapture',pointerEnd);
  stage.addEventListener('contextmenu',e=>{ if (e.target===canvas) e.preventDefault(); });

  const menu = el('shots'), dialog = el('audit'), galleryImage = el('snap'), galleryPins = el('shot-spots');
  for (const id of photoIds) menu.add(new Option('IMG_79'+id,id));
  function updateGalleryPins() {
    galleryPins.hidden = !galleryImage.complete || !galleryImage.naturalWidth;
  }
  galleryImage.addEventListener('load',updateGalleryPins);
  function openShot(id) {
    menu.value = id;
    galleryImage.src = photoURL(id);
    galleryPins.replaceChildren(...giftsByPhoto.get(id).map(gift=>photoPin(gift,false)));
    updateGalleryPins();
  }
  menu.onchange = () => openShot(Number(menu.value));
  el('gallery').onclick = () => { openShot(gifts.get(selected).f ?? photoIds[0]); dialog.showModal(); };
  el('closeaudit').onclick = () => dialog.close();
  for (const [id,step] of [['earlier',-1],['later',1]]) el(id).onclick = () =>
    openShot(photoIds[(photoIds.indexOf(Number(menu.value))+step+photoIds.length)%photoIds.length]);

  new ResizeObserver(resize).observe(stage);
  startRenderer();
  update();
})();
