import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import type { Catalogue, CatalogueEntry } from './catalogue.js';
import { MoodleError, type MoodleClient } from './moodle.js';

export const SERVER_NAME = 'moodle-mcp-gateway';
export const SERVER_VERSION = '0.1.0';

const INSTRUCTIONS = `Access to a Moodle LMS through its web service functions.
Workflow: 1) moodle_search_functions to find candidate functions, 2) moodle_describe_function to read the exact parameters,
3) moodle_read for read-only functions or moodle_write for anything that changes data.
Moodle ids (course id, user id, cmid, contextid) are integers; look them up with a read function first instead of guessing.
Function names follow <component>_<area>_<verb>_<object>, e.g. core_course_get_courses_by_field.`;

type ToolResult = {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
};

/**
 * Fields Moodle returns that are credentials, not data the agent needs:
 * e.g. core_webservice_get_site_info returns the user's private access key
 * (used for calendar/RSS feed URLs). They are replaced before reaching the model.
 */
const SECRET_FIELDS = new Set(['userprivateaccesskey', 'privatetoken', 'token', 'wstoken', 'password', 'sitesecret']);

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) =>
        SECRET_FIELDS.has(k.toLowerCase()) && typeof v === 'string' && v !== '' ? [k, '[redacted]'] : [k, redact(v)],
      ),
    );
  }
  return value;
}

function text(value: unknown, maxChars: number): ToolResult {
  let out = typeof value === 'string' ? value : JSON.stringify(redact(value), null, 2);
  if (out.length > maxChars) {
    out =
      out.slice(0, maxChars) +
      `\n\n[Truncated: result was ${out.length} characters. Ask for less, for example with filters, paging or a narrower id list.]`;
  }
  return { content: [{ type: 'text', text: out }] };
}

function error(message: string): ToolResult {
  return { content: [{ type: 'text', text: message }], isError: true };
}

function summary(e: CatalogueEntry): string {
  const firstLine = e.description.split('\n')[0]?.trim() ?? '';
  return `${e.name} [${e.access}] ${firstLine}`;
}

export function buildServer(catalogue: Catalogue, client: MoodleClient, maxResultChars: number): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { instructions: INSTRUCTIONS },
  );

  server.registerTool(
    'moodle_search_functions',
    {
      title: 'Search Moodle functions',
      description:
        'Search the Moodle web service functions this token may call, by keywords in the name or description ' +
        '(e.g. "enrol users", "course contents", "grade"). Returns names, read/write access and a one-line summary.',
      inputSchema: z.object({
        query: z.string().min(1).describe('Keywords, all must match. Example: "course get"'),
        access: z.enum(['read', 'write']).optional().describe('Only read-only or only data-changing functions'),
        component: z.string().optional().describe('Name prefix filter, e.g. "core_course" or "mod_assign"'),
        limit: z.number().int().min(1).max(100).optional().describe('Maximum results (default 25)'),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query, access, component, limit }) => {
      await catalogue.ensureLoaded();
      const found = catalogue.search(query, { access, component, limit });
      if (found.length === 0) {
        return text(
          `No function matches "${query}" among ${catalogue.size} available. Try fewer or different words.`,
          maxResultChars,
        );
      }
      return text(
        `${found.length} of ${catalogue.size} functions:\n` + found.map(summary).join('\n'),
        maxResultChars,
      );
    },
  );

  server.registerTool(
    'moodle_describe_function',
    {
      title: 'Describe a Moodle function',
      description:
        'Full description and JSON schema of the parameters (and the result) of one Moodle function. ' +
        'Call this before moodle_read or moodle_write to send correct arguments.',
      inputSchema: z.object({
        name: z.string().min(1).describe('Exact function name, e.g. core_course_get_contents'),
        include_output_schema: z.boolean().optional().describe('Also return the result schema (default false)'),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ name, include_output_schema }) => {
      await catalogue.ensureLoaded();
      const entry = catalogue.get(name);
      if (!entry) {
        const hints = catalogue.similar(name);
        return error(
          `Unknown function "${name}".` + (hints.length ? ` Did you mean: ${hints.join(', ')}?` : ''),
        );
      }
      return text(
        {
          name: entry.name,
          access: entry.access,
          access_reason: entry.accessReason,
          call_with: entry.access === 'read' ? 'moodle_read' : 'moodle_write',
          description: entry.description,
          parameters: entry.inputSchema,
          ...(include_output_schema && entry.outputSchema ? { returns: entry.outputSchema } : {}),
        },
        maxResultChars,
      );
    },
  );

  const callInput = z.object({
    name: z.string().min(1).describe('Exact Moodle function name'),
    arguments: z
      .record(z.string(), z.unknown())
      .optional()
      .describe('Parameters as a JSON object, matching the schema from moodle_describe_function'),
  });

  async function run(name: string, args: Record<string, unknown> | undefined, mode: 'read' | 'write') {
    await catalogue.ensureLoaded();
    const entry = catalogue.get(name);
    if (!entry) {
      const hints = catalogue.similar(name);
      return error(
        `Unknown function "${name}" (or not enabled in this token's Moodle service).` +
          (hints.length ? ` Did you mean: ${hints.join(', ')}?` : ''),
      );
    }
    if (mode === 'read' && entry.access !== 'read') {
      return error(
        `"${name}" is classified as a write (${entry.accessReason}). Use moodle_write to call it.`,
      );
    }
    try {
      const result = await client.callFunction(name, args ?? {});
      return text(result ?? { ok: true }, maxResultChars);
    } catch (err) {
      if (err instanceof MoodleError) {
        const data = err.data as { errorcode?: string; debuginfo?: string } | undefined;
        return error(
          `Moodle refused ${name}: ${err.message}` +
            (data?.errorcode ? ` (errorcode: ${data.errorcode})` : '') +
            (data?.debuginfo ? `\nDetails: ${data.debuginfo}` : '') +
            `\nCheck the parameters with moodle_describe_function.`,
        );
      }
      return error(`Gateway error calling ${name}: ${(err as Error).message}`);
    }
  }

  server.registerTool(
    'moodle_read',
    {
      title: 'Call a read-only Moodle function',
      description:
        'Run a Moodle web service function that only reads data (classified "read"). ' +
        'Refuses data-changing functions; use moodle_write for those.',
      inputSchema: callInput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ name, arguments: args }) => run(name, args, 'read'),
  );

  server.registerTool(
    'moodle_write',
    {
      title: 'Call a Moodle function that changes data',
      description:
        'Run any Moodle web service function, including ones that create, update or delete data. ' +
        'Prefer moodle_read for read-only functions.',
      inputSchema: callInput,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    async ({ name, arguments: args }) => run(name, args, 'write'),
  );

  return server;
}
