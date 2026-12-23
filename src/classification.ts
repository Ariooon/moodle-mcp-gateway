/**
 * READ / WRITE CLASSIFICATION
 * ===========================
 * This is the file to edit when a Moodle function is classified wrongly.
 *
 * The gateway exposes two calling tools: `moodle_read` (safe to auto-approve in
 * your MCP client) and `moodle_write` (keep it on "ask"). `moodle_read` refuses
 * any function this file does not classify as "read".
 *
 * Order of precedence:
 *   1. WRITE_FUNCTIONS  - your explicit list, always "write".
 *   2. READ_FUNCTIONS   - your explicit list, always "read".
 *   3. MOODLE_TYPES     - the type Moodle itself declares for the function in its
 *                         db/services.php (generated file src/moodle-types.ts).
 *   4. Verb heuristic   - for functions Moodle core does not know (third-party
 *                         plugins, newer versions), based on the words in the name.
 *   5. Anything else    - "write" (unknown is treated as unsafe).
 */

import { MOODLE_TYPES, MOODLE_VERSION } from './moodle-types.js';

export type Access = 'read' | 'write';

/** Your overrides: functions that must always be treated as writes. */
export const WRITE_FUNCTIONS: ReadonlySet<string> = new Set<string>([
  // One name per line, e.g. 'core_some_function',
]);

/** Your overrides: functions that must always be treated as read-only. */
export const READ_FUNCTIONS: ReadonlySet<string> = new Set<string>([
  // One name per line, e.g. 'local_myplugin_compute_report',
]);

/**
 * Words that mean "read only" in a function name, e.g. core_course_GET_contents,
 * mod_forum_CAN_add_discussion. Used only by the heuristic (step 4).
 */
const READ_VERBS = new Set([
  'get', 'search', 'list', 'can', 'is', 'has', 'check', 'count', 'find',
  'fetch', 'export', 'load', 'preview', 'validate',
]);

/** Words that make a function a write even after a read verb ("get_or_create_x"). */
const STRONG_WRITE_WORDS = new Set(['create', 'update', 'delete', 'remove', 'set', 'save']);

/** Words that mean "changes data" in a function name. Used only by the heuristic. */
const WRITE_WORDS = new Set([
  'create', 'add', 'update', 'edit', 'set', 'save', 'delete', 'remove',
  'enrol', 'unenrol', 'assign', 'unassign', 'submit', 'start', 'process',
  'send', 'mark', 'move', 'duplicate', 'import', 'upload', 'reset', 'toggle',
  'trigger', 'view', 'generate', 'lock', 'unlock', 'revert', 'copy', 'grade',
  'approve', 'reject', 'block', 'unblock', 'confirm', 'decline', 'request',
  'accept', 'archive', 'restore', 'purge', 'execute', 'run', 'install',
]);

/** Guess from the name, for functions Moodle core does not declare. */
function heuristic(name: string): { access: Access; reason: string } {
  // Skip the component prefix ("core", "mod", "enrol", "local", ...):
  // in enrol_manual_enrol_users the first "enrol" is the plugin type, not a verb.
  const words = name.toLowerCase().split('_').slice(1);

  // The first verb-like word decides.
  const first = words.find((w) => READ_VERBS.has(w) || WRITE_WORDS.has(w));
  if (!first) return { access: 'write', reason: 'not declared by Moodle core and no known verb: treated as write' };
  if (WRITE_WORDS.has(first)) return { access: 'write', reason: `guessed from verb "${first}"` };

  const later = words.find((w) => STRONG_WRITE_WORDS.has(w));
  if (later) return { access: 'write', reason: `guessed: contains "${later}"` };

  return { access: 'read', reason: `guessed from verb "${first}"` };
}

/**
 * Classify one Moodle function name.
 * @returns the access level and why, so the agent can see the reason.
 */
export function classify(name: string): { access: Access; reason: string } {
  if (WRITE_FUNCTIONS.has(name)) return { access: 'write', reason: 'listed in WRITE_FUNCTIONS' };
  if (READ_FUNCTIONS.has(name)) return { access: 'read', reason: 'listed in READ_FUNCTIONS' };

  const declared = MOODLE_TYPES[name];
  if (declared) return { access: declared, reason: `declared "${declared}" by Moodle ${MOODLE_VERSION}` };

  return heuristic(name);
}
