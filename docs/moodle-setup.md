# Moodle setup

Everything here is done once, as a Moodle site administrator. Menu paths are for Moodle 4.5 to 5.x.

## 1. Install the webservice_mcp plugin

Download it from the [Moodle plugins directory](https://moodle.org/plugins/webservice_mcp) and install it like any plugin:

- **Web installer:** *Site administration > Plugins > Install plugins*, upload the zip.
- **Manually or in a Docker image:** put the plugin folder at `webservice/mcp` inside Moodle's code. From Moodle 5.1 the web root is the `public/` directory, so the path is `public/webservice/mcp`. Then run the upgrade (*Site administration > Notifications*, or `php admin/cli/upgrade.php --non-interactive`).

Check it under *Site administration > Plugins > Plugins overview* (search "mcp").

> In a Docker image, copy plugins **into** the web root, e.g. `COPY plugins/ /var/www/moodle/public/` with the plugin at `plugins/webservice/mcp`. Copying them anywhere else (such as `/var/www/moodle/plugins`) builds fine but Moodle never sees them.

## 2. Enable web services and the MCP protocol

1. *Site administration > General > Advanced features*: enable **Enable web services**.
2. *Site administration > Server > Web services > Manage protocols*: enable **MCP**.

## 3. Create a dedicated user

*Site administration > Users > Add a new user*, for example `mcp-agent`:

- Authentication: **Manual accounts**, with a long random password nobody uses. Do not use "No login": web service tokens are refused for that method.
- Do **not** use a site administrator account. Administrators bypass every capability check, and every change the agent makes would be logged under a human's name.

## 4. Give the user exactly the permissions it needs

Create a role under *Site administration > Users > Permissions > Define roles*, for example "MCP client", context type **System**, allowing:

- `webservice/mcp:use` (required by the plugin)
- the capabilities your agents need. For broad access, also assign the standard **Manager** role at system level, which covers most course, user and enrolment work without making the account a site administrator.

Assign the role(s) to the user under *Site administration > Users > Permissions > Assign system roles*.

## 5. Create an external service

*Site administration > Server > Web services > External services > Add*:

- Name, e.g. "MCP Service". Note its **short name** (e.g. `mcp_service`).
- Enabled: yes.
- **Authorised users only**: yes, then add `mcp-agent` under *Authorised users*.
- Required capability: `webservice/mcp:use`.

Then **Functions > Add functions**. Every function you add becomes callable by the agent. The gateway lists exactly these.

### Adding many functions at once (SQL)

The *Add functions* form accepts several functions at once. To add a long list, or every function, you can insert the rows directly (default table prefix `mdl_`; purge caches afterwards):

```sql
-- Add a list of functions (skips unknown names and duplicates)
INSERT INTO mdl_external_services_functions (externalserviceid, functionname)
SELECT s.id, f.name
FROM mdl_external_services s
JOIN mdl_external_functions f ON f.name IN (
  'core_webservice_get_site_info',
  'core_course_get_courses_by_field',
  'core_course_get_contents'
)
WHERE s.shortname = 'mcp_service'
  AND NOT EXISTS (SELECT 1 FROM mdl_external_services_functions x
                  WHERE x.externalserviceid = s.id AND x.functionname = f.name);

-- Or add every function Moodle knows: drop "ON f.name IN (...)" and keep the rest.
```

```bash
php admin/cli/purge_caches.php
```

Direct database edits skip Moodle's admin log. Prefer the form on production sites.

Count the functions per service:

```sql
SELECT s.id, s.name, s.shortname, COUNT(sf.id) AS functions
FROM mdl_external_services s
LEFT JOIN mdl_external_services_functions sf ON sf.externalserviceid = s.id
GROUP BY s.id;
```

## 6. Create the token

*Site administration > Server > Web services > Manage tokens > Create token*:

- User: `mcp-agent`
- Service: your MCP service
- **IP restriction**: the address(es) the gateway connects from. Behind Docker, that is the gateway container's network (for example `172.18.0.0/16`). Find it with `docker network inspect <network>`.
- **Valid until**: set an expiry and put a reminder to rotate it.

Check which user and service each token belongs to (the token value itself is not printed):

```sql
SELECT t.id, s.shortname AS service, u.username, t.iprestriction,
       FROM_UNIXTIME(t.validuntil) AS valid_until
FROM mdl_external_tokens t
JOIN mdl_external_services s ON s.id = t.externalserviceid
JOIN mdl_user u ON u.id = t.userid;
```

## 7. Test the plugin endpoint

From the machine that will run the gateway:

```bash
curl -s -X POST https://lms.example.com/webservice/mcp/server.php \
  -H "Authorization: Bearer <moodle token>" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

You should get one entry per function in the service. Then continue with [deployment](deployment.md).
