/**
 * The HUD's route mini map (ui/routeMinimap.js): the route network (world/transport/routes/routeNet.js) drawn
 * in a small canvas at the corner of the HUD. The city's roads and the routes drawn on a terrain
 * are the same data: each line is an edge (a bridge is thicker, an underground way dashed), a
 * roundabout is a ring, a station a square (blue bus, red train), a crossing a cross, a bridge a
 * diamond, lights small yellow dots and the AI's waypoints small grey dots. The view is shown as
 * an arrow.
 */
import { worldRouteNet, minimapModel } from '../world/transport/routes/routeNet.js';
import { openContextMenu } from './contextMenu.js';

const COLOURS = { highway: '#e6dfd0', street: '#a9a498', avenue: '#e6dfd0', rail: '#c79a4b', path: '#9a8f78', canal: '#4db8ff', roundabout: '#e6dfd0' };
const SHOWCASE_COLOURS = { busStop: '#3a8ee0', trainStation: '#e0503a', streetlight: '#ffec96', sign: '#f0f0f0', billboard: '#ff9a4a', bench: '#b98a5a', fountain: '#4db8ff', statue: '#d8c9a3', flag: '#e0503a', kiosk: '#c79a4b', arch: '#ffd27a', planter: '#69c06b', bin: '#9a9a9a' };

export class RouteMinimap {
  constructor(parent = globalThis.document?.body, size = 190) {
    this.size = size;
    this.net = null;
    this.model = null;
    this.el = null;
    this.cv = null;
    if (!globalThis.document || !parent) return;
    this.el = document.createElement('div');
    this.el.id = 'routeMinimap';
    this.el.hidden = true;
    this.cv = document.createElement('canvas');
    this.cv.width = size * 2;
    this.cv.height = size * 2;
    this.cv.style.width = `${size}px`;
    this.cv.style.height = `${size}px`;
    this.el.append(this.cv);
    parent.append(this.el);
    this.cv.addEventListener('contextmenu', (ev) => this.onContextMenu(ev));
  }

  onContextMenu(ev) {
    ev.preventDefault();
    const ed = this.editor;
    if (!ed?.assistantApi || !this.model || !this.net) return;
    const rect = this.cv.getBoundingClientRect();
    const k = 2;
    const cx = (ev.clientX - rect.left) * k;
    const cy = (ev.clientY - rect.top) * k;
    // find the nearest waypoint marker on the minimap
    const wps = (this.model.markers ?? []).filter((m) => m.type === 'waypoint');
    let best = null, bestD = 10 * 10;
    for (const m of wps) {
      const d = (m.x * k - cx) ** 2 + (m.y * k - cy) ** 2;
      if (d < bestD) { bestD = d; best = m; }
    }
    if (!best) return;
    const idx = wps.indexOf(best);
    const wp = (this.net.waypoints ?? [])[idx];
    if (!wp) return;
    openContextMenu({
      x: ev.clientX,
      y: ev.clientY,
      title: 'Waypoint',
      items: [{ label: '📦 Bake waypoint props', action: async () => {
        try { await ed.assistantApi.call('waypointProps', { x: wp.x, z: wp.z, apply: true }); } catch (e) { console.warn('bake waypoint props', e); }
      } }],
    });
  }

  /** Draw the world's network, with the view's pose { x, z, yaw } (radians, the way it looks). */
  update(w, pose = null) {
    if (!this.cv) return;
    const net = worldRouteNet(w);
    if (!net?.nodes?.length) {
      this.el.hidden = true;
      return;
    }
    this.el.hidden = false;
    if (this.net !== net) {
      this.net = net;
      this.model = minimapModel(net, { width: this.size, height: this.size });
    }
    drawMinimap(this.cv, this.model, pose);
  }
}

/** The model drawn on a canvas (2× for sharpness). */
export function drawMinimap(cv, model, pose = null) {
  const g = cv.getContext?.('2d');
  if (!g || !model) return;
  const k = 2;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, cv.width, cv.height);
  g.fillStyle = 'rgba(16,18,22,0.82)';
  g.beginPath();
  g.roundRect ? g.roundRect(0, 0, cv.width, cv.height, 12 * k) : g.rect(0, 0, cv.width, cv.height);
  g.fill();
  g.save();
  g.scale(k, k);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const L of model.lines ?? []) {
    if (L.points.length < 2) continue;
    g.beginPath();
    g.moveTo(L.points[0][0], L.points[0][1]);
    for (let i = 1; i < L.points.length; i++) g.lineTo(L.points[i][0], L.points[i][1]);
    g.setLineDash(L.underground ? [3, 3] : []);
    g.strokeStyle = COLOURS[L.kind] ?? '#b9b4a8';
    g.globalAlpha = L.underground ? 0.6 : 0.95;
    g.lineWidth = Math.max(1.4, Math.min(6, (L.lanes ?? 1) * 0.9 + (L.bridge ? 1.6 : 0)));
    g.stroke();
  }
  g.setLineDash([]);
  g.globalAlpha = 1;
  for (const m of model.markers ?? []) {
    const { x, y, type } = m;
    if (type === 'waypoint') {
      g.fillStyle = 'rgba(220,220,220,0.45)';
      g.beginPath();
      g.arc(x, y, 0.9, 0, Math.PI * 2);
      g.fill();
    } else if (type === 'light') {
      g.fillStyle = m.side === 'middle' ? 'rgba(255,236,150,0.85)' : 'rgba(255,236,150,0.6)';
      g.beginPath();
      g.arc(x, y, 0.9, 0, Math.PI * 2);
      g.fill();
    } else if (type === 'station') {
      g.fillStyle = m.kind === 'train' ? '#e0503a' : '#3a8ee0';
      g.fillRect(x - 3, y - 3, 6, 6);
    } else if (type === 'roundabout') {
      g.strokeStyle = '#ffd27a';
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(x, y, 4, 0, Math.PI * 2);
      g.stroke();
    } else if (type === 'crossing') {
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(x - 2.5, y);
      g.lineTo(x + 2.5, y);
      g.moveTo(x, y - 2.5);
      g.lineTo(x, y + 2.5);
      g.stroke();
    } else if (type === 'bridge') {
      g.strokeStyle = '#ff9a4a';
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(x - 3, y);
      g.lineTo(x, y - 3);
      g.lineTo(x + 3, y);
      g.lineTo(x, y + 3);
      g.closePath();
      g.stroke();
    } else if (type === 'showcase') {
      // a showcase object: its colour by kind (a sign of its name reads as a white square)
      g.fillStyle = SHOWCASE_COLOURS[m.kind] ?? '#ff9a4a';
      g.strokeStyle = '#1a1a1a';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x - 3.2, y);
      g.lineTo(x, y - 3.2);
      g.lineTo(x + 3.2, y);
      g.lineTo(x, y + 3.2);
      g.closePath();
      g.fill();
      g.stroke();
    }
  }
  if (pose && Number.isFinite(pose.x)) {
    const B = model.bounds ?? { x0: 0, z0: 0 };
    const px = model.ox + (pose.x - B.x0) * model.scale;
    const py = model.oz + (pose.z - B.z0) * model.scale;
    if (px >= 0 && py >= 0 && px <= model.width && py <= model.height) {
      const a = pose.yaw ?? 0;
      g.save();
      g.translate(px, py);
      g.rotate(-a);
      g.fillStyle = '#ff9a4a';
      g.strokeStyle = '#1a1a1a';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, -5);
      g.lineTo(3.5, 4);
      g.lineTo(0, 2);
      g.lineTo(-3.5, 4);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
    }
  }
  g.restore();
}
