/**
 * READ / WRITE CLASSIFICATION
 * ===========================
 * This is the only file to edit when a Moodle function is classified wrongly.
 *
 * The gateway exposes two calling tools: `moodle_read` (safe to auto-approve in
 * your MCP client) and `moodle_write` (keep it on "ask"). `moodle_read` refuses
 * any function this file does not classify as "read".
 *
 * Order of precedence:
 *   1. WRITE_FUNCTIONS  - explicit list, always "write".
 *   2. READ_FUNCTIONS   - explicit list, always "read".
 *   3. Verb heuristic   - based on the words in the function name.
 *   4. Anything else    - "write" (unknown is treated as unsafe).
 *
 * Moodle declares a 'type' => 'read'|'write' for every function in each
 * component's db/services.php, but the webservice_mcp plugin does not pass it
 * on, so the explicit lists below are the place to record Moodle's own value.
 */

export type Access = 'read' | 'write';

/** Functions that must always be treated as writes. */
export const WRITE_FUNCTIONS: ReadonlySet<string> = new Set<string>([
  // "view_*" functions only log a view event, but they do write to the log
  // and to completion state, so they are kept off the auto-approved path.
  // Add entries here, one per line, e.g. 'core_course_view_course',
]);

/** Functions that are known to be read-only. */
export const READ_FUNCTIONS: ReadonlySet<string> = new Set<string>([
  'core_webservice_get_site_info',
  'core_course_get_courses_by_field',
  'core_course_search_courses',
  'core_course_get_contents',
  'core_course_get_categories',
  'core_enrol_get_enrolled_users',
  'core_enrol_get_users_courses',
  'core_user_get_users_by_field',
  'gradereport_user_get_grade_items',
  'mod_assign_get_assignments',
]);

/**
 * Name words that mean "read only". A function is "read" by heuristic when the
 * word right after its component prefix is one of these, e.g.
 * core_course_GET_contents, mod_forum_CAN_add_discussion.
 */
const READ_VERBS = new Set([
  'get', 'search', 'list', 'can', 'is', 'has', 'check', 'count', 'find',
  'fetch', 'export', 'load', 'preview', 'validate',
]);

/** Words that make a function a write even after a read verb. */
const STRONG_WRITE_WORDS = new Set(['create', 'update', 'delete', 'remove', 'set', 'save']);

/** Name words that mean "changes data". */
const WRITE_WORDS = new Set([
  'create', 'add', 'update', 'edit', 'set', 'save', 'delete', 'remove',
  'enrol', 'unenrol', 'assign', 'unassign', 'submit', 'start', 'process',
  'send', 'mark', 'move', 'duplicate', 'import', 'upload', 'reset', 'toggle',
  'trigger', 'view', 'generate', 'lock', 'unlock', 'revert', 'copy', 'grade',
  'approve', 'reject', 'block', 'unblock', 'confirm', 'decline', 'request',
  'accept', 'archive', 'restore', 'purge', 'execute', 'run', 'install',
]);

/**
 * Classify one Moodle function name.
 * @returns the access level and why, so the agent can see the reason.
 */
export function classify(name: string): { access: Access; reason: string } {
  if (WRITE_FUNCTIONS.has(name)) return { access: 'write', reason: 'listed in WRITE_FUNCTIONS' };
  if (READ_FUNCTIONS.has(name)) return { access: 'read', reason: 'listed in READ_FUNCTIONS' };

  // Skip the component prefix ("core", "mod", "enrol", "gradereport", ...):
  // in enrol_manual_enrol_users the first "enrol" is the plugin type, not a verb.
  const words = name.toLowerCase().split('_').slice(1);

  // The first verb-like word decides (core_enrol_GET_enrolled_users = read,
  // gradereport_user_GET_grade_items = read, core_course_CREATE_courses = write).
  const first = words.find((w) => READ_VERBS.has(w) || WRITE_WORDS.has(w));
  if (!first) return { access: 'write', reason: 'no known verb in the name, treated as write' };
  if (WRITE_WORDS.has(first)) return { access: 'write', reason: `verb "${first}" (heuristic)` };

  // A read verb first, but a strong write word later ("get_or_create_x") is a write.
  const later = words.find((w) => STRONG_WRITE_WORDS.has(w));
  if (later) return { access: 'write', reason: `contains "${later}" (heuristic)` };

  return { access: 'read', reason: `verb "${first}" (heuristic)` };
}
