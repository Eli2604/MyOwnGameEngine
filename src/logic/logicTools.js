/**
 * The assistant's tools for the game logic (FEAT-152: scene.logic, its rules and scripts; logic/rules.js,
 * logic/scriptHost.js): read them, check them, write and fix them, each edit previewed and applied as one
 * undo step of the scene (editor/assistantApi.js mixes these in; editor/assistantTools.js lists LOGIC_TOOLS).
 * A rule or a script that does not check is refused with what is wrong, so the assistant can fix it.
 */
import { normalizeLogic, checkRules, ruleText, TRIGGERS, LOGIC_ACTIONS, WORLD_ACTIONS, logicLimit, LOGIC_LIMIT_RANGE } from './rules.js';
import { checkScript } from './scriptHost.js';

const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const obj = (properties = {}, required = [], description) => ({ type: 'object', ...(description ? { description } : {}), properties, required, additionalProperties: false });
const ANY_OBJ = (description) => ({ type: 'object', description });
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

const RULE_HELP = `{ id, name?, on: { event, match?, count? } | { start: true } | { every: s } | { after: s } | { when: condition }, if?: condition (the story's: flag/is, counter/atLeast|below, agent/state, group/state, object/state, item, said, met, all/any/not; chance), do: [actions: say, set { flags, add, counters }, emit + fields, wait (s), if/then/else, enable, disable, log, or a world action: ${WORLD_ACTIONS.join(', ')}], once?, cooldown?, enabled? }`;
const SCRIPT_HELP = 'JavaScript run in a sandbox (a worker; an endless loop is stopped): on(type, [match], fn), every(s, fn), after(s, fn), cancel(id), onStart(fn), onFrame(fn), flag/setFlag, counter/add/setCounter, say, emit(type, fields), act(worldAction), enableRule/disableRule, log, world { time, place, agent(n), group(n), object(n), player() }, self, store (kept on hot reload), random(). No eval, import, constructor, prototype.';

/** The tool table's entries (editor/assistantTools.js TOOLS). */
export const LOGIC_TOOLS = [
  { name: 'listLogic', kind: 'read', title: 'Game logic', description: 'The scene’s game logic: its rules (event → condition → actions, in words and in full) and its scripts (JavaScript, with their check), and while the game plays: flags, counters, which rules fired, the scripts’ errors and the trace.', input: obj() },
  { name: 'checkLogic', kind: 'read', title: 'Check game logic', description: 'Check a rule (as setLogicRule takes it) or a script’s code without saving it: what is wrong.', input: obj({ rule: ANY_OBJ('A rule.'), source: str('A script’s code.') }) },
  { name: 'setLogicRule', kind: 'edit', title: 'Set a rule', description: 'Add a rule to the scene’s game logic, or replace the one with its id. Refused with what is wrong when it does not check (checkLogic).', input: obj({ rule: ANY_OBJ(`The rule: ${RULE_HELP}`) }, ['rule']) },
  { name: 'deleteLogicRule', kind: 'edit', title: 'Delete a rule', description: 'Delete a rule of the scene’s game logic by its id.', input: obj({ id: str('The rule’s id.') }, ['id']) },
  { name: 'setLogicScript', kind: 'edit', title: 'Set a script', description: `Add a game script to the scene, or replace the one with its id (hot reloaded while the game plays). ${SCRIPT_HELP}`, input: obj({ id: str('The script’s id.'), name: str('A name.'), source: str('Its code.'), target: ANY_OBJ('What it belongs to: { object | agent | group: name } (its self).'), enabled: { type: 'boolean', description: '[true]' } }, ['id', 'source']) },
  { name: 'setLogicLimit', kind: 'edit', title: 'Script time limit', description: 'The scene’s script time limit (ms, 50–10000, default 1000): a script that runs longer is stopped.', input: obj({ ms: { type: 'number', description: 'Milliseconds.' } }, ['ms']) },
  { name: 'deleteLogicScript', kind: 'edit', title: 'Delete a script', description: 'Delete a game script of the scene by its id.', input: obj({ id: str('The script’s id.') }, ['id']) },
];
export const LOGIC_TOOL_NAMES = LOGIC_TOOLS.map((t) => t.name);

/** The running game's logic (logic/logicRunner.js LogicRunner.current), if one plays. */
async function running() {
  try {
    const { LogicRunner } = await import('./logicRunner.js');
    return LogicRunner.current?.debug?.() ?? null;
  } catch {
    return null;
  }
}

export const logicMethods = {
  async listLogic() {
    const L = normalizeLogic(clone(this.ed.ctx.scene?.logic));
    return {
      rules: L.rules.map((r) => ({ id: r.id, text: ruleText(r), rule: r })),
      scripts: L.scripts.map((s) => ({ id: s.id, name: s.name ?? s.id, target: s.target ?? null, enabled: s.enabled !== false, lines: String(s.source ?? '').split('\n').length, source: s.source ?? '', check: checkScript(s.source ?? '').error })),
      problems: checkRules(L.rules),
      limitMs: logicLimit(L),
      playing: await running(),
      words: { triggers: TRIGGERS, actions: [...LOGIC_ACTIONS, ...WORLD_ACTIONS] },
    };
  },
  async checkLogic(a = {}) {
    const out = {};
    if (a.rule !== undefined) {
      const rules = normalizeLogic(clone(this.ed.ctx.scene?.logic)).rules.filter((r) => r.id !== a.rule?.id);
      out.rule = checkRules([...rules, a.rule]).filter((p) => p.startsWith(`rules[${rules.length}]`) || p.includes('used twice'));
    }
    if (a.source !== undefined) out.source = checkScript(a.source).error;
    return out;
  },
};

function logicOf(T) {
  T.scene.logic = normalizeLogic(T.scene.logic);
  return T.scene.logic;
}
// (no world rebuilt for a logic edit: the runner reads scene.logic each frame; filmOnly saves the file only)
const done = (summary, result = {}) => ({ summary, filmOnly: true, result });

export const logicPlans = {
  async setLogicRule(a, T) {
    const L = logicOf(T);
    const r = clone(a.rule);
    const i = L.rules.findIndex((q) => q.id === r?.id);
    const next = i >= 0 ? L.rules.map((q, k) => (k === i ? r : q)) : [...L.rules, r];
    const bad = checkRules(next);
    if (bad.length) throw new Error(`The rule does not check: ${bad.join('; ')}`);
    L.rules = next;
    return done(`${i >= 0 ? 'Rule changed' : 'A new rule'}: ${ruleText(r)}`, { id: r.id });
  },
  async deleteLogicRule(a, T) {
    const L = logicOf(T);
    const r = L.rules.find((q) => q.id === a.id);
    if (!r) throw new Error(`No rule "${a.id}" (listLogic lists them: ${L.rules.map((q) => q.id).join(', ') || 'none'}).`);
    L.rules = L.rules.filter((q) => q !== r);
    const bad = checkRules(L.rules);
    if (bad.length) throw new Error(`Other rules need it: ${bad.join('; ')}`);
    return done(`Rule deleted: ${ruleText(r)}`);
  },
  async setLogicScript(a, T) {
    const L = logicOf(T);
    const chk = checkScript(a.source);
    if (!chk.ok) throw new Error(`The script does not check: ${chk.error}`);
    const s = { id: a.id, ...(a.name ? { name: a.name } : {}), ...(a.target ? { target: clone(a.target) } : {}), ...(a.enabled === false ? { enabled: false } : {}), source: a.source };
    const i = L.scripts.findIndex((q) => q.id === a.id);
    if (i >= 0) L.scripts[i] = s;
    else L.scripts.push(s);
    return done(`${i >= 0 ? 'Script changed' : 'A new script'}: ${a.name ?? a.id} (${a.source.split('\n').length} lines)`, { id: a.id });
  },
  async setLogicLimit(a, T) {
    const L = logicOf(T);
    const ms = +a.ms;
    if (!Number.isFinite(ms) || ms < LOGIC_LIMIT_RANGE[0] || ms > LOGIC_LIMIT_RANGE[1]) throw new Error(`The limit is ${LOGIC_LIMIT_RANGE[0]} to ${LOGIC_LIMIT_RANGE[1]} ms.`);
    L.limitMs = Math.round(ms);
    return done(`Script time limit: ${L.limitMs} ms`, { limitMs: L.limitMs });
  },
  async deleteLogicScript(a, T) {
    const L = logicOf(T);
    if (!L.scripts.some((q) => q.id === a.id)) throw new Error(`No script "${a.id}" (listLogic lists them: ${L.scripts.map((q) => q.id).join(', ') || 'none'}).`);
    L.scripts = L.scripts.filter((q) => q.id !== a.id);
    return done(`Script deleted: ${a.id}`);
  },
};
