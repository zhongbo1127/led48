const NS = "http://www.w3.org/2000/svg";
export function svgNode(name, attrs = {}) {
  const element = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
  return element;
}
const limit = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const rad = Math.PI / 180;

// An orthographic camera, with the drawing in micrometres and projection in CSS pixels.
export class Orbit {
  constructor(svg, onPick, onChange) {
    this.svg = svg;
    this.onPick = onPick;
    this.onChange = onChange;
    this.contacts = new Map();
    this.panMode = false;
    this.separated = false;
    this.planes = [];
    this.resize = new ResizeObserver(() => this.draw());
    this.resize.observe(svg);
    svg.addEventListener("pointerdown", e => this.start(e));
    svg.addEventListener("pointermove", e => this.move(e));
    svg.addEventListener("pointerup", e => this.end(e, false));
    svg.addEventListener("pointercancel", e => this.end(e, true));
    svg.addEventListener("wheel", e => {
      if (!this.camera) return;
      e.preventDefault();
      const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? svg.clientHeight : 1;
      this.zoomAt(Math.exp(-limit(e.deltaY * scale, -480, 480) * .0021), this.point(e));
    }, {passive:false});
    svg.addEventListener("keydown", e => this.key(e));
  }

  scene(width, height, planes, initial) {
    this.width = width;
    this.height = height;
    this.planes = planes;
    this.initial = initial;
    this.svg.replaceChildren(...planes.map(p => p.g));
    this.fit();
  }

  fit(pose = this.initial) {
    this.camera = {yaw:pose.yaw, tilt:pose.tilt, frameYaw:pose.yaw, frameTilt:pose.tilt, zoom:1, x:0, y:0};
    this.draw();
  }

  rotation(yaw, tilt) {
    this.camera.yaw = ((yaw + 180) % 360 + 360) % 360 - 180;
    this.camera.tilt = limit(tilt, 0, 78);
    this.draw();
  }

  zoomAt(factor, cursor) {
    const c = this.camera;
    const zoom = limit(c.zoom * factor, .35, 48);
    const ratio = zoom / c.zoom;
    const [x,y] = cursor || [0,0];
    c.x = x + (c.x - x) * ratio;
    c.y = y + (c.y - y) * ratio;
    c.zoom = zoom;
    this.draw();
  }

  draw() {
    if (!this.camera) return;
    const {clientWidth:w, clientHeight:h} = this.svg;
    if (!w || !h) return;
    const c = this.camera;
    const baseAngle = c.frameYaw * rad;
    const boundW = this.width*Math.abs(Math.cos(baseAngle)) + this.height*Math.abs(Math.sin(baseAngle));
    const boundH = (this.width*Math.abs(Math.sin(baseAngle)) + this.height*Math.abs(Math.cos(baseAngle))) * Math.cos(c.frameTilt*rad);
    const s = Math.min(w*.89/boundW, h*.82/boundH)*c.zoom;
    const angle = c.yaw*rad, tilt = c.tilt*rad;
    const a = s*Math.cos(angle), b = s*Math.sin(angle)*Math.cos(tilt);
    const m = -s*Math.sin(angle), d = s*Math.cos(angle)*Math.cos(tilt);
    const tx = w/2+c.x-(a*this.width+m*this.height)/2;
    const ty = h/2+c.y-(b*this.width+d*this.height)/2;
    const spread = (this.separated ? 18 : 0) * Math.sqrt(c.zoom);
    this.svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    for (const plane of this.planes) {
      const lift = (plane.depth || 0)*spread + (plane.slab || 0)*Math.sqrt(c.zoom);
      plane.g.setAttribute("transform", `matrix(${a} ${b} ${m} ${d} ${tx} ${ty-lift*Math.sin(tilt)})`);
    }
    this.onChange?.(c);
  }

  point(e) {
    const r = this.svg.getBoundingClientRect();
    return [e.clientX-r.left-r.width/2, e.clientY-r.top-r.height/2];
  }

  start(e) {
    if (!this.camera || ![0,1].includes(e.button) || this.contacts.size >= 2) return;
    const [x,y] = this.point(e);
    this.contacts.set(e.pointerId, {x,y,startX:x,startY:y,moved:false,
      channel:e.target.closest("[data-channel]")?.dataset.channel, pan:e.shiftKey||e.button===1||this.panMode});
    this.svg.setPointerCapture(e.pointerId);
    if (this.contacts.size === 2) for (const p of this.contacts.values()) p.moved = true;
  }

  move(e) {
    const p = this.contacts.get(e.pointerId);
    if (!p) return;
    const [x,y] = this.point(e);
    const dx = x-p.x, dy = y-p.y;
    if (this.contacts.size === 2) {
      const q = [...this.contacts.values()].find(entry => entry !== p);
      const oldDistance = Math.hypot(p.x-q.x,p.y-q.y);
      const distance = Math.hypot(x-q.x,y-q.y);
      if (oldDistance > 2 && distance > 2) {
        this.zoomAt(distance/oldDistance, [(p.x+q.x)/2,(p.y+q.y)/2]);
        this.camera.x += dx/2;
        this.camera.y += dy/2;
      }
    } else {
      if (!p.moved && Math.hypot(x-p.startX,y-p.startY) < 4) return;
      p.moved = true;
      if (p.pan) {
        this.camera.x += dx;
        this.camera.y += dy;
      } else {
        this.rotation(this.camera.yaw+dx*.45,this.camera.tilt+dy*.35);
      }
    }
    p.x=x; p.y=y;
    this.svg.classList.add("is-dragging");
    this.draw();
  }

  end(e, cancelled) {
    const p = this.contacts.get(e.pointerId);
    if (!p) return;
    this.contacts.delete(e.pointerId);
    if (!this.contacts.size) this.svg.classList.remove("is-dragging");
    if (!cancelled && !p.moved && !p.pan && p.channel) this.onPick(p.channel);
  }

  key(e) {
    if (!this.camera) return;
    const c=this.camera;
    switch (e.key) {
      case "ArrowLeft": this.rotation(c.yaw-12,c.tilt); break;
      case "ArrowRight": this.rotation(c.yaw+12,c.tilt); break;
      case "ArrowUp": this.rotation(c.yaw,c.tilt+8); break;
      case "ArrowDown": this.rotation(c.yaw,c.tilt-8); break;
      case "+": case "=": this.zoomAt(1.3); break;
      case "-": this.zoomAt(1/1.3); break;
      case "Home": this.fit(); break;
      default: return;
    }
    e.preventDefault();
  }
}
