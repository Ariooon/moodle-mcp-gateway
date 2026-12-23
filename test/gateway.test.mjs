// End-to-end: real MCP client -> gateway (HTTP) -> mock Moodle plugin endpoint.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { startMockMoodle, TOKEN, calls } from './mock-moodle.mjs';
import { classify } from '../dist/classification.js';

const KEY = 'test-gateway-key';
const PORT = 3911;
let moodle;
let gateway;

async function waitForHealth(url, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('gateway did not start');
}

async function connect(key = KEY) {
  const client = new Client({ name: 'test', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${PORT}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${key}` } },
  });
  await client.connect(transport);
  return client;
}

const textOf = (r) => r.content.map((c) => c.text).join('');

before(async () => {
  moodle = await startMockMoodle();
  const { port } = moodle.address();
  gateway = spawn(process.execPath, ['dist/index.js'], {
    env: {
      ...process.env,
      MOODLE_MCP_URL: `http://127.0.0.1:${port}/webservice/mcp/server.php`,
      MOODLE_TOKEN: TOKEN,
      GATEWAY_API_KEY: KEY,
      PORT: String(PORT),
      HOST: '127.0.0.1',
    },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  await waitForHealth(`http://127.0.0.1:${PORT}/healthz`);
});

after(() => {
  gateway?.kill();
  moodle?.close();
});

test('classification: Moodle declared types, then heuristic', () => {
  // Declared by Moodle in db/services.php
  assert.equal(classify('core_course_get_contents').access, 'read');
  assert.match(classify('core_course_get_contents').reason, /declared/);
  assert.equal(classify('gradereport_user_get_grade_items').access, 'read');
  assert.equal(classify('core_course_create_courses').access, 'write');
  assert.equal(classify('enrol_manual_enrol_users').access, 'write');
  assert.equal(classify('mod_assign_view_grading_table').access, 'write');
  // Not in Moodle core: heuristic
  assert.equal(classify('local_foo_get_things').access, 'read');
  assert.match(classify('local_foo_get_things').reason, /guessed/);
  assert.equal(classify('local_foo_get_or_create_thing').access, 'write');
  assert.equal(classify('local_foo_enrol_people').access, 'write');
  assert.equal(classify('local_foo_frobnicate').access, 'write');
});

test('rejects a wrong gateway key', async () => {
  const r = await fetch(`http://127.0.0.1:${PORT}/mcp`, {
    method: 'POST',
    headers: { Authorization: 'Bearer wrong', 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(r.status, 401);
});

test('exposes exactly four tools', async () => {
  const client = await connect();
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    'moodle_describe_function',
    'moodle_read',
    'moodle_search_functions',
    'moodle_write',
  ]);
  await client.close();
});

test('search, describe, read', async () => {
  const client = await connect();
  const search = await client.callTool({ name: 'moodle_search_functions', arguments: { query: 'courses' } });
  assert.match(textOf(search), /core_course_get_courses_by_field \[read\]/);
  assert.match(textOf(search), /core_course_create_courses \[write\]/);

  const describe = await client.callTool({ name: 'moodle_describe_function', arguments: { name: 'core_course_get_courses_by_field' } });
  const d = JSON.parse(textOf(describe));
  assert.equal(d.call_with, 'moodle_read');
  assert.ok(d.parameters.properties.field);

  const read = await client.callTool({
    name: 'moodle_read',
    arguments: { name: 'core_course_get_courses_by_field', arguments: { field: 'id', value: '2' } },
  });
  assert.equal(read.isError, undefined);
  assert.match(textOf(read), /Demo course/);
  await client.close();
});

test('moodle_read refuses a write function; moodle_write runs it', async () => {
  const client = await connect();
  const before = calls.length;
  const refused = await client.callTool({
    name: 'moodle_read',
    arguments: { name: 'core_course_create_courses', arguments: { courses: [] } },
  });
  assert.equal(refused.isError, true);
  assert.match(textOf(refused), /moodle_write/);
  assert.equal(calls.length, before, 'refused call must not reach Moodle');

  const ok = await client.callTool({
    name: 'moodle_write',
    arguments: { name: 'core_course_create_courses', arguments: { courses: [{ shortname: 'NEW1' }] } },
  });
  assert.equal(ok.isError, undefined);
  assert.match(textOf(ok), /NEW1/);
  await client.close();
});

test('Moodle errors come back as tool errors with details', async () => {
  const client = await connect();
  const bad = await client.callTool({ name: 'moodle_write', arguments: { name: 'core_course_create_courses', arguments: {} } });
  assert.equal(bad.isError, true);
  assert.match(textOf(bad), /invalidparameter/);
  const unknown = await client.callTool({ name: 'moodle_read', arguments: { name: 'core_course_get_coursez' } });
  assert.equal(unknown.isError, true);
  assert.match(textOf(unknown), /Did you mean/);
  await client.close();
});

test('credentials in results are redacted', async () => {
  const client = await connect();
  const r = await client.callTool({ name: 'moodle_read', arguments: { name: 'core_webservice_get_site_info' } });
  assert.doesNotMatch(textOf(r), /SECRETKEY123/);
  assert.match(textOf(r), /"userprivateaccesskey": "\[redacted\]"/);
  await client.close();
});
