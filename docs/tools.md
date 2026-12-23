# Tools reference

The gateway also sends the agent short *instructions* at connection time describing the search → describe → call workflow.

## moodle_search_functions

Keyword search over the functions the token can call.

| Input | Type | Notes |
| --- | --- | --- |
| `query` | string, required | Words separated by spaces or underscores. **All** words must match the name or the description. Name matches rank higher |
| `access` | `"read"` \| `"write"` | Only functions of that class |
| `component` | string | Name prefix filter, e.g. `core_course`, `mod_assign` |
| `limit` | integer 1–100 | Default 25 |

Output: one line per function, `name [read|write] first line of the description`.

```
3 of 412 functions:
core_course_get_contents [read] Get course contents
core_course_get_courses_by_field [read] Get courses matching a specific field (id/s, shortname, idnumber, category)
core_course_create_courses [write] Create new courses
```

## moodle_describe_function

| Input | Type | Notes |
| --- | --- | --- |
| `name` | string, required | Exact function name |
| `include_output_schema` | boolean | Also return the result schema. Default `false`, to save tokens |

Output (JSON): `name`, `access`, `access_reason`, `call_with` (`moodle_read` or `moodle_write`), `description`, `parameters` (JSON Schema) and optionally `returns`.

An unknown name returns an error with "Did you mean" suggestions.

## moodle_read

Runs a function classified as `read`. A function classified as `write` is refused **before** anything is sent to Moodle.

| Input | Type | Notes |
| --- | --- | --- |
| `name` | string, required | Exact function name |
| `arguments` | object | Parameters matching the schema from `moodle_describe_function`. Omit or `{}` when there are none |

Annotations: `readOnlyHint: true`.

## moodle_write

Same inputs as `moodle_read`, runs any function.

Annotations: `readOnlyHint: false`, `destructiveHint: true`, `idempotentHint: false`. Clients that honour annotations ask before running it.

## Results and errors

- Results are returned as pretty-printed JSON text, exactly as Moodle validated them.
- Results longer than `MAX_RESULT_CHARS` are cut, with a note telling the agent to use filters, paging or fewer ids.
- Errors Moodle raises (invalid parameter, missing capability, invalid token, ...) come back as tool errors containing Moodle's message, its `errorcode` and, when Moodle provides it, `debuginfo`.

## Example session

```
agent → moodle_search_functions { "query": "enrol users", "access": "write" }
      ← enrol_manual_enrol_users [write] Manual enrol users

agent → moodle_describe_function { "name": "enrol_manual_enrol_users" }
      ← { "parameters": { "type": "object", "properties": { "enrolments": ... } }, "call_with": "moodle_write", ... }

agent → moodle_write { "name": "enrol_manual_enrol_users",
                       "arguments": { "enrolments": [ { "roleid": 5, "userid": 42, "courseid": 7 } ] } }
      ← null
```
