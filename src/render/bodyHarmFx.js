import * as THREE from 'three';
import { REGION_GEO, BW_REGIONS } from '../sim/bodyWeather.js';

/**
 * What can happen to a body, drawn (PLAN3 DF; the state: sim/bodyHarm.js, ai/magic.js):
 *  - **severed parts** (w.bodyParts): each a limb of his clothes' colour (a sleeve, a trouser leg),
 *    the hand or the boot at its far end, the head with its hair; at the cut a disc showing the
 *    anatomy there (render: a canvas drawn once a kind: the skin's thin rim, the yellow fat, the
 *    dark red muscle in its bundles, the bone's ivory ring with its marrow; two bones in a forearm or
 *    a shin; the neck's spine, windpipe and arteries), wet with blood;
 *  - on his figure (render/enemies.js's, after its clip): the **severed bone** folded to nothing at
 *    its joint and a **stump** there (the same cut disc on the parent bone, facing along the limb);
 *    a **crushed** part squashed (its bones scaled flat across the blow, the rest of him kept);
 *  - **burning**: flames over the regions alight (sim/bodyHarm.js e.burn.r: his legs, then up),
 *    lying along him when he is down or rolling; their number by his distance (LOD: all near, a
 *    half to 60 m, a fifth to 120 m, none beyond); the char is his skin's mud mask (sim/bodyWeather.js);
 *  - **the unseen** (e.invisible): his figure hidden, and his place on the screen handed to the
 *    post's senses pass (render/post.js SENSES: the light bent round him, more as he moves); the 4
 *    nearest within 80 m. Without the post pass (the low tiers) he shows while he runs, else not;
 *  - **your senses** (player/walk.js view.playerSenses) into the same pass.
 *
 *   update(dt, { world, enemies (render/enemies.js), camera, post, root, flames, playerSenses })
 *   stats: { parts, stumps, crushed, burning, flames, unseen, ms }
 */
const MAX_PARTS = 24, MAX_UNSEEN = 4, UNSEEN_R = 80;
const SKIN = 0xc8987a, CLOTH = 0x4d5238, BOOT = 0x2a2520, HAIR = 0x2b2018;
/** The figure's bone a part hangs from, and the child bone that points along it (its stump faces that way). */
const STUMP = { head: ['neck', null], upperArmL: ['chest', 'foreArmL'], upperArmR: ['chest', 'foreArmR'], foreArmL: ['upperArmL', 'handL'], foreArmR: ['upperArmR', 'handR'], handL: ['foreArmL', null], handR: ['foreArmR', null], thighL: ['hips', 'shinL'], thighR: ['hips', 'shinR'], shinL: ['thighL', 'footL'], shinR: ['thighR', 'footR'] };
/** How a crushed zone squashes his bones (scale x, y, z at full; the child undone by its inverse). */
const CRUSH_BONES = { head: [['head', [1.3, 0.45, 1.25]]], torso: [['chest', [1.18, 0.62, 0.62], ['neck', 'upperArmL', 'upperArmR']]], legL: [['shinL', [1.25, 0.8, 0.45], ['footL']]], legR: [['shinR', [1.25, 0.8, 0.45], ['footR']]], armL: [['foreArmL', [1.3, 0.85, 0.45], ['handL']]], armR: [['foreArmR', [1.3, 0.85, 0.45], ['handR']]] };

/** The cut's face, drawn once a kind ('limb' one bone, 'twin' two, 'neck'). */
function cutTexture(kind) {
  const S = 128, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const C = S / 2;
  const disc = (r, col) => {
    g.beginPath();
    g.arc(C, C, r * C, 0, Math.PI * 2);
    g.fillStyle = col;
    g.fill();
  };
  disc(1, '#d9a38a'); // skin
  disc(0.95, '#e8c86a'); // fat
  disc(0.8, '#7a1414'); // muscle
  // the muscle's bundles (fascia between)
  g.strokeStyle = 'rgba(210,170,150,0.35)';
  g.lineWidth = 1.2;
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + 0.3;
    g.beginPath();
    g.moveTo(C + Math.cos(a) * C * 0.2, C + Math.sin(a) * C * 0.2);
    g.quadraticCurveTo(C + Math.cos(a + 0.4) * C * 0.5, C + Math.sin(a + 0.4) * C * 0.5, C + Math.cos(a + 0.2) * C * 0.78, C + Math.sin(a + 0.2) * C * 0.78);
    g.stroke();
  }
  const bone = (x, y, r) => {
    g.beginPath();
    g.arc(C + x * C, C + y * C, r * C, 0, Math.PI * 2);
    g.fillStyle = '#efe6cf';
    g.fill();
    g.beginPath();
    g.arc(C + x * C, C + y * C, r * C * 0.55, 0, Math.PI * 2);
    g.fillStyle = '#8a2a20'; // marrow
    g.fill();
  };
  if (kind === 'neck') {
    bone(0, 0.35, 0.22); // the spine at the back
    g.beginPath();
    g.arc(C, C - C * 0.35, C * 0.16, 0, Math.PI * 2); // the windpipe
    g.fillStyle = '#2a0a08';
    g.fill();
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(C + s * C * 0.42, C - C * 0.1, C * 0.07, 0, Math.PI * 2);
      g.fillStyle = '#c01818';
      g.fill();
    }
  } else if (kind === 'twin') {
    bone(-0.22, 0.05, 0.17);
    bone(0.24, -0.02, 0.13);
  } else bone(0, 0, 0.26);
  // wet with blood
  const gr = g.createRadialGradient(C, C, C * 0.2, C, C, C);
  gr.addColorStop(0, 'rgba(120,0,0,0.0)');
  gr.addColorStop(1, 'rgba(110,0,0,0.35)');
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const cutKind = (seg) => (seg === 'neck' || seg === 'head' ? 'neck' : /^(foreArm|shin)/.test(seg) ? 'twin' : 'limb');

export class BodyHarmFx {
  constructor(parent) {
    this.root = new THREE.Group();
    this.root.name = 'bodyHarmFx';
    parent.add(this.root);
    this.cutMat = {};
    for (const k of ['limb', 'twin', 'neck']) this.cutMat[k] = typeof document === 'undefined' ? new THREE.MeshStandardMaterial({ color: 0x7a1414 }) : new THREE.MeshStandardMaterial({ map: cutTexture(k), roughness: 0.35, metalness: 0, side: THREE.DoubleSide });
    this.disc = new THREE.CircleGeometry(1, 20);
    this.limbGeo = new THREE.CylinderGeometry(0.88, 1, 1, 12, 1, true);
    this.ballGeo = new THREE.SphereGeometry(1, 14, 10);
    this.boxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.skinMat = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.6 });
    this.bootMat = new THREE.MeshStandardMaterial({ color: BOOT, roughness: 0.8 });
    this.hairMat = new THREE.MeshStandardMaterial({ color: HAIR, roughness: 0.9 });
    this.parts = new Map(); // part → its group
    this._v = new THREE.Vector3();
    this._w = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._up = new THREE.Vector3(0, 1, 0);
    this.stats = { parts: 0, stumps: 0, crushed: 0, burning: 0, flames: 0, unseen: 0, ms: 0 };
    this.t = 0;
  }

  /** A part's look: the limb (its clothes), its far end (a hand, a boot), the cut at its near end. */
  makePart(q) {
    const G = new THREE.Group();
    const cloth = new THREE.MeshStandardMaterial({ color: q.look?.cloth ? new THREE.Color(q.look.cloth) : CLOTH, roughness: 0.85 });
    const L = q.len, r = q.r;
    if (q.kind === 'head') {
      const head = new THREE.Mesh(this.ballGeo, this.skinMat);
      head.scale.set(r * 0.9, r * 1.15, r);
      head.position.y = L * 0.12;
      const hair = new THREE.Mesh(this.ballGeo, this.hairMat);
      hair.scale.set(r * 0.95, r * 0.7, r * 1.02);
      hair.position.set(0, L * 0.12 + r * 0.45, -r * 0.08);
      const neck = new THREE.Mesh(this.limbGeo, this.skinMat);
      neck.scale.set(r * 0.55, L * 0.35, r * 0.55);
      neck.position.y = -L * 0.32;
      G.add(head, hair, neck);
    } else {
      const sleeve = new THREE.Mesh(this.limbGeo, cloth);
      const endL = q.kind === 'hand' ? 0 : q.kind === 'leg' || q.kind === 'shin' ? 0.16 : 0.12;
      sleeve.scale.set(r, L - endL, r);
      sleeve.position.y = -endL / 2;
      if (q.kind !== 'hand') G.add(sleeve);
      if (q.kind === 'leg' || q.kind === 'shin') {
        const boot = new THREE.Mesh(this.boxGeo, this.bootMat);
        boot.scale.set(r * 1.6, endL, r * 3.2);
        boot.position.set(0, L / 2 - endL / 2, r * 0.8);
        G.add(boot);
      } else {
        const hand = new THREE.Mesh(this.ballGeo, this.skinMat);
        hand.scale.set(r * 0.85, q.kind === 'hand' ? L * 0.5 : 0.09, r * 0.5);
        hand.position.y = q.kind === 'hand' ? 0 : L / 2 - 0.05;
        G.add(hand);
      }
    }
    const cap = new THREE.Mesh(this.disc, this.cutMat[cutKind(q.seg)]);
    cap.scale.setScalar(q.kind === 'head' ? r * 0.6 : r * 1.02);
    cap.rotation.x = Math.PI / 2; // (facing -y: the cut end)
    cap.position.y = -L / 2 + 0.002;
    G.add(cap);
    G.traverse((o) => (o.castShadow = true));
    this.root.add(G);
    return G;
  }

  /** His figure: the severed bones folded, the stumps, the crushed parts; given back when the figure goes to another. */
  figureHarm(e, f) {
    const H = f.harm;
    if (H && (H.owner !== e || (!e.severed && !e.crushed))) this.restore(f);
    if (!e.severed && !e.crushed) return;
    if (!f.bones) return;
    const S = (f.harm ??= { owner: e, scaled: new Set(), caps: [] });
    S.owner = e;
    // folded at the joint: the part's bone and all it carries (the skinned mesh follows to nothing)
    for (const c of e.cuts ?? []) {
      const name = c.bone;
      const B = f.bones[name];
      if (!B) continue;
      B.scale.setScalar(1e-3);
      S.scaled.add(name);
      if (!S.caps.some((x) => x.bone === name)) {
        const [parentName, childName] = STUMP[name] ?? [];
        const P = f.bones[parentName];
        if (!P) continue;
        const cap = new THREE.Mesh(this.disc, this.cutMat[cutKind(c.seg)]);
        cap.scale.setScalar((c.cut?.r ?? 0.05) * (name === 'head' ? 0.75 : 1.08));
        P.add(cap);
        S.caps.push({ bone: name, cap, child: childName });
      }
    }
    // the stumps: at the joint, facing along where the limb went (the bone's own turn this frame)
    for (const s of S.caps) {
      const B = f.bones[s.bone];
      s.cap.position.copy(B.position);
      const ch = s.child ? f.bones[s.child] : null;
      this._v.copy(ch ? ch.position : this._up).normalize();
      this._q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this._v);
      s.cap.quaternion.copy(B.quaternion).multiply(this._q);
      s.cap.position.addScaledVector(this._v.applyQuaternion(B.quaternion), 0.004);
    }
    // crushed: squashed across the blow, the parts beyond it kept their size
    if (e.crushed) {
      for (const [zone, k0] of Object.entries(e.crushed.zones ?? {})) {
        const k = Math.min(1, k0);
        for (const [bone, sc, kids] of CRUSH_BONES[zone] ?? []) {
          const B = f.bones[bone];
          if (!B) continue;
          const x = 1 + (sc[0] - 1) * k, y = 1 + (sc[1] - 1) * k, z = 1 + (sc[2] - 1) * k;
          if (!(e.cuts ?? []).some((c) => c.bone === bone)) B.scale.set(x, y, z);
          S.scaled.add(bone);
          for (const kid of kids ?? []) {
            const K = f.bones[kid];
            if (!K || (e.cuts ?? []).some((c) => c.bone === kid)) continue;
            K.scale.set(1 / x, 1 / y, 1 / z);
            S.scaled.add(kid);
          }
        }
      }
    }
  }

  restore(f) {
    const H = f.harm;
    if (!H) return;
    for (const n of H.scaled) f.bones?.[n]?.scale.setScalar(1);
    for (const s of H.caps) s.cap.removeFromParent();
    f.harm = null;
  }

  /** Flames over the regions alight (LOD by his distance). */
  burnFlames(e, flames, camP) {
    const B = e.burn;
    if (!B?.lit || !flames) return 0;
    const d = camP ? Math.hypot(e.p[0] - camP.x, e.p[1] - camP.y, e.p[2] - camP.z) : 0;
    const lod = d < 25 ? 1 : d < 60 ? 0.5 : d < 120 ? 0.2 : 0;
    if (!lod) return 0;
    const lying = e.dead || e.down || /^roll/.test(e.anim ?? '') || e.thrown;
    const s = Math.sin(e.yaw ?? 0), c = Math.cos(e.yaw ?? 0);
    let n = 0;
    for (let i = 0; i < B.r.length; i++) {
      const r = B.r[i];
      if (r <= 0 || Math.random() > r * 1.6 * lod) continue;
      const G = REGION_GEO[i];
      const hgt = G.lo + Math.random() * (G.hi - G.lo);
      // (lying: along him, a body's thickness off the ground)
      const along = lying ? hgt - 0.9 : 0;
      const side = /L$/.test(BW_REGIONS[i]) ? 0.12 : /R$/.test(BW_REGIONS[i]) ? -0.12 : 0;
      const x = e.p[0] + s * along + c * side + (Math.random() - 0.5) * 0.18;
      const z = e.p[2] + c * along - s * side + (Math.random() - 0.5) * 0.18;
      const y = e.p[1] + (lying ? 0.1 + Math.random() * 0.25 : hgt);
      flames.spawn(x, y, z, 0, 0.9 + r, 0, 0.25 + 0.2 * r, 0.16 + 0.14 * r, 0, 0.75 + 0.2 * r);
      n++;
    }
    return n;
  }

  /**
   * Each frame, after the figures' clips (render/view.js, after render/enemies.js update).
   * o: { world, enemies, camera, post, root, flames, playerSenses }.
   */
  update(dt, o = {}) {
    const t0 = performance.now();
    this.t += dt;
    const w = o.world;
    const S = this.stats;
    S.stumps = S.crushed = S.burning = S.flames = S.unseen = 0;
    // the parts
    const live = new Set(w?.bodyParts ?? []);
    for (const [q, G] of this.parts) if (!live.has(q)) {
      G.removeFromParent();
      G.traverse((x) => x.material && x.material !== this.skinMat && x.material !== this.bootMat && x.material !== this.hairMat && !Object.values(this.cutMat).includes(x.material) && x.material.dispose());
      this.parts.delete(q);
    }
    for (const q of w?.bodyParts ?? []) {
      let G = this.parts.get(q);
      if (!G) {
        if (this.parts.size >= MAX_PARTS) continue;
        this.parts.set(q, (G = this.makePart(q)));
      }
      G.position.set(q.c[0], q.c[1], q.c[2]);
      this._v.set(q.axis[0], q.axis[1], q.axis[2]);
      G.quaternion.setFromUnitVectors(this._up, this._v.normalize());
    }
    S.parts = this.parts.size;
    if (!w) return S;
    const pool = o.enemies?.pool;
    const camP = o.camera?.position;
    // (the camera in the root's frame: the men's positions are in it)
    const cam = camP && o.root ? o.root.worldToLocal((this._cam ??= new THREE.Vector3()).copy(camP)) : camP;
    const unseen = [];
    for (const e of w.enemies ?? []) {
      if (!e?.p) continue;
      const f = pool?.of?.(e);
      if (f) {
        this.figureHarm(e, f);
        if (f.harm) S.stumps += f.harm.caps.length;
      }
      if (e.crushed) S.crushed++;
      if (e.burn?.lit) {
        S.burning++;
        S.flames += this.burnFlames(e, o.flames, cam);
      }
      if (e.invisible && f) {
        // moving: how fast (its own track of him, frame to frame)
        const prev = (f.invPrev ??= e.p.slice());
        const sp = dt > 0 ? Math.hypot(e.p[0] - prev[0], e.p[2] - prev[2]) / dt : 0;
        f.invPrev = e.p.slice();
        f.invSp = (f.invSp ?? 0) * 0.8 + 0.2 * Math.min(8, sp);
        const k = e.invisible.k ?? 1;
        const d = cam ? Math.hypot(e.p[0] - cam.x, e.p[2] - cam.z) : 0;
        if (k > 0.4 && (o.post || f.invSp < 2)) f.group.visible = false;
        if (o.post && k > 0.05 && d < UNSEEN_R) unseen.push({ e, d, k, sp: f.invSp });
      }
    }
    // the post's senses pass: the unseen's shimmer on the screen, your own senses
    const P = o.post?.senses;
    if (P) {
      const U = P.material.uniforms;
      unseen.sort((a, b) => a.d - b.d);
      let n = 0;
      for (const u of unseen.slice(0, MAX_UNSEEN)) {
        const e = u.e;
        const A = this.toScreen(o, e.p[0], e.p[1] + 0.05, e.p[2]);
        const B = this.toScreen(o, e.p[0], e.p[1] + (e.dead || e.down ? 0.3 : 1.78), e.p[2]);
        if (!A || !B) continue;
        // (his width on the screen: 0.32 m at his distance)
        const C = this.toScreen(o, e.p[0], e.p[1] + 0.9, e.p[2], 0.32);
        if (!C) continue;
        U.uCapA.value[n].set(A.x, A.y);
        U.uCapB.value[n].set(B.x, B.y);
        U.uCapW.value[n] = Math.max(0.004, C.w);
        U.uCapK.value[n] = u.k * Math.min(1, 0.12 + 0.3 * u.sp);
        n++;
      }
      S.unseen = n;
      U.uN.value = n;
      const ps = o.playerSenses ?? {};
      U.uBlind.value = ps.blind ?? 0;
      U.uDust.value = ps.dust ?? 0;
      U.uDizzy.value = ps.dizzy ?? 0;
      U.uTime.value = this.t;
      const cam3 = o.camera;
      U.uAspect.value = cam3?.aspect ?? 1;
      P.enabled = n > 0 || U.uBlind.value > 0.01 || U.uDust.value > 0.01 || U.uDizzy.value > 0.01;
    }
    S.ms = performance.now() - t0;
    return S;
  }

  /** A point of the root's frame on the screen (0..1, y up), its width (m) there as a share of the screen's width; null behind. */
  toScreen(o, x, y, z, width = 0) {
    const cam = o.camera;
    if (!cam) return null;
    const v = this._v.set(x, y, z);
    if (o.root) o.root.localToWorld(v);
    const W = width ? this._w.copy(v) : null;
    v.project(cam);
    if (v.z > 1 || v.z < -1) return null;
    const out = { x: v.x * 0.5 + 0.5, y: v.y * 0.5 + 0.5, w: 0 };
    if (W) {
      const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
      W.addScaledVector(right, width).project(cam);
      out.w = Math.abs(W.x * 0.5 + 0.5 - out.x);
    }
    return out;
  }
}
