/**
 * The MCP test drive's stages (scripts/mcp-showcase.mjs runs them; docs/showcase/rescue-team-script.md tells them):
 * each only tool calls, as an AI client makes them, looking (screenshot, getAgent, getScene) before the next.
 * ctx: { tool(name, args), edit(name, args) (applied), shot(name), log, sleep, state }.
 */

export const STAGES = {
  /** What there is to work with. */
  async probe({ tool, shot }) {
    await tool('listAgents');
    await tool('listObjectTypes', { query: 'house' });
    await tool('listClips', { query: 'casualty' });
    await tool('listClips', { query: 'aid' });
    await tool('listLooks');
    await tool('listSkills', { query: 'medic' });
    await shot('00-probe');
  },
};
