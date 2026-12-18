import {Orbit, svgNode} from "./orbit.js";

const $ = s => document.querySelector(s);
const assetDir = "assets/views/";
const groupStyle = {
  devices: {well:"#2b3a55", active:"#2ec4b6", gate:"#e76f51", resistor:"#e9c46a"},
  interconnect: {contact:"#f1f5f9", m1:"#48cae4", v1:"#fde68a", m2:"#a78bfa"},
  top: {m3:"#f4a261", plate:"#f6c95b", m4:"#e5989b"}
};
const opacity = {well:.68, active:.84, gate:.90, resistor:.88, contact:.92, m1:.78, v1:.94, m2:.76, m3:.70, plate:.90, m4:.62};
const info = {
  sink:["60 mA power slice", "The repeated power LDMOS, active shunt and two Kelvin links share a 117 µm pitch."],
  tap:["High-voltage tap", "This compact sampling path connects the output to the diagnostic front end."],
  pixel:["Pixel controller","PWM, dot correction and regulation share the local channel controller."],
  monitor:["Diagnostic monitor","This per-channel monitor sits between the high-voltage tap and shared diagnostic logic."],
  block:["Routed module",""],
  full:["Complete sensing tap", "D5R archive · Standalone placement of all 93 sensing devices, including the three MIM capacitors above the low-voltage loads."],
  pair:["Matched input pair", "D5R archive · Standalone routed 24-unit PMOS input array with shared source diffusion and one N-well. The isolated array passed LVS."]
};
const cache = new Map();
let library, cellName = "";
const picker=$("#block-select");
let selected = "", mode = "floor", renderId = 0, savedDie = null, channels = {};
const select = $("#channel-select"), map = $("#layout-map"), status = $("#view-status");
const layerInputs = [...document.querySelectorAll("[data-group]")];
const detailButtons = [...document.querySelectorAll("[data-cell]")];
const hero = new Orbit($("#hero-map"), ch => openChannel(ch, "sink", true), c => {
  const flat = c.tilt === 0 && c.yaw === 0;
  $("#die-view").setAttribute("aria-pressed", String(flat));
  $("#die-view").textContent = flat ? "Angled view" : "Top view";
});
const stage = new Orbit(map, ch => openChannel(ch, "sink"), c => {
  $("#camera-state").textContent = `${c.zoom.toFixed(2)}× · ${Math.round(c.yaw)}° / ${Math.round(c.tilt)}°`;
});

function floorScene(viewer) {
  const base = svgNode("g");
  base.append(svgNode("rect",{width:3350,height:2100,fill:"#252c38",rx:3}));
  const top = svgNode("g");
  top.append(svgNode("image",{href:"assets/die.svg?v=54",width:3350,height:2100}));
  for (const [channel,[x,y,width,height]] of Object.entries(channels)) {
    const hit = svgNode("rect",{x,y,width,height,class:"hit","data-channel":channel,
      role:"button","aria-label":`Inspect ${channel}`});
    const title = svgNode("title");
    title.textContent = `${channel} · ${Number(channel.slice(3))<24?"South":"North"} row`;
    hit.append(title);
    top.append(hit);
  }
  viewer.scene(3350,2100,[{g:base,slab:-9},{g:top}], {yaw:-12,tilt:32});
}

async function loadCell(key) {
  if (Object.hasOwn(library.modules,key)) {
    const {width:w,height:h} = library.modules[key];
    const images = await Promise.all([0,1,2].map(async i=>{
      const image = new Image();
      image.src = "assets/gds/"+key+"-"+i+".png";
      await image.decode();
      return image.src;
    }));
    return {cell:key,bbox:[0,0,w,h],dbu:1,images};
  }
  if (!cache.has(key)) {
    const pending = (async () => {
      const response = await fetch(assetDir + key + ".json.gz");
      if (!response.ok) throw new Error("Layout file not available");
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes[0] !== 31 || bytes[1] !== 139) return JSON.parse(new TextDecoder().decode(bytes));
      const json = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      return new Response(json).json();
    })().catch(error => { cache.delete(key); throw error; });
    cache.set(key,pending);
  }
  return cache.get(key);
}

function maskScene(data) {
  const [x,y,X,Y] = data.bbox, u = data.dbu, w=(X-x)*u, h=(Y-y)*u;
  const substrate = svgNode("g");
  substrate.append(svgNode("rect",{width:w,height:h,fill:"#12161f",stroke:"#64748b","stroke-width":Math.min(w,h)*.002}));
  const planes = [{g:substrate,slab:-3}];
  for (const [index,[name,colors]] of Object.entries(groupStyle).entries()) {
    const g = svgNode("g",{"data-mask-group":name});
    const native = svgNode("g",{transform:`translate(${-x*u} ${Y*u}) scale(${u} ${-u})`});
    if (data.images) {
      g.append(svgNode("image",{href:data.images[index],width:w,height:h,preserveAspectRatio:"none",opacity:[1,.78,.77][index]}));
    } else for (const [mask,color] of Object.entries(colors)) {
      if (data.paths[mask]) native.append(svgNode("path", {
        d:data.paths[mask], fill:color, opacity:opacity[mask] || 1, "fill-rule":"evenodd"
      }));
    }
    g.append(native);
    planes.push({g,depth:index});
  }
  // Present the tall channel along the long screen axis. Top view restores GDS orientation.
  stage.scene(w,h,planes,{yaw:h>3*w?80:-7,tilt:19});
  layerInputs.forEach(input => setLayer(input));
  $("#size-label").textContent = `${w.toFixed(3)} × ${h.toFixed(3)} µm`;
  map.dataset.cell = data.cell;
  map.setAttribute("aria-label", `${selected}, ${info[mode][0]}, GDS cell ${data.cell}. Drag to rotate or use the camera controls.`);
}

function setLayer(input) {
  const plane = map.querySelector(`[data-mask-group="${input.dataset.group}"]`);
  if (plane) plane.style.display = input.checked ? "" : "none";
}

function address(push=false) {
  const url = new URL(location.href);
  url.searchParams.delete("cell");
  if (selected) {
    url.searchParams.set("out", selected.slice(3));
    url.searchParams.set("view", mode);
    url.hash = "layout";
  } else {
    url.searchParams.delete("out");
    url.searchParams.delete("view");
    if (cellName) { url.searchParams.set("cell",cellName); url.hash="layout"; }
  }
  if (url.href!==location.href) history[push?"pushState":"replaceState"](null,"",url);
}

function resetTools() {
  stage.panMode=false;
  map.classList.remove("pan-mode");
  $("[data-action=pan]").setAttribute("aria-pressed","false");
  stage.separated=false;
  $("#separate").setAttribute("aria-pressed","false");
  layerInputs.forEach(input => { input.checked=true; });
}

async function openChannel(channel, nextMode="sink", scroll=false, updateURL=true, block="") {
  if (block ? !Object.hasOwn(library.modules,block) : (!Object.hasOwn(channels,channel) || !Object.hasOwn(info,nextMode) || nextMode==="block")) return;
  const fromDie = mode === "floor";
  if (fromDie && stage.camera) savedDie = {...stage.camera};
  const generation = ++renderId;
  selected=channel; mode=nextMode; select.value=channel;
  resetTools();
  const southern = Number(channel.slice(3)) < 24;
  const row = southern ? "South" : "North";
  const key = block || {sink:"led_power_slice",tap:"led_hv_tap",pixel:"led_pixel_dual18",monitor:"diag18_mon",full:"tap-full",pair:"input-pair"}[mode];
  const [name,description] = info[mode];
  cellName = Object.hasOwn(library.modules,key) ? key : "";
  picker.value=cellName;
  $("#crumb").textContent = block ? "/ Block library" : `/ ${channel} · ${row} row`;
  $("#detail-tabs").hidden = !!block;
  $("#layer-tools").hidden = false;
  $("#view-title").textContent = block || `${channel} · ${name}`;
  $("#stage-label").textContent = block || `${channel} / ${name}`;
  $("#layout-caption").textContent = description + (cellName ?
    ` ${key} · Standalone LVS correct · 0 local geometry markers · ${library.modules[key].context.toLocaleString("en-US")} boundary and density markers. Master orientation.` : "");
  $("#size-label").textContent = "";
  detailButtons.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.cell===mode)));
  map.replaceChildren();
  stage.planes=[];
  delete map.dataset.cell;
  map.setAttribute("aria-busy","true");
  status.textContent="Loading GDS geometry…"; status.hidden=false;
  if (updateURL) address(fromDie);
  if (scroll) document.getElementById("layout").scrollIntoView({block:"start"});
  try {
    const data = await loadCell(key);
    if (generation !== renderId) return;
    maskScene(data);
    status.hidden=true;
  } catch {
    if (generation !== renderId) return;
    status.textContent="Could not load this layout. ";
    const retry=document.createElement("button");
    retry.type="button"; retry.textContent="Retry";
    retry.onclick=() => openChannel(channel,nextMode,false,false,block);
    status.append(retry);
  } finally {
    if (generation===renderId) map.setAttribute("aria-busy","false");
  }
}

function showDie(update=true) {
  ++renderId;
  cellName=""; picker.value=""; selected=""; mode="floor"; select.value="";
  $("#crumb").textContent="";
  $("#detail-tabs").hidden=true; $("#layer-tools").hidden=true; status.hidden=true;
  $("#stage-label").textContent=$("#view-title").textContent="Die floorplan";
  $("#layout-caption").textContent="Top GDS · 48 channel placements around an empty digital window. I/O footprints are simplified. Pick an output to inspect the newer routed masters.";
  $("#size-label").textContent="3,350 × 2,100 µm";
  resetTools();
  floorScene(stage);
  if (savedDie) { stage.camera={...savedDie}; stage.draw(); }
  map.dataset.cell="die"; map.setAttribute("aria-busy","false");
  map.setAttribute("aria-label","Die floorplan. Click an output, or select a channel from the list.");
  if (update) address();
}

$("#go-die").onclick=() => showDie();
picker.onchange=()=>picker.value?openChannel("","block",false,true,picker.value):showDie();
select.onchange=() => select.value ? openChannel(select.value,mode==="floor"||mode==="block"?"sink":mode) : showDie();
detailButtons.forEach(b => b.onclick=() => openChannel(selected,b.dataset.cell));
layerInputs.forEach(input => input.onchange=() => setLayer(input));
$("#separate").onclick=e => {
  stage.separated=!stage.separated;
  if (stage.separated && stage.camera.tilt<20) stage.camera.tilt=32;
  e.currentTarget.setAttribute("aria-pressed",String(stage.separated)); stage.draw();
};
$("#die-view").onclick=e => {
  if (e.currentTarget.getAttribute("aria-pressed")==="true") hero.fit();
  else hero.fit({yaw:0,tilt:0});
};
document.querySelector(".toolrow").onclick=e => {
  const button=e.target.closest("[data-action]");
  if (!button || !stage.camera) return;
  const c=stage.camera;
  switch(button.dataset.action) {
    case "left": stage.rotation(c.yaw-15,c.tilt); break;
    case "right": stage.rotation(c.yaw+15,c.tilt); break;
    case "in": stage.zoomAt(1.4); break;
    case "out": stage.zoomAt(1/1.4); break;
    case "top": stage.fit({yaw:0,tilt:0}); break;
    case "fit": stage.fit(); break;
    case "pan":
      stage.panMode=!stage.panMode; map.classList.toggle("pan-mode",stage.panMode);
      button.setAttribute("aria-pressed",String(stage.panMode)); break;
  }
};
async function restoreLocation() {
  const query=new URLSearchParams(location.search);
  const block=query.get("cell");
  if (library && Object.hasOwn(library.modules,block)) return openChannel("","block",false,false,block);
  const n=query.get("out");
  if (n!==null && /^\d{1,2}$/.test(n)) {
    const channel="OUT"+n.padStart(2,"0");
    if (Object.hasOwn(channels,channel)) {
      const view=query.get("view")!=="block"&&Object.hasOwn(info,query.get("view"))?query.get("view"):"sink";
      return openChannel(channel,view,false,false);
    }
  }
  showDie(false);
}
window.addEventListener("popstate", restoreLocation);
document.querySelectorAll("a[data-block]").forEach(a=>a.onclick=e=>{
  if(!library||e.ctrlKey||e.metaKey||e.shiftKey) return;
  e.preventDefault();
  openChannel("","block",true,true,a.dataset.block);
});
async function init() {
  floorScene(hero); showDie(false);
  try {
    const res=await fetch(assetDir+"channels.json?v=54");
    if (!res.ok) throw new Error();
    channels=await res.json();
    library=await (await fetch("data/layout.json")).json();
    picker.length=1;select.length=1;
    for(const name of Object.keys(library.modules)) picker.add(new Option(name,name));
    for (const channel of Object.keys(channels).sort()) select.add(new Option(channel,channel));
    floorScene(hero); showDie(false);
    await restoreLocation();
  } catch {
    status.textContent="The channel map could not be loaded. "; status.hidden=false;
    const retry=document.createElement("button");
    retry.textContent="Retry"; retry.onclick=init; status.append(retry);
  }
}
init();
