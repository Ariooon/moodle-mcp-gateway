# Read/write classification

Every Moodle web service function declares a type, `read` or `write`, in its component's `db/services.php`. The webservice_mcp plugin does not pass that type on, so the gateway carries it in [`src/moodle-types.ts`](../src/moodle-types.ts), generated from the Moodle source code (currently Moodle v5.3.2, 761 functions).

## Rules, in order

All in [`src/classification.ts`](../src/classification.ts):

1. **`WRITE_FUNCTIONS`**: your overrides, always `write`.
2. **`READ_FUNCTIONS`**: your overrides, always `read`.
3. **`MOODLE_TYPES`**: the type Moodle declares (generated file, do not edit by hand).
4. **Verb heuristic**, only for functions Moodle core does not declare (third-party plugins, newer Moodle versions). It ignores the component prefix (`local`, `mod`, `block`, ...):
   - the first word found in `READ_VERBS` (`get`, `search`, `list`, `can`, ...) or `WRITE_WORDS` (`create`, `update`, `delete`, `enrol`, `view`, ...) decides;
   - a read verb followed later by `create`, `update`, `delete`, `remove`, `set` or `save` is a `write`.
5. **Anything else** is a `write`. Unknown is treated as unsafe.

`moodle_describe_function` shows the class and the rule that applied (`access_reason`), for example `declared "read" by Moodle v5.3.2` or `guessed from verb "get"`.

Note that Moodle declares all `*_view_*` functions (such as `core_course_view_course`) as `write`: they record a view event and can change activity completion.

## Fixing a wrong classification

Add the function name to `READ_FUNCTIONS` or `WRITE_FUNCTIONS`, one per line, then run `npm run build` and restart the gateway (or your MCP client in local mode). Overrides always win.

```ts
export const READ_FUNCTIONS: ReadonlySet<string> = new Set<string>([
  'local_myplugin_compute_report', // read-only despite its verb
]);
```

## Updating for a new Moodle version

Regenerate `src/moodle-types.ts` from the Moodle source of the new version (needs PHP on the command line):

```bash
git clone --depth 1 --branch v5.4.0 https://github.com/moodle/moodle.git /tmp/moodle
php scripts/extract-moodle-types.php /tmp/moodle v5.4.0 > src/moodle-types.ts
npm run build
```

The script reads every `db/services.php` and writes the declared types. The same works for a Moodle checkout that includes third-party plugins: their functions are picked up too.
