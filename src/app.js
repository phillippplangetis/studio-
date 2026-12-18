const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const psdEngine=window.agPsd;if(psdEngine)psdEngine.initializeCanvas((w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c});
const state={w:1200,h:800,layers:[],active:null,tool:'move',color:'#efeff1',size:18,opacity:100,zoom:80,undo:[],redo:[],dirty:false,doc:'Untitled project',selection:null,cloneSource:null};
const stack=$('#canvasStack'),work=$('#workarea'),toastEl=$('#toast');let toastTimer;const emptyAdjustments=()=>({brightness:0,contrast:0,saturation:0,blur:0,sepia:0,grayscale:0,invert:0});function filterString(a={}){return `brightness(${Math.max(0,100+(a.brightness||0))}%) contrast(${Math.max(0,100+(a.contrast||0))}%) saturate(${Math.max(0,100+(a.saturation||0))}%) blur(${a.blur||0}px) sepia(${a.sepia||0}%) grayscale(${a.grayscale||0}%) invert(${a.invert||0}%)`}
let autosaveDbPromise=null,autosaveTimer=0,autosaveRevision=0;function autosaveDb(){if(!('indexedDB'in window))return Promise.resolve(null);if(!autosaveDbPromise)autosaveDbPromise=new Promise(resolve=>{const req=indexedDB.open('studio-web-local',1);req.onupgradeneeded=()=>req.result.createObjectStore('sessions');req.onsuccess=()=>resolve(req.result);req.onerror=()=>resolve(null)});return autosaveDbPromise}function canvasBlob(canvas){return new Promise(resolve=>canvas.toBlob(resolve,'image/png'))}function scheduleAutosave(){clearTimeout(autosaveTimer);const revision=++autosaveRevision;autosaveTimer=setTimeout(()=>persistAutosave(revision),1300)}async function persistAutosave(revision){try{const db=await autosaveDb();if(!db||revision!==autosaveRevision)return;const layers=[];for(const l of state.layers)layers.push({id:l.id,name:l.name,visible:l.visible,opacity:l.opacity,blend:l.blend,adjustments:{...l.adjustments},kind:l.kind,meta:l.meta?structuredClone(l.meta):null,editMask:l.editMask,image:await canvasBlob(l.canvas),mask:l.mask?await canvasBlob(l.mask):null});if(revision!==autosaveRevision)return;const doc={width:state.w,height:state.h,name:state.doc,active:state.active,layers,savedAt:Date.now()};const tx=db.transaction('sessions','readwrite');tx.objectStore('sessions').put(doc,'last');tx.onerror=()=>toast('Local autosave failed; use Save .studio to keep a copy')}catch(err){console.warn('Local autosave unavailable',err);toast('Local autosave unavailable; save a .studio copy')}}async function recoverAutosave(){try{const revision=autosaveRevision,db=await autosaveDb();if(!db||revision!==autosaveRevision)return;const saved=await new Promise(resolve=>{const req=db.transaction('sessions','readonly').objectStore('sessions').get('last');req.onsuccess=()=>resolve(req.result);req.onerror=()=>resolve(null)});if(revision!==autosaveRevision||!saved?.layers?.length)return;if(!confirm(`Restore the last local session “${saved.name||'Untitled project'}”? This data stays in this browser.`)){scheduleAutosave();return}const layers=[];for(const item of saved.layers){const c=document.createElement('canvas');c.width=saved.width;c.height=saved.height;c.getContext('2d').drawImage(await createImageBitmap(item.image),0,0);let mask=null;if(item.mask){mask=document.createElement('canvas');mask.width=saved.width;mask.height=saved.height;mask.getContext('2d').drawImage(await createImageBitmap(item.mask),0,0)}layers.push({...item,canvas:c,mask,adjustments:{...emptyAdjustments(),...item.adjustments}})}state.w=saved.width;state.h=saved.height;state.doc=saved.name||'Untitled project';state.layers=layers;state.active=saved.active||layers[0].id;state.undo=[];state.redo=[];state.dirty=false;$('#docName').value=state.doc;render();toast('Last local session restored')}catch(err){console.warn('Could not restore local session',err)}}
function toast(msg){toastEl.textContent=msg;toastEl.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastEl.classList.remove('show'),Math.max(1900,Math.min(5000,msg.length*45)))}
function makeLayer(name='Layer'){let c=document.createElement('canvas');c.width=state.w;c.height=state.h;let layer={id:crypto.randomUUID(),name,canvas:c,visible:true,opacity:100,blend:'source-over',mask:null,editMask:false,adjustments:emptyAdjustments(),kind:'raster',meta:null};state.layers.unshift(layer);state.active=layer.id;render();return layer}
function active(){return state.layers.find(l=>l.id===state.active)}
function render(){if(!state.selection&&!down&&!polygonPoints.length)$('#selectionOutline')?.remove();stack.style.width=`${state.w*state.zoom/100}px`;stack.style.height=`${state.h*state.zoom/100}px`;let live=new Set(state.layers.map(l=>l.id));for(let el of [...stack.children])if(!live.has(el.dataset.layerId)&&!el.dataset.selectionOverlay)el.remove();for(let [i,l] of [...state.layers].reverse().entries()){let c=stack.querySelector(`canvas[data-layer-id="${l.id}"]`);if(!c){c=document.createElement('canvas');c.dataset.layerId=l.id;stack.append(c)}if(c.width!==state.w)c.width=state.w;if(c.height!==state.h)c.height=state.h;c.style.width=`${state.w*state.zoom/100}px`;c.style.height=`${state.h*state.zoom/100}px`;c.style.opacity=l.visible?l.opacity/100:0;c.style.zIndex=String(i);c.style.mixBlendMode=l.blend==='source-over'?'normal':l.blend;c.style.filter=filterString(l.adjustments);let cx=c.getContext('2d');cx.clearRect(0,0,state.w,state.h);cx.globalCompositeOperation='source-over';cx.drawImage(l.canvas,0,0);if(l.mask){cx.globalCompositeOperation='destination-in';cx.drawImage(l.mask,0,0);cx.globalCompositeOperation='source-over'}}$('#canvasWidth').value=state.w;$('#canvasHeight').value=state.h;$('#statusDimensions').textContent=`${state.w} × ${state.h} px`;if(active()){$('#blendMode').value=active().blend||'source-over';$('#layerOpacity').value=active().opacity;$('#layerOpacityValue').value=active().opacity+'%'}$('#welcome').classList.toggle('hidden',state.layers.length>0);if(typeof syncAdjustControls==='function')syncAdjustControls();drawLayerList();$('#dirty').classList.toggle('on',state.dirty)}
function drawLayerList(){let list=$('#layerList');list.innerHTML='';for(let l of state.layers){let row=document.createElement('div');row.className='layer-row'+(l.id===state.active?' selected':'');row.dataset.id=l.id;let vis=document.createElement('button');vis.className='vis';vis.textContent=l.visible?'◉':'○';vis.title='Toggle visibility';let thumb=document.createElement('canvas');thumb.className='layer-thumb';thumb.width=76;thumb.height=68;thumb.getContext('2d').drawImage(l.canvas,0,0,76,68);let name=document.createElement('span');name.className='layer-name';name.textContent=l.name;row.append(vis,thumb,name);list.append(row)}}
function markDirty(){state.dirty=true;$('#dirty').classList.add('on');scheduleAutosave()}function trackHistory(list,s){s.bytes=s.w*s.h*4*s.layers.reduce((n,l)=>n+1+(l.mask?1:0),0);list.push(s);let bytes=list.reduce((n,x)=>n+x.bytes,0);while(list.length>1&&(list.length>12||bytes>134217728)){bytes-=list.shift().bytes}}function snapshot(){let s={w:state.w,h:state.h,layers:state.layers.map(l=>({id:l.id,name:l.name,visible:l.visible,opacity:l.opacity,blend:l.blend||'source-over',data:l.canvas.toDataURL(),mask:l.mask?.toDataURL()||null,editMask:l.editMask,adjustments:{...l.adjustments},kind:l.kind,meta:l.meta?structuredClone(l.meta):null})),active:state.active};trackHistory(state.undo,s);state.redo=[]}
function restore(s){state.w=s.w;state.h=s.h;state.layers=s.layers.map(x=>{let c=document.createElement('canvas');c.width=s.w;c.height=s.h;let ctx=c.getContext('2d'),im=new Image;im.onload=()=>{ctx.drawImage(im,0,0);render()};im.src=x.data;let mask=null;if(x.mask){mask=document.createElement('canvas');mask.width=s.w;mask.height=s.h;let mi=new Image;mi.onload=()=>{mask.getContext('2d').drawImage(mi,0,0);render()};mi.src=x.mask}return{id:x.id,name:x.name,visible:x.visible,opacity:x.opacity,blend:x.blend||'source-over',canvas:c,mask,editMask:x.editMask||false,adjustments:{...emptyAdjustments(),...x.adjustments},kind:x.kind||'raster',meta:x.meta||null}});state.active=s.active;render();markDirty()}
function historyMove(from,to){if(!from.length)return;trackHistory(to,{w:state.w,h:state.h,layers:state.layers.map(l=>({id:l.id,name:l.name,visible:l.visible,opacity:l.opacity,blend:l.blend||'source-over',data:l.canvas.toDataURL(),mask:l.mask?.toDataURL()||null,editMask:l.editMask,adjustments:{...l.adjustments},kind:l.kind,meta:l.meta?structuredClone(l.meta):null})),active:state.active});restore(from.pop())}
function docCreate(w=1200,h=800){if(!Number.isFinite(w)||!Number.isFinite(h)||w<1||h<1||w>6000||h>6000)return toast('Canvas dimensions must be 1–6000 px');state.w=w;state.h=h;state.layers=[];state.undo=[];state.redo=[];state.selection=null;state.cloneSource=null;polygonPoints=[];$('#selectionOutline')?.remove();state.dirty=false;makeLayer('Background');let ctx=active().canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);active().name='Background';state.active=active().id;state.doc='Untitled project';$('#docName').value=state.doc;render();toast('New canvas created')}
function point(e){let r=stack.getBoundingClientRect();return{x:Math.floor((e.clientX-r.left)*state.w/r.width),y:Math.floor((e.clientY-r.top)*state.h/r.height)}}
let down=false,start=null,last=null,selectionPoints=null,polygonPoints=[],cloneBase=null,cloneOffset=null,selectionOriginal=null,cloneDestinationBase=null,clonePatchCanvas=null,cloneDestPatchCanvas=null,pointerSavedContext=false;const selectionTestCtx=document.createElement('canvas').getContext('2d');
function fillAt(x,y){let layer=active();if(!layer||(state.selection&&!selectionContains(x,y)))return;if(state.selection?.feather&&state.w*state.h>4000000)return toast('Feathered selections are limited to 4 megapixels for browser memory safety');let c=layer.editMask&&layer.mask?layer.mask:layer.canvas,ctx=c.getContext('2d'),im=ctx.getImageData(0,0,state.w,state.h),d=im.data,k=(y*state.w+x)*4,old=[d[k],d[k+1],d[k+2],d[k+3]],hex=state.color,nw=[parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16),255];if(old.every((v,i)=>v===nw[i]))return;snapshot();let fillOriginal=null;if(state.selection?.feather){fillOriginal=document.createElement('canvas');fillOriginal.width=state.w;fillOriginal.height=state.h;fillOriginal.getContext('2d').drawImage(c,0,0)}let todo=[[x,y]],seen=new Uint8Array(state.w*state.h);while(todo.length){let [a,b]=todo.pop(),p=b*state.w+a;if(a<0||b<0||a>=state.w||b>=state.h||seen[p]||(state.selection&&!selectionContains(a,b)))continue;let q=p*4;if(d[q]!==old[0]||d[q+1]!==old[1]||d[q+2]!==old[2]||d[q+3]!==old[3])continue;seen[p]=1;d[q]=nw[0];d[q+1]=nw[1];d[q+2]=nw[2];d[q+3]=255;todo.push([a+1,b],[a-1,b],[a,b+1],[a,b-1])}ctx.putImageData(im,0,0);if(fillOriginal)featherSelection(c,fillOriginal,state.selection);markDirty();render()}
const shapeNames={rect:'Rectangle',roundRect:'Rounded rectangle',ellipse:'Ellipse',diamond:'Diamond',octagon:'Octagon'};
const shapePicker=$('#toolShape');
function shapePath(shape,a,b){
  const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);
  const w=Math.abs(b.x-a.x),h=Math.abs(b.y-a.y);
  const path=new Path2D();
  if(shape==='ellipse'){
    path.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,Math.PI*2);
  }else if(shape==='roundRect'){
    const rx=w*.18,ry=h*.18;
    path.moveTo(x+rx,y);
    path.lineTo(x+w-rx,y);
    path.quadraticCurveTo(x+w,y,x+w,y+ry);
    path.lineTo(x+w,y+h-ry);
    path.quadraticCurveTo(x+w,y+h,x+w-rx,y+h);
    path.lineTo(x+rx,y+h);
    path.quadraticCurveTo(x,y+h,x,y+h-ry);
    path.lineTo(x,y+ry);
    path.quadraticCurveTo(x,y,x+rx,y);
    path.closePath();
  }else if(shape==='diamond'||shape==='octagon'){
    const vertices=shape==='diamond'
      ? [[.5,0],[1,.5],[.5,1],[0,.5]]
      : [[.3,0],[.7,0],[1,.3],[1,.7],[.7,1],[.3,1],[0,.7],[0,.3]];
    const [[firstX,firstY],...rest]=vertices;
    path.moveTo(x+firstX*w,y+firstY*h);
    for(const [vx,vy] of rest)path.lineTo(x+vx*w,y+vy*h);
    path.closePath();
  }else{
    path.rect(x,y,w,h);
  }
  return path;
}

function selectionPathFor(tool,points,a,b){
  if(tool==='select'||tool==='ellipseSelect'){
    return shapePath(tool==='ellipseSelect'?'ellipse':shapePicker.value,a,b);
  }
  if(points.length<3)return null;
  const path=new Path2D();
  path.moveTo(points[0].x,points[0].y);
  for(const p of points.slice(1))path.lineTo(p.x,p.y);
  path.closePath();
  return path;
}
function wandRegion(image,x,y,tolerance){
  const {width:w,height:h,data}=image;
  const seed=y*w+x, sample=seed*4;
  const selected=new Uint8Array(w*h);
  const queue=new Uint32Array(w*h);
  let head=0,tail=0,left=x,right=x,top=y,bottom=y;
  function visit(i){
    if(selected[i])return;
    const pixel=i*4;
    for(let channel=0;channel<4;channel++){
      if(channel<3&&!data[pixel+3]&&!data[sample+3])continue;
      if(Math.abs(data[pixel+channel]-data[sample+channel])>tolerance){
        selected[i]=2;
        return;
      }
    }
    selected[i]=1;
    queue[tail++]=i;
  }
  visit(seed);
  while(head<tail){
    const i=queue[head++],px=i%w,py=Math.floor(i/w);
    left=Math.min(left,px);
    right=Math.max(right,px);
    top=Math.min(top,py);
    bottom=Math.max(bottom,py);
    if(px>0)visit(i-1);
    if(px<w-1)visit(i+1);
    if(py>0)visit(i-w);
    if(py<h-1)visit(i+w);
  }
  const path=new Path2D();
  let runs=0;
  for(let row=top;row<=bottom;row++){
    for(let col=left;col<=right;){
      if(selected[row*w+col]!==1){col++;continue;}
      const start=col++;
      while(col<=right&&selected[row*w+col]===1)col++;
      if(++runs>50000)return null;
      path.rect(start,row,col-start,1);
    }
  }
  return {x:left,y:top,w:right-left+1,h:bottom-top+1,path,count:tail};
}

function selectWithWand(point,layer){
  if(!layer||point.x<0||point.y<0||point.x>=state.w||point.y>=state.h)return;
  if(state.w*state.h>4000000)return toast('Magic Wand works on canvases up to 4 megapixels');
  const tolerance=Math.max(0,Math.min(255,Number($('#wandTolerance')?.value??32)));
  const image=layer.canvas.getContext('2d').getImageData(0,0,state.w,state.h);
  const region=wandRegion(image,point.x,point.y,tolerance);
  if(!region)return toast('Selection is too complex. Try a different tolerance or sample point.');
  state.selection={...region,shape:'wand',inverted:false,feather:0};
  polygonPoints=[];
  drawSelection(point,point);
  toast(`Selected ${region.count.toLocaleString()} connected pixels`);
}

function levelsLookup(black,white,gamma){
  return Uint8ClampedArray.from({length:256},(_,value)=>{
    const normalized=Math.max(0,Math.min(1,(value-black)/(white-black)));
    return 255*Math.pow(normalized,1/gamma);
  });
}

function applyLevels(){
  const layer=active();
  if(!layer)return toast('Select a layer first');
  if(layer.kind!=='raster')return toast('Levels applies to raster layers');
  const inputs=['#levelsBlack','#levelsGamma','#levelsWhite'].map(selector=>$(selector));
  for(const input of inputs)if(!input.reportValidity())return;
  const [black,gamma,white]=inputs.map(input=>input.valueAsNumber);
  if(black>=white)return toast('The black point must be below the white point');
  if(black===0&&white===255&&gamma===1)return;
  const lookup=levelsLookup(black,white,gamma);
  const ctx=layer.canvas.getContext('2d');
  const image=ctx.getImageData(0,0,state.w,state.h),data=image.data;
  snapshot();
  for(let i=0;i<data.length;i+=4){
    data[i]=lookup[data[i]];
    data[i+1]=lookup[data[i+1]];
    data[i+2]=lookup[data[i+2]];
  }
  ctx.putImageData(image,0,0);
  markDirty();
  render();
  toast('Levels applied to the selected layer');
}

function selectionContains(x,y){const s=state.selection;if(!s)return true;const inside=selectionTestCtx.isPointInPath(s.path,x,y);return s.inverted?!inside:inside}function clipToSelection(ctx){const s=state.selection;if(!s)return;if(s.feather>0)return;if(!s.inverted){ctx.clip(s.path);return}const p=new Path2D;p.rect(0,0,state.w,state.h);p.addPath(s.path);ctx.clip(p,'evenodd')}function featherSelection(target,original,selection){if(!original||!selection?.feather)return;const mask=document.createElement('canvas');mask.width=state.w;mask.height=state.h;const m=mask.getContext('2d');m.fillStyle='#fff';if(selection.inverted){m.fillRect(0,0,state.w,state.h);m.globalCompositeOperation='destination-out'}m.fill(selection.path);const soft=document.createElement('canvas');soft.width=state.w;soft.height=state.h;const sm=soft.getContext('2d');sm.filter=`blur(${selection.feather}px)`;sm.drawImage(mask,0,0);const old=original.getContext('2d').getImageData(0,0,state.w,state.h).data,next=target.getContext('2d').getImageData(0,0,state.w,state.h),alpha=sm.getImageData(0,0,state.w,state.h).data,d=next.data;for(let i=0;i<d.length;i+=4){const a=alpha[i]/255;if(a>=0.999)continue;if(a<=0){d[i]=old[i];d[i+1]=old[i+1];d[i+2]=old[i+2];d[i+3]=old[i+3];continue}for(let c=0;c<4;c++)d[i+c]=Math.round(old[i+c]*(1-a)+d[i+c]*a)}target.getContext('2d').putImageData(next,0,0)}function copyCanvas(source){const out=document.createElement('canvas');out.width=source.width;out.height=source.height;out.getContext('2d').drawImage(source,0,0);return out}function cloneStamp(layer,p){if(!cloneBase||!cloneOffset)return;const size=Math.max(1,Math.round(state.size)),target=layer.editMask&&layer.mask?layer.mask:layer.canvas,sx=Math.round(p.x-cloneOffset.x-size/2),sy=Math.round(p.y-cloneOffset.y-size/2),dx=Math.round(p.x-size/2),dy=Math.round(p.y-size/2);if(!clonePatchCanvas)clonePatchCanvas=document.createElement('canvas');if(clonePatchCanvas.width!==size)clonePatchCanvas.width=size;if(clonePatchCanvas.height!==size)clonePatchCanvas.height=size;const sc=clonePatchCanvas.getContext('2d');sc.clearRect(0,0,size,size);sc.drawImage(cloneBase,sx,sy,size,size,0,0,size,size);const source=sc.getImageData(0,0,size,size),sd=source.data;let shift=[0,0,0];if(state.tool==='heal'&&cloneDestinationBase){if(!cloneDestPatchCanvas)cloneDestPatchCanvas=document.createElement('canvas');if(cloneDestPatchCanvas.width!==size)cloneDestPatchCanvas.width=size;if(cloneDestPatchCanvas.height!==size)cloneDestPatchCanvas.height=size;const dc=cloneDestPatchCanvas.getContext('2d');dc.clearRect(0,0,size,size);dc.drawImage(cloneDestinationBase,dx,dy,size,size,0,0,size,size);const dest=dc.getImageData(0,0,size,size).data,sumsS=[0,0,0],sumsD=[0,0,0];let weight=0;for(let y=0;y<size;y++)for(let x=0;x<size;x++){const i=(y*size+x)*4,r=Math.hypot((x+.5-size/2)/(size/2),(y+.5-size/2)/(size/2));if(r<.55||r>.98||sd[i+3]===0||dest[i+3]===0)continue;const w=Math.min(sd[i+3],dest[i+3])/255;for(let c=0;c<3;c++){sumsS[c]+=sd[i+c]*w;sumsD[c]+=dest[i+c]*w}weight+=w}if(weight<1){for(let i=0;i<sd.length;i+=4)if(sd[i+3]&&dest[i+3]){for(let c=0;c<3;c++){sumsS[c]+=sd[i+c];sumsD[c]+=dest[i+c]}weight++}}if(weight)shift=sumsD.map((v,c)=>Math.max(-64,Math.min(64,(v-sumsS[c])/weight)))}for(let y=0;y<size;y++)for(let x=0;x<size;x++){const i=(y*size+x)*4,nx=(x+.5-size/2)/(size/2),ny=(y+.5-size/2)/(size/2),r=Math.hypot(nx,ny);let edge=Math.max(0,Math.min(1,(r-.7)/.3));edge=edge*edge*(3-2*edge);sd[i+3]=Math.round(sd[i+3]*(1-edge));if(state.tool==='heal'&&sd[i+3])for(let c=0;c<3;c++)sd[i+c]=Math.max(0,Math.min(255,Math.round(sd[i+c]+shift[c])))}sc.putImageData(source,0,0);const ctx=target.getContext('2d');ctx.save();if(state.selection&&!(state.selection.feather>0))clipToSelection(ctx);ctx.globalAlpha=state.opacity/100;ctx.drawImage(clonePatchCanvas,dx,dy);ctx.restore()}let cropDrag=null;

function cropBounds(a,b){
  const clamp=(value,max)=>Math.max(0,Math.min(value,max));
  const x=clamp(Math.min(a.x,b.x),state.w);
  const y=clamp(Math.min(a.y,b.y),state.h);
  const right=clamp(Math.max(a.x,b.x),state.w);
  const bottom=clamp(Math.max(a.y,b.y),state.h);
  return {x,y,w:right-x,h:bottom-y};
}

function previewCrop(end){
  const {x,y,w,h}=cropBounds(cropDrag.start,end);
  const outline=cropDrag.outline;
  const ctx=outline.getContext('2d');
  ctx.clearRect(0,0,outline.width,outline.height);
  if(!w||!h)return;
  const path=shapePath(cropDrag.shape,{x,y},{x:x+w,y:y+h});
  ctx.lineWidth=3;
  ctx.strokeStyle='#17191c';
  ctx.stroke(path);
  ctx.lineWidth=1.5;
  ctx.strokeStyle='#fff';
  ctx.stroke(path);
}

function cancelCrop(){
  if(!cropDrag)return;
  const {id,outline}=cropDrag;
  cropDrag=null;
  outline.remove();
  if(stack.hasPointerCapture(id))stack.releasePointerCapture(id);
}

function applyCrop({x,y,w,h},shape){
  if(w<1||h<1||(shape==='rect'&&w===state.w&&h===state.h))return;
  snapshot();
  let silhouette=null;
  if(shape!=='rect'){
    silhouette=document.createElement('canvas');
    silhouette.width=w;
    silhouette.height=h;
    const ctx=silhouette.getContext('2d');
    ctx.fillStyle='#fff';
    ctx.fill(shapePath(shape,{x:0,y:0},{x:w,y:h}));
  }
  function cropCanvas(source){
    const canvas=document.createElement('canvas');
    canvas.width=w;
    canvas.height=h;
    canvas.getContext('2d').drawImage(source,x,y,w,h,0,0,w,h);
    return canvas;
  }
  for(const layer of state.layers){
    layer.canvas=cropCanvas(layer.canvas);
    if(layer.mask)layer.mask=cropCanvas(layer.mask);
    if(silhouette){
      if(!layer.mask){
        layer.mask=copyCanvas(silhouette);
      }else{
        const ctx=layer.mask.getContext('2d');
        ctx.globalCompositeOperation='destination-in';
        ctx.drawImage(silhouette,0,0);
        ctx.globalCompositeOperation='source-over';
      }
    }
    if(layer.kind==='text'&&layer.meta){
      layer.meta.x-=x;
      layer.meta.y-=y;
    }else if(layer.kind==='shape'&&layer.meta){
      layer.meta.x1-=x;
      layer.meta.x2-=x;
      layer.meta.y1-=y;
      layer.meta.y2-=y;
    }
  }
  state.w=w;
  state.h=h;
  state.selection=null;
  state.cloneSource=null;
  polygonPoints=[];
  $('#selectionOutline')?.remove();
  markDirty();
  render();
  toast(`Cropped to ${w} × ${h} px`);
}

let moveDrag=null;

function startMove(event){
  const layer=active();
  if(!layer||down||cropDrag||moveDrag||event.button!==0)return;
  const view=stack.querySelector(`canvas[data-layer-id="${layer.id}"]`);
  if(!view)return;
  stack.setPointerCapture(event.pointerId);
  moveDrag={id:event.pointerId,start:point(event),layer,source:layer.canvas,
    mask:layer.mask,view,overflow:stack.style.overflow};
  stack.style.overflow='hidden';
}

function cancelMove(){
  if(!moveDrag)return;
  const {id,view,overflow}=moveDrag;
  moveDrag=null;
  view.style.transform='';
  stack.style.overflow=overflow;
  if(stack.hasPointerCapture(id))stack.releasePointerCapture(id);
}

function finishMove(event){
  const {layer,source,mask,start}=moveDrag;
  const end=point(event);
  const dx=end.x-start.x,dy=end.y-start.y;
  cancelMove();
  if(!dx&&!dy)return;
  if(active()!==layer||layer.canvas!==source||layer.mask!==mask)return;
  function shiftedCanvas(original){
    const canvas=document.createElement('canvas');
    canvas.width=original.width;
    canvas.height=original.height;
    canvas.getContext('2d').drawImage(original,dx,dy);
    return canvas;
  }
  const canvas=shiftedCanvas(source);
  const shiftedMask=mask?shiftedCanvas(mask):null;
  snapshot();
  layer.canvas=canvas;
  layer.mask=shiftedMask;
  if(layer.meta&&layer.kind==='text'){
    layer.meta.x+=dx;
    layer.meta.y+=dy;
  }else if(layer.meta&&layer.kind==='shape'){
    layer.meta.x1+=dx;
    layer.meta.x2+=dx;
    layer.meta.y1+=dy;
    layer.meta.y2+=dy;
  }
  markDirty();
  render();
}

stack.addEventListener('lostpointercapture',event=>{
  if(moveDrag?.id===event.pointerId)cancelMove();
  if(cropDrag?.id===event.pointerId)cancelCrop();
});
stack.addEventListener('pointerdown',e=>{if(!state.layers.length)return;
  if(moveDrag)return;
  if(state.tool==='move'){startMove(e);return;}
  if(state.tool==='crop'){
    if(cropDrag||down||e.button!==0)return;
    const outline=document.createElement('canvas');
    outline.width=state.w;
    outline.height=state.h;
    outline.className='selection-overlay';
    outline.dataset.selectionOverlay='true';
    cropDrag={id:e.pointerId,start:point(e),outline,shape:shapePicker.value};
    stack.append(outline);
    stack.setPointerCapture(e.pointerId);
    previewCrop(cropDrag.start);
    return;
  }
if(state.selection?.feather&&state.w*state.h>4000000&&['clone','heal','brush','eraser','blur','gradient','line','rect','ellipse'].includes(state.tool))return toast('Feathered selections are limited to 4 megapixels for browser memory safety');let p=point(e),layer=active();if(state.tool==='wand'){if(e.button===0)selectWithWand(p,layer);return}if(state.tool==='picker'){let pix=layer.canvas.getContext('2d').getImageData(p.x,p.y,1,1).data;state.color='#'+[...pix].slice(0,3).map(x=>x.toString(16).padStart(2,'0')).join('');$('#foreground').value=state.color;return}if(state.tool==='fill'){fillAt(p.x,p.y);return}if(['clone','heal'].includes(state.tool)){if(e.altKey){e.preventDefault();state.cloneSource=p;toast('Retouch source set · paint to clone or heal');return}if(!state.cloneSource)return toast('Alt-click on the canvas to set a source point');down=true;start=p;last=p;snapshot();selectionOriginal=state.selection?.feather?document.createElement('canvas'):null;if(selectionOriginal){selectionOriginal.width=state.w;selectionOriginal.height=state.h;selectionOriginal.getContext('2d').drawImage(layer.editMask&&layer.mask?layer.mask:layer.canvas,0,0)}cloneDestinationBase=layer.editMask&&layer.mask?copyCanvas(layer.mask):state.w*state.h<=4000000?composite():copyCanvas(layer.canvas);if(state.w*state.h>4000000)toast('Large canvas: retouch samples the active layer to limit memory');cloneBase=cloneDestinationBase;cloneOffset={x:p.x-state.cloneSource.x,y:p.y-state.cloneSource.y};stack.setPointerCapture(e.pointerId);cloneStamp(layer,p);render();return}if(state.tool==='polygonSelect')return;if(['select','ellipseSelect','lasso'].includes(state.tool)){state.selection=null;down=true;start=p;selectionPoints=[p];stack.setPointerCapture(e.pointerId);return}if(state.tool==='text'){if(layer.kind==='text'){editActiveContent();return}openTextEditor(null,p);return}if(['line','rect','ellipse'].includes(state.tool)){snapshot();layer=makeLayer(state.tool==='rect'?shapeNames[shapePicker.value]:state.tool==='ellipse'?'Ellipse':'Line');layer.kind='shape';selectionOriginal=state.selection?.feather?document.createElement('canvas'):null;if(selectionOriginal){selectionOriginal.width=state.w;selectionOriginal.height=state.h}down=true;start=p;stack.setPointerCapture(e.pointerId);return}if(!layer.editMask&&['brush','eraser','blur','gradient'].includes(state.tool)&&layer.kind!=='raster'){layer.kind='raster';layer.meta=null}down=true;start=p;last=p;snapshot();selectionOriginal=state.selection?.feather?document.createElement('canvas'):null;if(selectionOriginal){selectionOriginal.width=state.w;selectionOriginal.height=state.h;selectionOriginal.getContext('2d').drawImage(layer.editMask&&layer.mask?layer.mask:layer.canvas,0,0)}stack.setPointerCapture(e.pointerId);let ctx=(layer.editMask&&layer.mask?layer.mask:layer.canvas).getContext('2d');ctx.save();pointerSavedContext=true;if(state.selection&&!['move','select','ellipseSelect','lasso','polygonSelect','crop'].includes(state.tool)&&!(state.selection.feather>0))clipToSelection(ctx);if(['brush','eraser','blur'].includes(state.tool)){ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=state.size;ctx.globalAlpha=state.opacity/100;ctx.strokeStyle=layer.editMask?'#fff':(state.tool==='eraser'?'#000':state.color);ctx.filter=state.tool==='blur'?`blur(${Math.max(2,state.size/5)}px)`:'none';ctx.globalCompositeOperation=state.tool==='eraser'?'destination-out':'source-over';ctx.beginPath();ctx.arc(p.x,p.y,state.size/2,0,Math.PI*2);ctx.fillStyle=ctx.strokeStyle;ctx.fill();ctx.beginPath();ctx.moveTo(p.x,p.y)}});
stack.addEventListener('click',e=>{if(state.tool!=='polygonSelect')return;const p=point(e);polygonPoints.push(p);drawSelection(polygonPoints[0],p)});stack.addEventListener('dblclick',e=>{if(state.tool!=='polygonSelect')return;e.preventDefault();if(polygonPoints.length>=3){const path=selectionPathFor('lasso',polygonPoints,polygonPoints[0],polygonPoints.at(-1)),xs=polygonPoints.map(p=>p.x),ys=polygonPoints.map(p=>p.y);state.selection={x:Math.min(...xs),y:Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys),path,shape:'polygonSelect',points:[...polygonPoints],inverted:false,feather:+$('#selectionFeather').value||0};polygonPoints=[];drawSelection({x:Math.min(...xs),y:Math.min(...ys)},{x:Math.max(...xs),y:Math.max(...ys)})}else{polygonPoints=[];drawSelection({x:0,y:0},{x:0,y:0});toast('Add at least three polygon points')}});stack.addEventListener('pointermove',e=>{
  if(moveDrag){
    if(moveDrag.id===e.pointerId){
      const p=point(e),scale=state.zoom/100;
      const dx=(p.x-moveDrag.start.x)*scale,dy=(p.y-moveDrag.start.y)*scale;
      moveDrag.view.style.transform=`translate(${dx}px,${dy}px)`;
    }
    return;
  }
  if(cropDrag){if(cropDrag.id===e.pointerId)previewCrop(point(e));return;}
  if(!down)return;let p=point(e),ctx=(active().editMask&&active().mask?active().mask:active().canvas).getContext('2d');if(['select','ellipseSelect','lasso'].includes(state.tool)){if(state.tool==='lasso')selectionPoints.push(p);drawSelection(start,p)}else if(['clone','heal'].includes(state.tool)){let distance=Math.hypot(p.x-last.x,p.y-last.y),step=Math.max(1,state.size/4),count=Math.ceil(distance/step);for(let i=1;i<=count;i++)cloneStamp(active(),{x:last.x+(p.x-last.x)*i/count,y:last.y+(p.y-last.y)*i/count});last=p;render()}else if(state.tool==='brush'||state.tool==='eraser'||state.tool==='blur'){ctx.lineTo(p.x,p.y);ctx.stroke();last=p;render()}});
stack.addEventListener('pointercancel',e=>{
  if(moveDrag?.id===e.pointerId){cancelMove();return;}
  if(cropDrag?.id===e.pointerId){cancelCrop();return;}
  if(!down)return;const layer=active(),target=layer?.editMask&&layer.mask?layer.mask:layer?.canvas;if(pointerSavedContext&&target){target.getContext('2d').restore();pointerSavedContext=false}down=false;selectionOriginal=null;cloneBase=null;cloneDestinationBase=null;cloneOffset=null;selectionPoints=null;if(!['select','ellipseSelect','lasso','polygonSelect'].includes(state.tool))markDirty();render()});stack.addEventListener('pointerup',e=>{
  if(moveDrag){
    if(moveDrag.id===e.pointerId)finishMove(e);
    return;
  }
  if(cropDrag){
    if(cropDrag.id!==e.pointerId)return;
    const bounds=cropBounds(cropDrag.start,point(e));
    const {shape}=cropDrag;
    cancelCrop();
    if(state.tool==='crop')applyCrop(bounds,shape);
    return;
  }
  if(!down)return;down=false;let p=point(e),layer=active(),target=(layer.editMask&&layer.mask?layer.mask:layer.canvas),ctx=target.getContext('2d');ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;ctx.filter='none';if(['select','ellipseSelect','lasso'].includes(state.tool)){if(state.tool==='lasso'&&selectionPoints?.length&&(selectionPoints.at(-1).x!==p.x||selectionPoints.at(-1).y!==p.y))selectionPoints.push(p);const path=selectionPathFor(state.tool,selectionPoints||[],start,p);if(path&&Math.abs(p.x-start.x)>0&&Math.abs(p.y-start.y)>0)state.selection={x:Math.min(start.x,p.x),y:Math.min(start.y,p.y),w:Math.abs(p.x-start.x),h:Math.abs(p.y-start.y),path,shape:state.tool,points:selectionPoints||[],inverted:false,feather:+$('#selectionFeather').value||0};selectionPoints=null;drawSelection(start,p)}if(state.tool==='gradient')drawGradient(layer,start,p);if(['line','rect','ellipse'].includes(state.tool)){layer.meta={shape:state.tool==='rect'?shapePicker.value:state.tool,x1:start.x,y1:start.y,x2:p.x,y2:p.y,color:state.color,size:state.size,opacity:state.opacity};paintShape(layer)}if(pointerSavedContext){ctx.restore();pointerSavedContext=false}if(selectionOriginal){featherSelection(target,selectionOriginal,state.selection);selectionOriginal=null}if(['clone','heal'].includes(state.tool)){cloneBase=null;cloneDestinationBase=null;cloneOffset=null}if(!['select','ellipseSelect','lasso'].includes(state.tool))markDirty();render()});
function paintText(l){let c=l.canvas,ctx=c.getContext('2d');ctx.clearRect(0,0,state.w,state.h);ctx.globalAlpha=(l.meta.opacity??100)/100;ctx.fillStyle=l.meta.color;ctx.font=`${l.meta.size}px ${l.meta.font||'Segoe UI'}`;ctx.fillText(l.meta.text,l.meta.x,l.meta.y);ctx.globalAlpha=1}function paintShape(layer){
  const {meta:m,canvas}=layer;
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.save();
  if(state.selection&&!(state.selection.feather>0))clipToSelection(ctx);
  ctx.strokeStyle=m.color;
  ctx.lineWidth=m.size;
  ctx.globalAlpha=(m.opacity??100)/100;
  if(m.shape==='line'){
    ctx.beginPath();
    ctx.moveTo(m.x1,m.y1);
    ctx.lineTo(m.x2,m.y2);
    ctx.stroke();
  }else{
    ctx.stroke(shapePath(m.shape,{x:m.x1,y:m.y1},{x:m.x2,y:m.y2}));
  }
  ctx.restore();
}
let pendingTextEdit=null;function openTextEditor(layer=null,position=null){pendingTextEdit={layer,position};const m=layer?.meta;$('#textDialogTitle').textContent=layer?'Edit text layer':'Add text layer';$('#textValue').value=m?.text||'';$('#textSize').value=m?.size||Math.max(18,state.size*2);$('#textColor').value=m?.color||state.color;$('#textFont').value=[...$('#textFont').options].some(o=>o.value===(m?.font||'Segoe UI'))?(m?.font||'Segoe UI'):'Segoe UI';$('#textDialog').showModal();$('#textValue').focus()}$('#cancelText').onclick=()=>$('#textDialog').close();$('#textForm').onsubmit=e=>{e.preventDefault();const value=$('#textValue').value.trim(),size=Math.max(1,Math.min(1000,+$('#textSize').value||36)),color=$('#textColor').value,font=$('#textFont').value,pending=pendingTextEdit;if(!value){toast('Enter some text');return}snapshot();let l=pending?.layer;if(!l){l=makeLayer('Text');l.kind='text';l.meta={text:value,x:pending.position.x,y:pending.position.y,size,color,font}}else{l.meta={...l.meta,text:value,size,color,font}}paintText(l);markDirty();render();$('#textDialog').close();pendingTextEdit=null};function editActiveContent(){let l=active();if(!l?.meta)return toast('Select a text or shape layer first');if(l.kind==='text'){openTextEditor(l);return}snapshot();let m=l.meta;m.color=prompt('Shape color (hex)',m.color)||m.color;m.size=+(prompt('Stroke width',String(m.size))||m.size);paintShape(l);markDirty();render()}
function selectTool(tool){
  if(tool!=='move')cancelMove();
  if(tool!=='crop')cancelCrop();
  if(tool!=='polygonSelect'&&polygonPoints.length){
    polygonPoints=[];
    if(state.selection){
      const {x,y,w,h}=state.selection;
      drawSelection({x,y},{x:x+w,y:y+h});
    }else{
      $('#selectionOutline')?.remove();
    }
  }
  state.tool=tool;
  for(const button of $$('.tool')){
    const active=button.dataset.tool===tool;
    button.classList.toggle('active',active);
    button.setAttribute('aria-pressed',String(active));
  }
  const wandOption=$('#wandOption');
  if(wandOption)wandOption.hidden=tool!=='wand';
  const shapeOption=$('#toolShapeOption');
  if(shapeOption)shapeOption.hidden=!['rect','crop','select'].includes(tool);
  const label=tool==='wand'?'Magic Wand':tool==='rect'?'Shape':tool==='select'?'Marquee':tool[0].toUpperCase()+tool.slice(1);
  $('#toolOptions').textContent=label;
  $('#statusTool').textContent=label+' tool';
}
$$('.tool').forEach(b=>b.onclick=()=>selectTool(b.dataset.tool));$('#selectionFeather').oninput=e=>{if(state.selection){state.selection.feather=Math.max(0,Math.min(100,+e.target.value||0));drawSelection({x:state.selection.x,y:state.selection.y},{x:state.selection.x+state.selection.w,y:state.selection.y+state.selection.h})}};$('#foreground').oninput=e=>state.color=e.target.value;$('#brushSize').oninput=e=>{state.size=+e.target.value;$('#sizeValue').value=state.size};$('#brushOpacity').oninput=e=>{state.opacity=+e.target.value;$('#opacityValue').value=state.opacity+'%'};$('#zoom').oninput=e=>{state.zoom=+e.target.value;$('#zoomValue').value=state.zoom+'%';render()};
selectTool(state.tool);
$('#addLayer').onclick=()=>{snapshot();makeLayer(`Layer ${state.layers.length+1}`);markDirty()};$('#deleteLayer').onclick=()=>{if(!active())return;snapshot();if(state.layers.length===1){state.layers[0].canvas.getContext('2d').clearRect(0,0,state.w,state.h)}else{state.layers=state.layers.filter(l=>l.id!==state.active);state.active=state.layers[0].id}markDirty();render()};$('#layerList').onclick=e=>{let row=e.target.closest('.layer-row');if(!row)return;let l=state.layers.find(x=>x.id===row.dataset.id);if(e.target.closest('.vis')){snapshot();l.visible=!l.visible;markDirty();render();return}state.active=l.id;$('#layerOpacity').value=l.opacity;$('#layerOpacityValue').value=l.opacity+'%';$('#blendMode').value=l.blend||'source-over';syncAdjustControls();render()};$('#blendMode').onchange=e=>{let l=active();if(l){snapshot();l.blend=e.target.value;markDirty();render()}};$('#addMask').onclick=()=>{let l=active();if(!l)return;if(!l.mask){snapshot();l.mask=document.createElement('canvas');l.mask.width=state.w;l.mask.height=state.h;let m=l.mask.getContext('2d');m.fillStyle='#fff';m.fillRect(0,0,state.w,state.h);l.editMask=true;markDirty();render();toast('Layer mask added; erase to hide and paint white to reveal')}else toast('This layer already has a mask')};$('#editContent').onclick=()=>editActiveContent();$('#duplicateLayer').onclick=()=>{let l=active();if(!l)return;snapshot();let c=document.createElement('canvas');c.width=state.w;c.height=state.h;c.getContext('2d').drawImage(l.canvas,0,0);state.layers.splice(state.layers.indexOf(l),0,{id:crypto.randomUUID(),name:l.name+' copy',canvas:c,visible:l.visible,opacity:l.opacity,blend:l.blend||'source-over',mask:l.mask?(()=>{let m=document.createElement('canvas');m.width=state.w;m.height=state.h;m.getContext('2d').drawImage(l.mask,0,0);return m})():null,editMask:false,adjustments:{...l.adjustments},kind:l.kind,meta:l.meta?structuredClone(l.meta):null});state.active=state.layers[state.layers.indexOf(l)-1].id;markDirty();render()};$('#layerOpacity').onpointerdown=()=>{if(active())snapshot()};$('#layerOpacity').oninput=e=>{let l=active();if(l){l.opacity=+e.target.value;$('#layerOpacityValue').value=l.opacity+'%';render();markDirty()}};$('#renameLayer').onclick=()=>{let l=active(),v=l&&prompt('Layer name',l.name);if(v){snapshot();l.name=v;render();markDirty()}};function reorder(d){let i=state.layers.findIndex(l=>l.id===state.active),j=i+d;if(j<0||j>=state.layers.length)return;snapshot();[state.layers[i],state.layers[j]]=[state.layers[j],state.layers[i]];render();markDirty()}$('#moveUp').onclick=()=>reorder(1);$('#moveDown').onclick=()=>reorder(-1);
$('#undo').onclick=()=>historyMove(state.undo,state.redo);$('#redo').onclick=()=>historyMove(state.redo,state.undo);$('#resizeCanvas').onclick=()=>{let w=+$(`#canvasWidth`).value,h=+$(`#canvasHeight`).value,ow=state.w,oh=state.h;if(w<1||h<1||w>6000||h>6000)return toast('Size must be 1–6000 px');snapshot();state.layers.forEach(l=>{let n=document.createElement('canvas');n.width=w;n.height=h;n.getContext('2d').drawImage(l.canvas,0,0,w,h);l.canvas=n;if(l.mask){let m=document.createElement('canvas');m.width=w;m.height=h;m.getContext('2d').drawImage(l.mask,0,0,w,h);l.mask=m}if(l.meta){let m=l.meta,sx=w/ow,sy=h/oh;if(l.kind==='text'){m.x*=sx;m.y*=sy;m.size*=Math.min(sx,sy)}else{m.x1*=sx;m.x2*=sx;m.y1*=sy;m.y2*=sy;m.size*=Math.min(sx,sy)}}});state.w=w;state.h=h;render();markDirty()};function syncAdjustControls(){let l=active(),v=l?.adjustments||emptyAdjustments();for(let id of ['brightness','contrast','saturation']){$('#'+id).value=v[id]||0;$('#'+id).nextElementSibling.value=v[id]||0}$('#toggleMaskEdit').textContent=l?.editMask?'Editing mask · click to edit pixels':'Edit layer pixels';$('#toggleMaskEdit').disabled=!l?.mask}for(let id of ['brightness','contrast','saturation']){$('#'+id).onpointerdown=()=>{if(active())snapshot()};$('#'+id).oninput=e=>{let l=active();if(!l)return;l.adjustments[id]=+e.target.value;e.target.nextElementSibling.value=e.target.value;render();markDirty()}}$('#resetAdjust').onclick=()=>{let l=active();if(!l)return;snapshot();l.adjustments=emptyAdjustments();syncAdjustControls();render();markDirty();toast('Layer adjustments reset')};$('#toggleMaskEdit').onclick=()=>{let l=active();if(l?.mask){l.editMask=!l.editMask;syncAdjustControls();render()}};
function loadImageFile(file){if(!file)return;const url=URL.createObjectURL(file),im=new Image;im.onload=()=>{try{const width=im.naturalWidth,height=im.naturalHeight;if(width<1||height<1||width>6000||height>6000){toast('Images must be between 1 and 6000 pixels per side');return}if(state.dirty&&!confirm(`Open “${file.name}” as a new document? Unsaved changes in the current project will be replaced.`))return;const c=document.createElement('canvas');c.width=width;c.height=height;c.getContext('2d').drawImage(im,0,0);const layer={id:crypto.randomUUID(),name:file.name,visible:true,opacity:100,blend:'source-over',canvas:c,mask:null,editMask:false,adjustments:emptyAdjustments(),kind:'raster',meta:null};state.w=width;state.h=height;state.layers=[layer];state.active=layer.id;state.undo=[];state.redo=[];state.selection=null;state.cloneSource=null;polygonPoints=[];selectionPoints=null;cloneBase=null;cloneOffset=null;cloneDestinationBase=null;selectionOriginal=null;down=false;$('#selectionOutline')?.remove();state.doc=file.name;$('#docName').value=file.name;state.dirty=false;markDirty();render();toast(`Image opened at ${width} × ${height} px`)}finally{URL.revokeObjectURL(url)}};im.onerror=()=>{URL.revokeObjectURL(url);toast('Could not open this image file')};im.src=url}$('#openFile').onclick=$('#welcomeOpen').onclick=()=>$('#imageInput').click();$('#openProject').onclick=()=>$('#projectInput').click();$('#imageInput').onchange=e=>{const file=e.target.files[0];e.target.value='';loadImageFile(file)};$('#welcomeNew').onclick=()=>{const width=prompt('Canvas width in pixels','1200');if(width===null)return;const height=prompt('Canvas height in pixels','800');if(height===null)return;let w=+width,h=+height;docCreate(w,h);markDirty()};
$('#applyLevels')?.addEventListener('click',applyLevels);
function drawSelection(a,b){let el=$('#selectionOutline');if(!el){el=document.createElement('canvas');el.id='selectionOutline';el.className='selection-overlay';el.dataset.selectionOverlay='true';stack.append(el)}if(el.width!==state.w)el.width=state.w;if(el.height!==state.h)el.height=state.h;const ctx=el.getContext('2d');ctx.clearRect(0,0,state.w,state.h);
if(!down&&state.selection?.shape==='wand'&&!(state.tool==='polygonSelect'&&polygonPoints.length)){
  const selection=state.selection;
  ctx.save();
  ctx.fillStyle='rgba(75,155,255,.32)';
  if(selection.inverted){
    const inverted=new Path2D();
    inverted.rect(0,0,state.w,state.h);
    inverted.addPath(selection.path);
    ctx.fill(inverted,'evenodd');
  }else{
    ctx.fill(selection.path);
  }
  ctx.restore();
  return;
}
ctx.save();ctx.lineWidth=1;ctx.setLineDash([5,3]);ctx.strokeStyle='#111';const drawPath=()=>{if(state.selection?.path){ctx.stroke(state.selection.path);return true}return false};if(!down&&state.selection?.path&&!(state.tool==='polygonSelect'&&polygonPoints.length)&&drawPath()){}else if(state.tool==='ellipseSelect'){ctx.beginPath();ctx.ellipse((a.x+b.x)/2,(a.y+b.y)/2,Math.max(1,Math.abs(a.x-b.x)/2),Math.max(1,Math.abs(a.y-b.y)/2),0,0,Math.PI*2);ctx.stroke()}else if(state.tool==='lasso'&&selectionPoints?.length){ctx.beginPath();ctx.moveTo(selectionPoints[0].x,selectionPoints[0].y);for(const p of selectionPoints.slice(1))ctx.lineTo(p.x,p.y);ctx.stroke()}else if(state.tool==='polygonSelect'&&polygonPoints.length){ctx.beginPath();ctx.moveTo(polygonPoints[0].x,polygonPoints[0].y);for(const p of polygonPoints.slice(1))ctx.lineTo(p.x,p.y);ctx.lineTo(b.x,b.y);ctx.stroke()}else{ctx.stroke(shapePath(state.tool==='select'?shapePicker.value:'rect',a,b))}ctx.strokeStyle='#fff';ctx.lineDashOffset=4;if(!down)drawPath();ctx.restore()}function drawGradient(layer,a,b){const target=layer.editMask&&layer.mask?layer.mask:layer.canvas,ctx=target.getContext('2d');ctx.save();if(state.selection&&!(state.selection.feather>0))clipToSelection(ctx);const gr=ctx.createLinearGradient(a.x,a.y,b.x,b.y);gr.addColorStop(0,state.color);gr.addColorStop(1,'#ffffff00');ctx.globalAlpha=state.opacity/100;ctx.fillStyle=gr;ctx.fillRect(0,0,state.w,state.h);ctx.restore()}function download(data,name,type){let a=document.createElement('a');a.href=data;a.download=name;a.style.display='none';document.body.append(a);a.click();setTimeout(()=>{a.remove();if(data.startsWith('blob:'))URL.revokeObjectURL(data)},10000)}function requestFileSave(name,description,mime,extension){if(typeof window.showSaveFilePicker!=='function')return null;return window.showSaveFilePicker({suggestedName:name,types:[{description,accept:{[mime]:[extension]}}]})}async function saveBlob(blob,name,type,picker){if(picker){const handle=await picker,writable=await handle.createWritable();await writable.write(blob);await writable.close();return}download(URL.createObjectURL(blob),name,type)};function composite(){let out=document.createElement('canvas');out.width=state.w;out.height=state.h;let ox=out.getContext('2d');for(let l of [...state.layers].reverse())if(l.visible){let tmp=document.createElement('canvas');tmp.width=state.w;tmp.height=state.h;let tx=tmp.getContext('2d');tx.filter=filterString(l.adjustments);tx.drawImage(l.canvas,0,0);tx.filter='none';if(l.mask){tx.globalCompositeOperation='destination-in';tx.drawImage(l.mask,0,0);tx.globalCompositeOperation='source-over'}ox.globalAlpha=l.opacity/100;ox.globalCompositeOperation=l.blend||'source-over';ox.drawImage(tmp,0,0)}ox.globalAlpha=1;ox.globalCompositeOperation='source-over';return out}
$('#rotateLeft').onclick=()=>transformAll('rotateLeft');$('#rotateRight').onclick=()=>transformAll('rotateRight');$('#flipH').onclick=()=>transformAll('flipH');$('#flipV').onclick=()=>transformAll('flipV');function transformAll(op){if(!state.layers.length)return;snapshot();let ow=state.w,oh=state.h,nw=op.startsWith('rotate')?oh:ow,nh=op.startsWith('rotate')?ow:oh;for(let l of state.layers){let c=document.createElement('canvas');c.width=nw;c.height=nh;let x=c.getContext('2d');if(op==='rotateLeft'){x.translate(0,nh);x.rotate(-Math.PI/2)}else if(op==='rotateRight'){x.translate(nw,0);x.rotate(Math.PI/2)}else if(op==='flipH'){x.translate(nw,0);x.scale(-1,1)}else{x.translate(0,nh);x.scale(1,-1)}x.drawImage(l.canvas,0,0);l.canvas=c;if(l.meta){let m=l.meta,pt=(a,b)=>op==='rotateLeft'?[b,ow-a]:op==='rotateRight'?[oh-b,a]:op==='flipH'?[ow-a,b]:[a,oh-b];if(l.kind==='text'){[m.x,m.y]=pt(m.x,m.y)}else{[m.x1,m.y1]=pt(m.x1,m.y1);[m.x2,m.y2]=pt(m.x2,m.y2)}}if(l.mask){let mc=document.createElement('canvas');mc.width=nw;mc.height=nh;let mx=mc.getContext('2d');if(op==='rotateLeft'){mx.translate(0,nh);mx.rotate(-Math.PI/2)}else if(op==='rotateRight'){mx.translate(nw,0);mx.rotate(Math.PI/2)}else if(op==='flipH'){mx.translate(nw,0);mx.scale(-1,1)}else{mx.translate(0,nh);mx.scale(1,-1)}mx.drawImage(l.mask,0,0);l.mask=mc}}state.w=nw;state.h=nh;state.selection=null;state.cloneSource=null;polygonPoints=[];$('#selectionOutline')?.remove();render();markDirty()}$$('.filter-grid [data-filter]').forEach(b=>b.onclick=()=>applyFilter(b.dataset.filter));function applyFilter(type){let l=active();if(!l)return;snapshot();if(['blur','grayscale','sepia','invert'].includes(type)){let a=l.adjustments||(l.adjustments=emptyAdjustments());a[type]=type==='blur'?a.blur+2:100;render();markDirty();toast(type+' adjustment added');return}let ctx=l.canvas.getContext('2d');if(type==='blur'){let c=document.createElement('canvas');c.width=state.w;c.height=state.h;let x=c.getContext('2d');x.filter='blur(2px)';x.drawImage(l.canvas,0,0);ctx.clearRect(0,0,state.w,state.h);ctx.drawImage(c,0,0)}else{let im=ctx.getImageData(0,0,state.w,state.h),d=im.data;if(type==='sharpen'||type==='posterize'){let src=new Uint8ClampedArray(d),w=state.w,h=state.h;for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){let i=(y*w+x)*4;for(let k=0;k<3;k++){if(type==='sharpen')d[i+k]=Math.max(0,Math.min(255,5*src[i+k]-src[i-4+k]-src[i+4+k]-src[i-w*4+k]-src[i+w*4+k]));else d[i+k]=Math.round(src[i+k]/64)*64}}}else for(let i=0;i<d.length;i+=4){if(type==='invert'){for(let k=0;k<3;k++)d[i+k]=255-d[i+k]}else if(type==='grayscale'){let v=.2126*d[i]+.7152*d[i+1]+.0722*d[i+2];d[i]=d[i+1]=d[i+2]=v}else if(type==='sepia'){let [r,g,b]=d.slice(i,i+3);d[i]=Math.min(255,.393*r+.769*g+.189*b);d[i+1]=Math.min(255,.349*r+.686*g+.168*b);d[i+2]=Math.min(255,.272*r+.534*g+.131*b)}}ctx.putImageData(im,0,0)}markDirty();render();toast(type+' filter applied')}function syncExportControls(){const isPng=$('#exportFormat').value==='image/png';$('#exportQuality').disabled=isPng;$('#exportQualityRow').classList.toggle('quality-disabled',isPng);$('#exportQualityValue').value=$('#exportQuality').value+'%'}$('#exportImage').onclick=()=>{syncExportControls();$('#exportDialog').showModal()};$('#exportFormat').onchange=syncExportControls;$('#exportQuality').oninput=()=>$('#exportQualityValue').value=$('#exportQuality').value+'%';$('#cancelExport').onclick=()=>$('#exportDialog').close();$('#exportForm').onsubmit=async event=>{event.preventDefault();if(!state.layers.length)return toast('Create or open a document first');const mime=$('#exportFormat').value,extension=mime==='image/jpeg'?'jpg':mime.split('/')[1],name=`${state.doc.replace(/\.[^.]+$/,'')||'artwork'}.${extension}`;try{const picker=requestFileSave(name,`${extension.toUpperCase()} image`,mime,`.${extension}`);let canvas=composite();if(mime==='image/jpeg'){const flat=document.createElement('canvas');flat.width=canvas.width;flat.height=canvas.height;const ctx=flat.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,flat.width,flat.height);ctx.drawImage(canvas,0,0);canvas=flat}const quality=mime==='image/png'?undefined:Number($('#exportQuality').value)/100,blob=await new Promise((resolve,reject)=>canvas.toBlob(result=>result?resolve(result):reject(new Error('Image encoding failed')),mime,quality));if(blob.type!==mime)throw new Error(`${extension.toUpperCase()} export is not supported by this browser`);await saveBlob(blob,name,mime,picker);$('#exportDialog').close();toast(`${extension.toUpperCase()} exported`)}catch(err){if(err.name==='AbortError')return;console.error('Image export failed',err);toast(`Image export failed: ${err.message||'try a smaller image'}`)}};$('#saveProject').onclick=async()=>{if(!state.layers.length)return toast('Create a document first');const name=`${state.doc.replace(/\.[^.]+$/,'')||'project'}.studio`;try{const picker=requestFileSave(name,'Plume project','application/json','.studio'),project={format:'studio-web',version:1,name:state.doc,width:state.w,height:state.h,activeIndex:state.layers.findIndex(l=>l.id===state.active),layers:state.layers.map(l=>({name:l.name,visible:l.visible,opacity:l.opacity,blend:l.blend||'source-over',image:l.canvas.toDataURL(),mask:l.mask?.toDataURL()||null,adjustments:l.adjustments,kind:l.kind,meta:l.meta,editMask:l.editMask}))};await saveBlob(new Blob([JSON.stringify(project)],{type:'application/json'}),name,'application/json',picker);state.dirty=false;render();toast('Editable project saved')}catch(err){if(err.name==='AbortError')return;console.error('Project save failed',err);toast(`Could not save project: ${err.message||'please try again'}`)}};$('#docName').oninput=e=>{state.doc=e.target.value;markDirty()};$('#toggleLayers').onclick=()=>$('#sidebar').classList.toggle('open');$$('.side-tab').forEach(t=>t.onclick=()=>{$$('.side-tab').forEach(x=>x.classList.toggle('selected',x===t));$('#layersPanel').classList.toggle('hidden',t.dataset.panel!=='layersPanel');$('#adjustPanel').classList.toggle('hidden',t.dataset.panel!=='adjustPanel')});
document.addEventListener('keydown',e=>{if(e.target.matches('input:not([type=range]):not([type=color]),textarea,select')){if(e.key==='Escape')e.target.blur();return}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?historyMove(state.redo,state.undo):historyMove(state.undo,state.redo);return}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();historyMove(state.redo,state.undo);return}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();e.shiftKey?document.querySelector('#exportImage').click():document.querySelector('#saveProject').click();return}if(e.key==='Escape'){if(moveDrag){cancelMove();return}if(cropDrag){cancelCrop();return}state.selection=null;polygonPoints=[];selectionPoints=null;$('#selectionOutline')?.remove();return}let keys={w:'wand',m:'select',d:'gradient',v:'move',b:'brush',e:'eraser',l:'line',u:'rect',t:'text',g:'fill',c:'crop',i:'picker',m:'select',d:'gradient'};if(keys[e.key.toLowerCase()])selectTool(keys[e.key.toLowerCase()])});
const psdBlendToCanvas={'normal':'source-over','pass through':'source-over','multiply':'multiply','screen':'screen','overlay':'overlay','darken':'darken','lighten':'lighten','color dodge':'color-dodge','color burn':'color-burn','difference':'difference'};
const canvasBlendToPsd={'source-over':'normal','multiply':'multiply','screen':'screen','overlay':'overlay','darken':'darken','lighten':'lighten','color-dodge':'color dodge','color-burn':'color burn','difference':'difference'};
function psdMaskCanvas(maskData,w,h){if(!maskData?.canvas||maskData.disabled)return null;const out=document.createElement('canvas');out.width=w;out.height=h;const ox=out.getContext('2d'),base=(maskData.defaultColor??255);ox.fillStyle=`rgb(${base},${base},${base})`;ox.fillRect(0,0,w,h);ox.drawImage(maskData.canvas,maskData.left||0,maskData.top||0);const im=ox.getImageData(0,0,w,h),d=im.data;for(let i=0;i<d.length;i+=4){const lum=Math.round((d[i]*.299+d[i+1]*.587+d[i+2]*.114)*d[i+3]/255);d[i]=d[i+1]=d[i+2]=255;d[i+3]=lum}ox.putImageData(im,0,0);return out}
function psdNodeCanvas(node,w,h,keepRootMask=false){const out=document.createElement('canvas');out.width=w;out.height=h;const ctx=out.getContext('2d');if(node.children?.length){for(const child of [...node.children].reverse()){if(child.hidden||child.visible===false)continue;const childCanvas=psdNodeCanvas(child,w,h);ctx.globalAlpha=Math.max(0,Math.min(1,child.opacity??1));ctx.globalCompositeOperation=psdBlendToCanvas[child.blendMode]||'source-over';ctx.drawImage(childCanvas,0,0)}ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over'}else if(node.canvas){ctx.drawImage(node.canvas,node.left||0,node.top||0)}if(node.mask?.canvas&&!node.mask.disabled){const mask=psdMaskCanvas(node.mask,w,h);if(!keepRootMask){ctx.globalCompositeOperation='destination-in';ctx.drawImage(mask,0,0);ctx.globalCompositeOperation='source-over'}}return out}
async function openPhotoshopFile(file){if(!psdEngine)return toast('PSD/PSB support library did not load');try{toast('Reading Photoshop document…');const buffer=await file.arrayBuffer();const psd=psdEngine.readPsd(buffer);if(!psd.width||!psd.height||psd.width>6000||psd.height>6000)throw Error('This editor supports PSD/PSB canvases up to 6000 × 6000 px');const nodes=psd.children||[];const imported=nodes.map(node=>({id:crypto.randomUUID(),name:node.name||'Layer',visible:node.hidden?false:node.visible!==false,opacity:Math.round(Math.max(0,Math.min(1,node.opacity??1))*100),blend:psdBlendToCanvas[node.blendMode]||'source-over',canvas:psdNodeCanvas(node,psd.width,psd.height,true),mask:psdMaskCanvas(node.mask,psd.width,psd.height),editMask:false,adjustments:emptyAdjustments(),kind:'raster',meta:null}));if(!imported.length){const flat=document.createElement('canvas');flat.width=psd.width;flat.height=psd.height;if(psd.canvas)flat.getContext('2d').drawImage(psd.canvas,0,0);imported.push({id:crypto.randomUUID(),name:'Composite',visible:true,opacity:100,blend:'source-over',canvas:flat,mask:null,editMask:false,adjustments:emptyAdjustments(),kind:'raster',meta:null})}state.w=psd.width;state.h=psd.height;state.layers=imported;state.active=imported[0].id;state.undo=[];state.redo=[];state.selection=null;state.cloneSource=null;polygonPoints=[];$('#selectionOutline')?.remove();state.doc=file.name.replace(/\.(psd|psb)$/i,'');$('#docName').value=state.doc;state.dirty=false;render();scheduleAutosave();const simplified=psd.bitsPerChannel!==8||psd.colorMode!==3||nodes.some(n=>n.children?.length||n.blendMode&&!psdBlendToCanvas[n.blendMode]||n.effects||n.text||n.vectorMask||n.placedLayer||n.adjustment);toast(simplified?'Opened layers; some Photoshop features were simplified':'Photoshop document opened')}catch(err){console.error(err);toast(err.message?.includes('6000')?err.message:'Could not open this PSD/PSB file (unsupported feature or damaged file)')}}
function psdExportMask(mask){const c=document.createElement('canvas');c.width=state.w;c.height=state.h;const ctx=c.getContext('2d'),im=ctx.createImageData(state.w,state.h),src=mask.getContext('2d').getImageData(0,0,state.w,state.h).data,d=im.data;for(let i=0;i<d.length;i+=4){const a=src[i+3];d[i]=d[i+1]=d[i+2]=a;d[i+3]=255}ctx.putImageData(im,0,0);return c}
function psdExportPixels(layer){const c=document.createElement('canvas');c.width=state.w;c.height=state.h;const ctx=c.getContext('2d');ctx.filter=filterString(layer.adjustments);ctx.drawImage(layer.canvas,0,0);ctx.filter='none';return c}
function exportPhotoshopFile(){if(!state.layers.length)return toast('Create or open a document first');if(!psdEngine)return toast('PSD/PSB support library did not load');const format=$('#nativeFormat').value,psd={width:state.w,height:state.h,bitsPerChannel:8,colorMode:3,canvas:composite(),children:state.layers.map(l=>({name:l.name,top:0,left:0,bottom:state.h,right:state.w,hidden:!l.visible,opacity:l.opacity/100,blendMode:canvasBlendToPsd[l.blend]||'normal',canvas:psdExportPixels(l),...(l.mask?{mask:{top:0,left:0,bottom:state.h,right:state.w,defaultColor:0,canvas:psdExportMask(l.mask)}}:{})}))};try{const bytes=psdEngine.writePsdUint8Array(psd,format==='psb'?{psb:true}:{});download(URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'})),`${state.doc.replace(/\.[^.]+$/,'')||'artwork'}.${format}`,'application/octet-stream');toast(`${format.toUpperCase()} exported`)}catch(err){console.error(err);toast(`Could not export ${format.toUpperCase()}: ${err.message||'unsupported document'}`)}}
$('#exportNative').onclick=exportPhotoshopFile;$('#nativeFormat').onchange=e=>$('#exportNative').textContent=`Export ${e.target.value.toUpperCase()}`;
// Save an editable, layered project as a .studio JSON file.
$('#projectInput').onchange=e=>{let f=e.target.files[0];e.target.value='';if(!f)return;if(/\.(psd|psb)$/i.test(f.name)){openPhotoshopFile(f);return}let reader=new FileReader;reader.onload=()=>{try{let p=JSON.parse(reader.result);if(p.format!=='studio-web'||!Array.isArray(p.layers)||!Number.isInteger(p.width)||!Number.isInteger(p.height)||p.width<1||p.height<1||p.width>6000||p.height>6000||p.layers.length<1||p.layers.length>100||p.layers.some(d=>!d.image))throw Error('Invalid project');state.w=p.width;state.h=p.height;state.doc=p.name||'Untitled project';state.layers=[];let remaining=p.layers.reduce((n,d)=>n+1+(d.mask?1:0),0);const ready=()=>{if(--remaining===0){render();scheduleAutosave()}};for(let data of p.layers){let c=document.createElement('canvas');c.width=state.w;c.height=state.h;let layer={id:crypto.randomUUID(),name:data.name,visible:data.visible,opacity:data.opacity,blend:data.blend||'source-over',canvas:c,mask:null,adjustments:{...emptyAdjustments(),...data.adjustments},kind:data.kind||'raster',meta:data.meta||null,editMask:data.editMask||false};if(data.mask){layer.mask=document.createElement('canvas');layer.mask.width=state.w;layer.mask.height=state.h;let mi=new Image;mi.onload=()=>{layer.mask.getContext('2d').drawImage(mi,0,0);ready()};mi.src=data.mask}let im=new Image;im.onload=()=>{c.getContext('2d').drawImage(im,0,0);ready()};im.src=data.image;state.layers.push(layer)}state.active=state.layers[Math.max(0,Math.min(state.layers.length-1,Number.isInteger(p.activeIndex)?p.activeIndex:0))]?.id;state.undo=[];state.redo=[];state.selection=null;state.cloneSource=null;polygonPoints=[];$('#selectionOutline')?.remove();$('#docName').value=state.doc;state.dirty=false;render();scheduleAutosave();toast('Project opened')}catch(err){toast('Could not read this project file')}};reader.readAsText(f)};
// Dropdown menus expose the editor actions in the top bar.
const menuItems={file:[['New canvas',()=>$('#welcomeNew').click()],['Open image…',()=>$('#imageInput').click()],['Open project / PSD…',()=>$('#projectInput').click()],['Save project (.studio)',()=>$('#saveProject').click()],['Export image…',()=>$('#exportImage').click()],['Export PSD / PSB',()=>$('#exportNative').click()]],edit:[['Undo',()=>historyMove(state.undo,state.redo)],['Redo',()=>historyMove(state.redo,state.undo)],['Duplicate layer',()=>$('#duplicateLayer').click()],['Invert selection',()=>{if(state.selection){state.selection.inverted=!state.selection.inverted;drawSelection({x:state.selection.x,y:state.selection.y},{x:state.selection.x+state.selection.w,y:state.selection.y+state.selection.h});toast(state.selection.inverted?'Selection inverted':'Selection restored')}else toast('Create a selection first')}],['Deselect',()=>{state.selection=null;polygonPoints=[];$('#selectionOutline')?.remove()}],['Delete layer',()=>$('#deleteLayer').click()]],image:[['Resize canvas',()=>{$('#resizeCanvas').scrollIntoView({block:'center'});$('#canvasWidth').focus()}],['Rotate left 90°',()=>$('#rotateLeft').click()],['Rotate right 90°',()=>$('#rotateRight').click()],['Flip horizontal',()=>$('#flipH').click()],['Flip vertical',()=>$('#flipV').click()]],view:[['Zoom in',()=>setZoom( Math.min(300,state.zoom+10))],['Zoom out',()=>setZoom(Math.max(10,state.zoom-10))],['Reset zoom to 100%',()=>setZoom(100)]]};function setZoom(value){const control=$('#zoom');control.value=value;control.dispatchEvent(new Event('input',{bubbles:true}))}const menuNav=document.querySelector('.menu'),menuPopup=document.createElement('div');menuPopup.className='menu-popup';menuPopup.setAttribute('role','menu');menuPopup.hidden=true;menuPopup.style.cssText='position:absolute;top:100%;left:0;z-index:1000;min-width:190px;padding:5px;background:#25292d;border:1px solid #42484e;border-radius:6px;box-shadow:0 8px 24px #0008';menuNav.style.position='relative';menuNav.append(menuPopup);let openMenuName='';$$('.menu button').forEach(button=>{button.setAttribute('aria-haspopup','menu');button.setAttribute('aria-expanded','false');button.onclick=()=>{if(openMenuName===button.dataset.menu&&!menuPopup.hidden){menuPopup.hidden=true;button.setAttribute('aria-expanded','false');openMenuName='';return}openMenuName=button.dataset.menu;menuPopup.replaceChildren();for(const [index,[label]] of menuItems[openMenuName].entries()){const item=document.createElement('button');item.type='button';item.textContent=label;item.dataset.actionIndex=index;item.setAttribute('role','menuitem');item.style.cssText='display:block;width:100%;padding:8px 10px;text-align:left;color:#e8ebef;background:transparent;border:0;border-radius:4px;white-space:nowrap';item.onmouseenter=()=>item.style.background='#373d43';item.onmouseleave=()=>item.style.background='transparent';menuPopup.append(item)}menuPopup.hidden=false;$$('.menu button').forEach(other=>other.setAttribute('aria-expanded',String(other===button)))}});menuPopup.onclick=event=>{const item=event.target.closest('[data-action-index]');if(!item)return;const action=menuItems[openMenuName][Number(item.dataset.actionIndex)][1];menuPopup.hidden=true;openMenuName='';$$('.menu button').forEach(button=>button.setAttribute('aria-expanded','false'));action()};document.addEventListener('click',event=>{if(!event.target.closest('.menu')){menuPopup.hidden=true;openMenuName='';$$('.menu button').forEach(button=>button.setAttribute('aria-expanded','false'))}});document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!menuPopup.hidden){menuPopup.hidden=true;openMenuName='';$$('.menu button').forEach(button=>button.setAttribute('aria-expanded','false'))}});
docCreate();state.dirty=false;render();setTimeout(recoverAutosave,0);








