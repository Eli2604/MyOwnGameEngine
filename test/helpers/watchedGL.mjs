/**
 * (WP-OPCOMPILE5, FEAT-337) A WebGL 2 stand-in (glStandIn.mjs, active) that keeps each program compiling for some frames
 * (KHR_parallel_shader_compile's completion status false till then) and records what would hold the page on a real driver:
 *
 *   early    every query that waits for the driver made of a program still compiling (its info log, its uniforms, its
 *            attributes, its link status: three's first use of a program; any other code's)
 *   sync     every query that waits for the GPU process at all, counted by name (the program queries above on any program,
 *            readPixels, finish, getError, checkFramebufferStatus, clientWaitSync, getBufferSubData)
 *   draws    every draw: { name (its program's SHADER_NAME), ready, bufs (the draw buffers bound: '0,1,2', '-' not drawn), frame, target }
 *   relinks  ANGLE's D3D11 back end's model (render/velocity.js velocitySolo, render/drawLayout.js): a program's pixel shader is
 *            linked for its first output alone; its first draw with any other set of draw buffers compiles it again, on the GPU
 *            process's thread, synchronously: { name, bufs, fragment (its text's characters) } for each program so drawn
 *
 *   const { gl, W } = watchedGL({ framesFor })   W.watching = true once set up; W.tick() after each frame
 *   framesFor(name) → how many frames a program of that name compiles for (default: the figure's 5, a twin or a stand-in 2, else 1)
 */
import { glStandIn } from './glStandIn.mjs';

const COMPLETION = 0x91b1;
export const defaultFrames = (name) => (name.endsWith(':motion') ? 2 : /^standIn/.test(name) ? 2 : /^operator/.test(name) ? 5 : 1);

export function watchedGL({ framesFor = defaultFrames } = {}) {
  const G = glStandIn({ active: true });
  const gl = G.gl;
  const o = {};
  const PROGRAM_Q = ['getProgramInfoLog', 'getActiveUniform', 'getActiveAttrib', 'getUniformLocation', 'getAttribLocation', 'getUniformBlockIndex'];
  const OTHER_Q = ['readPixels', 'finish', 'getError', 'checkFramebufferStatus', 'clientWaitSync', 'getBufferSubData'];
  for (const k of ['attachShader', 'linkProgram', 'getProgramParameter', 'getShaderInfoLog', 'getShaderParameter', 'useProgram', 'bindFramebuffer', 'drawBuffers', 'drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', ...PROGRAM_Q, ...OTHER_Q]) o[k] = gl[k];
  const W = { watching: false, frame: 0, progs: [], early: [], draws: [], sync: new Map(), relinks: [] };
  const ofShader = new Map();
  let cur = null, fb = null;
  const bufs = new Map(); // framebuffer → its draw buffers ('0,1,-')
  const nameOf = (pr) => /#define SHADER_NAME ([^\n]*)/.exec((pr.shaders ?? []).map((s) => s.src ?? '').join('\n'))?.[1]?.trim() || '?';
  const fragOf = (pr) => (pr.shaders ?? []).find((s) => !/\bgl_Position\s*=/.test(s.src ?? ''))?.src ?? '';
  const early = (fn, pr) => {
    if (W.watching && pr && pr.watched && !pr.done) W.early.push(`${fn}(${pr.name})`);
  };
  const sync = (k) => W.watching && W.sync.set(k, (W.sync.get(k) ?? 0) + 1);
  gl.attachShader = (pr, sh) => (ofShader.set(sh, pr), o.attachShader(pr, sh));
  gl.linkProgram = (pr) => {
    o.linkProgram(pr);
    pr.name = nameOf(pr);
    pr.watched = W.watching;
    pr.done = !W.watching;
    pr.born = W.frame;
    pr.layouts = new Set();
    W.progs.push(pr);
  };
  gl.getProgramParameter = (pr, p) => {
    if (p === COMPLETION) return !!pr.done;
    early('getProgramParameter', pr);
    sync('getProgramParameter');
    return o.getProgramParameter(pr, p);
  };
  for (const k of PROGRAM_Q) gl[k] = (pr, ...a) => (early(k, pr), sync(k), o[k](pr, ...a));
  for (const k of ['getShaderInfoLog', 'getShaderParameter']) gl[k] = (sh, p, ...a) => (p !== gl.SHADER_TYPE && (early(k, ofShader.get(sh)), sync(k)), o[k](sh, p, ...a));
  for (const k of OTHER_Q) gl[k] = (...a) => (sync(k), o[k](...a));
  gl.useProgram = (pr) => ((cur = pr), o.useProgram(pr));
  gl.bindFramebuffer = (t, f) => (t !== gl.READ_FRAMEBUFFER && (fb = f), o.bindFramebuffer(t, f));
  gl.drawBuffers = (b) => (bufs.set(fb, [...b].map((x) => (x === gl.NONE ? '-' : x === gl.BACK ? '0' : String(x - gl.COLOR_ATTACHMENT0))).join(',')), o.drawBuffers(b));
  const drew = () => {
    const b = bufs.get(fb) ?? '0';
    W.draws.push({ name: cur?.name ?? '?', ready: !!cur?.done, bufs: b, frame: W.frame, target: !!fb });
    // (its link's set: its first output alone, '0' and the rest '-'; another set drawn once: compiled again there)
    if (cur && W.watching && !cur.layouts.has(b)) {
      cur.layouts.add(b);
      const outs = b.split(',').filter((x) => x !== '-');
      if (outs.length > 1 || (outs.length === 1 && outs[0] !== '0')) W.relinks.push({ name: cur.name, bufs: b, fragment: fragOf(cur).length });
    }
  };
  for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) gl[k] = (...a) => (drew(), o[k](...a));
  W.tick = () => {
    W.frame++;
    for (const pr of W.progs) if (!pr.done && W.frame - pr.born >= framesFor(pr.name)) pr.done = true;
  };
  return { gl, W, sources: G.sources };
}
