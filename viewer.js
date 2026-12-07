import {Orbit, svgNode} from "./orbit.js";

const $ = s => document.querySelector(s);
const assetDir = "assets/views/";
const groupStyle = {
  devices: {well:"#1e3a8a", active:"#2563eb", gate:"#ff2e4c", resistor:"#fbbf24"},
  interconnect: {contact:"#fef08a", m1:"#00d2ff", v1:"#fde047", m2:"#ff4d6d"},
  top: {m3:"#3b82f6", plate:"#facc15", m4:"#f97316"}
};
const opacity = {well:.72, active:.90, gate:.94, resistor:.92, contact:.96, m1:.82, v1:.96, m2:.78, m3:.72, plate:.92, m4:.68};
const info = {
  sink:["60 mA current sink", "One repeated channel cell including its power LDMOS, current-setting circuitry and the diagnostic devices already placed in this row."],
  tap:["High-voltage tap", "External sensing cell for this row. The other sensing devices are already inside the current-sink cell."],
  full:["Complete sensing tap", "Standalone placement of all 93 sensing devices, including the three MIM capacitors above the low-voltage loads."],
  pair:["Matched input pair", "Standalone routed 24-unit PMOS input array with shared source diffusion and one N-well. The isolated array passed LVS."]
};
const cache = new Map();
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
  base.append(svgNode("rect",{width:3670,height:2300,fill:"#1e293b",rx:3}));
  const top = svgNode("g");
  top.append(svgNode("image",{href:"assets/die.svg?v=4",width:3670,height:2300}));
  for (const [channel,[x,y,width,height]] of Object.entries(channels)) {
    const hit = svgNode("rect",{x,y,width,height,class:"hit","data-channel":channel,
      role:"button","aria-label":`Inspect ${channel}`});
    const title = svgNode("title");
    title.textContent = `${channel} · ${Number(channel.slice(3))<24?"South":"North"} row`;
    hit.append(title);
    top.append(hit);
  }
  viewer.scene(3670,2300,[{g:base,slab:-9},{g:top}], {yaw:-12,tilt:32});
}

async function loadCell(key) {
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
  substrate.append(svgNode("rect",{width:w,height:h,fill:"#0b1120",stroke:"#38bdf8","stroke-width":Math.min(w,h)*.0025}));
  const planes = [{g:substrate,slab:-3}];
  for (const [index,[name,colors]] of Object.entries(groupStyle).entries()) {
    const g = svgNode("g",{"data-mask-group":name});
    const native = svgNode("g",{transform:`translate(${-x*u} ${Y*u}) scale(${u} ${-u})`});
    for (const [mask,color] of Object.entries(colors)) {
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
  if (selected) {
    url.searchParams.set("out", selected.slice(3));
    url.searchParams.set("view", mode);
    url.hash = "layout";
  } else {
    url.searchParams.delete("out");
    url.searchParams.delete("view");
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

async function openChannel(channel, nextMode="sink", scroll=false, updateURL=true) {
  if (!Object.hasOwn(channels,channel) || !Object.hasOwn(info,nextMode)) return;
  const fromDie = mode === "floor";
  if (fromDie && stage.camera) savedDie = {...stage.camera};
  const generation = ++renderId;
  selected=channel; mode=nextMode; select.value=channel;
  resetTools();
  const southern = Number(channel.slice(3)) < 24;
  const side = southern ? "s" : "n";
  const row = southern ? "South" : "North";
  const key = {sink:"sink-"+side,tap:"tap-"+side,full:"tap-full",pair:"input-pair"}[mode];
  const [name,description] = info[mode];
  $("#crumb").textContent = `/ ${channel} · ${row} row`;
  $("#detail-tabs").hidden = false;
  $("#layer-tools").hidden = false;
  $("#view-title").textContent = `${channel} · ${name}`;
  $("#stage-label").textContent = `${channel} / ${name}`;
  $("#layout-caption").textContent = description + (mode==="tap" ?
    ` This variant contains ${southern?89:80} of the 93 devices.` : "");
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
    retry.onclick=() => openChannel(channel,nextMode);
    status.append(retry);
  } finally {
    if (generation===renderId) map.setAttribute("aria-busy","false");
  }
}

function showDie(update=true) {
  ++renderId;
  selected=""; mode="floor"; select.value="";
  $("#crumb").textContent="";
  $("#detail-tabs").hidden=true; $("#layer-tools").hidden=true; status.hidden=true;
  $("#stage-label").textContent=$("#view-title").textContent="Die floorplan";
  $("#layout-caption").textContent="Two rows of 24 outputs surround the digital window. Die outlines are placed modules. Channel views show polygons from the streamed GDS cells.";
  $("#size-label").textContent="3,670 × 2,300 µm";
  resetTools();
  floorScene(stage);
  if (savedDie) { stage.camera={...savedDie}; stage.draw(); }
  map.dataset.cell="die"; map.setAttribute("aria-busy","false");
  map.setAttribute("aria-label","Die floorplan. Click an output, or select a channel from the list.");
  if (update) address();
}

$("#go-die").onclick=() => showDie();
select.onchange=() => select.value ? openChannel(select.value,mode==="floor"?"sink":mode) : showDie();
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
  const n=query.get("out");
  if (n!==null && /^\d{1,2}$/.test(n)) {
    const channel="OUT"+n.padStart(2,"0");
    if (Object.hasOwn(channels,channel)) {
      const view=Object.hasOwn(info,query.get("view"))?query.get("view"):"sink";
      return openChannel(channel,view,false,false);
    }
  }
  showDie(false);
}
window.addEventListener("popstate", restoreLocation);
async function init() {
  floorScene(hero); showDie(false);
  try {
    const res=await fetch(assetDir+"channels.json");
    if (!res.ok) throw new Error();
    channels=await res.json();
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
