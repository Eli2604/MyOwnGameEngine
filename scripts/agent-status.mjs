#!/usr/bin/env node
/**
 * Human-visible status for local Ollama/subagent work.
 * Runs `ollama ps` so Continue, the chat and the terminal use the same telemetry.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const handoff = path.join(process.cwd(), '.continue', 'handoff.md');
const status = spawnSync('ollama', ['ps'], { encoding: 'utf8', timeout: 10000 });
if (status.error) {
  process.stdout.write(`Ollama: unavailable (${status.error.message})\n`);
} else if (status.status !== 0) {
  process.stdout.write(`Ollama: error (${status.stderr.trim() || `exit ${status.status}`})\n`);
} else {
  const text = status.stdout.trim();
  process.stdout.write(text ? `${text}\n` : 'Ollama: no loaded models\n');
  if (/100%\s*CPU/i.test(text)) process.stdout.write('Device: CPU only for the listed model(s)\n');
  else if (/GPU/i.test(text)) process.stdout.write('Device: GPU/CPU split or GPU reported by Ollama\n');
}

if (fs.existsSync(handoff)) {
  const s = fs.readFileSync(handoff, 'utf8');
  const task = s.match(/^\s*(?:[-*]\s*)?(?:Task|#)\s*:?\s*(.+)$/mi)?.[1] ?? 'Unknown';
  const needs = s.match(/^\s*(?:[-*]\s*)?Needs\s*:?\s*(.+)$/mi)?.[1] ?? 'unknown';
  process.stdout.write(`Continue handoff: ${task.slice(0, 180)}\n`);
  process.stdout.write(`Continue needs: ${needs.slice(0, 180)}\n`);
} else {
  process.stdout.write('Continue handoff: no active handoff\n');
}

try {
  const sessions = path.join(os.homedir(), '.continue', 'sessions');
  if (fs.existsSync(sessions)) process.stdout.write(`Continue sessions: ${sessions}\n`);
} catch {}
