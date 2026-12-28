# @shonm/base-kit

Tiny, zero-runtime-dependency Cloudflare Workers platform utilities.

Install directly from GitHub — no npm auth token required:

```bash
npm install github:ShonM/base-kit#v0.1.0
# or track main:
npm install github:ShonM/base-kit#main
```

The repo commits a pre-built `dist/`, so installs get JS, TypeScript declarations, and the `shonm-d1-guard` binary immediately.

## Modules

| Import | Purpose |
|--------|---------|
| `@shonm/base-kit` | Re-exports everything |
| `@shonm/base-kit/access` | Cloudflare Access JWT + Service Token verification |
| `@shonm/base-kit/mcp` | Shared MCP tool contract types + validators |
| `@shonm/base-kit/health` | Health payload builder + D1 schema version reader |
| `@shonm/base-kit/logging` | Structured UX / API error logging |
| `@shonm/base-kit/d1-guard` | Destructive SQL migration linter |

## Usage

### Access authentication

```ts
import { authenticateAccessRequest } from "@shonm/base-kit/access";

export default {
  async fetch(request: Request, env: Env) {
    const auth = await authenticateAccessRequest(request, env);
    if (!auth.ok) {
      return Response.json({ error: auth.error }, { status: auth.status });
    }
    return Response.json({ email: auth.identity.email });
  },
};
```

Environment variables:

- `CF_ACCESS_TEAM_DOMAIN` — team domain (e.g. `example.cloudflareaccess.com`)
- `CF_ACCESS_AUD` — Access application audience
- `CF_ACCESS_SERVICE_TOKEN_IDS` — comma-separated Service Token client ids
- `CF_ACCESS_SERVICE_TOKEN_EMAIL` — email to map allowlisted Service Tokens to
- `DEV_ACCESS_EMAIL` — local-dev bypass email (only when Access env vars are unset)

### Health

```ts
import { buildHealthPayload, readD1SchemaVersion } from "@shonm/base-kit/health";

const d1SchemaVersion = await readD1SchemaVersion(env.DB);
return Response.json(
  buildHealthPayload({
    service: "api",
    domain: "example.com",
    gitSha: env.GIT_SHA,
    d1SchemaVersion: d1SchemaVersion ?? undefined,
  }),
);
```

### Logging

```ts
import { parseUxEventBody, logUxEvent, logApiError } from "@shonm/base-kit/logging";

const parsed = parseUxEventBody(await request.json());
if (!parsed.ok) {
  return Response.json({ error: parsed.error }, { status: 400 });
}
logUxEvent({ ...parsed.value, gitSha: env.GIT_SHA });

logApiError({
  route: "/api/items",
  method: "POST",
  status: 500,
  code: "internal",
  message: "unexpected failure",
});
```

### MCP validators

```ts
import { validateMcpTools, validateMcpToolResult } from "@shonm/base-kit/mcp";

const toolErrors = validateMcpTools(tools);
const resultErrors = validateMcpToolResult(result);
```

### D1 migration guard

```bash
npx shonm-d1-guard migrations
npx shonm-d1-guard migrations --allow-missing
```

Opt out of a check with a SQL comment:

```sql
-- allow-destructive
DROP TABLE legacy_table;
```

## Development

```bash
npm ci
npm run typecheck
npm test
npm run build
```

After `build`, ensure `dist/` is committed so GitHub installs stay zero-build for consumers.

## License

MIT
