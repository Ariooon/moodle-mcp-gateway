/**
 * Thin JSON-RPC client for the Moodle webservice_mcp plugin endpoint.
 * The plugin answers plain JSON (no SSE), so a fetch per call is enough.
 */

export interface MoodleTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
}

/** An error Moodle itself returned (bad parameters, missing capability, ...). */
export class MoodleError extends Error {
  constructor(
    message: string,
    readonly code: number,
    readonly data?: unknown,
  ) {
    super(message);
    this.name = 'MoodleError';
  }
}

export class MoodleClient {
  private nextId = 1;

  constructor(
    private readonly url: string,
    private readonly token: string,
    private readonly timeoutMs: number,
  ) {}

  private async rpc(method: string, params: Record<string, unknown>): Promise<unknown> {
    const id = this.nextId++;
    let response: Response;
    try {
      response = await fetch(this.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${this.token}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      throw new Error(`Cannot reach Moodle at ${this.url}: ${(err as Error).message}`);
    }

    const text = await response.text();
    let body: { result?: unknown; error?: { code: number; message: string; data?: unknown } };
    try {
      body = JSON.parse(text);
    } catch {
      throw new Error(
        `Moodle returned HTTP ${response.status} with a non-JSON body (is the MCP protocol enabled?): ${text.slice(0, 300)}`,
      );
    }

    if (body.error) {
      throw new MoodleError(body.error.message, body.error.code, body.error.data);
    }
    if (!response.ok) {
      throw new Error(`Moodle returned HTTP ${response.status}`);
    }
    return body.result;
  }

  /** Every function enabled in the token's external service, with JSON schemas. */
  async listFunctions(): Promise<MoodleTool[]> {
    const result = (await this.rpc('tools/list', {})) as { tools?: MoodleTool[] } | undefined;
    if (!result || !Array.isArray(result.tools)) {
      throw new Error('Moodle tools/list returned no "tools" array');
    }
    return result.tools;
  }

  /** Run one Moodle web service function and return its validated result. */
  async callFunction(name: string, args: Record<string, unknown>): Promise<unknown> {
    const result = (await this.rpc('tools/call', { name, arguments: args })) as
      | { structuredContent?: { result?: unknown }; content?: Array<{ type: string; text?: string }> }
      | undefined;
    if (result?.structuredContent && 'result' in result.structuredContent) {
      return result.structuredContent.result;
    }
    const text = result?.content?.find((c) => c.type === 'text')?.text;
    if (text !== undefined) {
      try {
        const parsed = JSON.parse(text) as { result?: unknown };
        return parsed.result ?? parsed;
      } catch {
        return text;
      }
    }
    return null;
  }
}
