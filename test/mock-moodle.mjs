// A tiny stand-in for the webservice_mcp plugin endpoint, for tests.
// Mirrors the plugin's wire format: JSON-RPC 2.0 over POST, Bearer token,
// tools/list -> { tools }, tools/call -> { content, structuredContent: { result } }.
import { createServer } from 'node:http';

export const TOKEN = 'test-moodle-token';

export const TOOLS = [
  {
    name: 'core_webservice_get_site_info',
    description: 'Return some site info / user info / list web service functions',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'core_course_get_courses_by_field',
    description: 'Get courses matching a specific field (id/s, shortname, idnumber, category)',
    inputSchema: {
      type: 'object',
      properties: { field: { type: 'string' }, value: { type: 'string' } },
    },
  },
  {
    name: 'core_course_create_courses',
    description: 'Create new courses',
    inputSchema: {
      type: 'object',
      properties: { courses: { type: 'array', items: { type: 'object' } } },
      required: ['courses'],
    },
  },
  {
    name: 'gradereport_user_get_grade_items',
    description: 'Returns the complete list of grade items for users in a course',
    inputSchema: { type: 'object', properties: { courseid: { type: 'integer' } }, required: ['courseid'] },
  },
  {
    name: 'enrol_manual_enrol_users',
    description: 'Manual enrol users',
    inputSchema: { type: 'object', properties: { enrolments: { type: 'array' } } },
  },
];

export const calls = [];

export function startMockMoodle(port = 0) {
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const send = (obj, status = 200) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(obj));
      };
      if (req.headers.authorization !== `Bearer ${TOKEN}`) {
        return send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid token - token not found', data: { errorcode: 'invalidtoken' } } });
      }
      const msg = JSON.parse(body);
      if (msg.method === 'tools/list') {
        return send({ jsonrpc: '2.0', id: msg.id, result: { tools: TOOLS } });
      }
      if (msg.method === 'tools/call') {
        const { name, arguments: args } = msg.params;
        calls.push({ name, args });
        if (name === 'core_course_get_courses_by_field') {
          const result = { courses: [{ id: 2, shortname: 'DEMO', fullname: 'Demo course' }], warnings: [] };
          return send({ jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: JSON.stringify({ result }) }], structuredContent: { result } } });
        }
        if (name === 'core_course_create_courses') {
          if (!Array.isArray(args.courses)) {
            return send({ jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: 'Invalid parameter value detected', data: { errorcode: 'invalidparameter', debuginfo: 'courses => Missing required key' } } });
          }
          const result = args.courses.map((c, i) => ({ id: 10 + i, shortname: c.shortname }));
          return send({ jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: JSON.stringify({ result }) }], structuredContent: { result } } });
        }
        if (name === 'core_webservice_get_site_info') {
          const result = { sitename: 'Test', userid: 5, userprivateaccesskey: 'SECRETKEY123', functions: [] };
          return send({ jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: JSON.stringify({ result }) }], structuredContent: { result } } });
        }
        return send({ jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: '{"result":null}' }], structuredContent: { result: null } } });
      }
      send({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } });
    });
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}
