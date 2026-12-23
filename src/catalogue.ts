import { classify, type Access } from './classification.js';
import type { MoodleClient, MoodleTool } from './moodle.js';

export interface CatalogueEntry extends MoodleTool {
  access: Access;
  accessReason: string;
  /** First component of the name, e.g. "core", "mod", "gradereport". */
  component: string;
}

/**
 * In-memory copy of every function the token can call, refreshed from Moodle
 * after `ttlMs`. Lets the agent search and describe functions without the
 * full list ever being sent to the model.
 */
export class Catalogue {
  private entries = new Map<string, CatalogueEntry>();
  private loadedAt = 0;
  private loading: Promise<void> | undefined;

  constructor(
    private readonly client: MoodleClient,
    private readonly ttlMs: number,
  ) {}

  async ensureLoaded(force = false): Promise<void> {
    const fresh = this.entries.size > 0 && Date.now() - this.loadedAt < this.ttlMs;
    if (fresh && !force) return;
    this.loading ??= this.load().finally(() => {
      this.loading = undefined;
    });
    await this.loading;
  }

  private async load(): Promise<void> {
    const tools = await this.client.listFunctions();
    const next = new Map<string, CatalogueEntry>();
    for (const tool of tools) {
      const { access, reason } = classify(tool.name);
      next.set(tool.name, {
        ...tool,
        description: tool.description ?? '',
        access,
        accessReason: reason,
        component: tool.name.split('_')[0] ?? '',
      });
    }
    this.entries = next;
    this.loadedAt = Date.now();
  }

  get size(): number {
    return this.entries.size;
  }

  get(name: string): CatalogueEntry | undefined {
    return this.entries.get(name);
  }

  /** Names that look like `name`, for "did you mean" hints. */
  similar(name: string, limit = 5): string[] {
    const words = new Set(name.toLowerCase().split('_').filter(Boolean));
    return [...this.entries.values()]
      .map((e) => ({ name: e.name, score: e.name.split('_').filter((w) => words.has(w)).length }))
      .filter((s) => s.score >= Math.min(2, words.size))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
      .slice(0, limit)
      .map((s) => s.name);
  }

  /**
   * Simple ranked keyword search over names and descriptions.
   * Every query word must match somewhere; name matches score higher.
   */
  search(
    query: string,
    options: { access?: Access; component?: string; limit?: number } = {},
  ): CatalogueEntry[] {
    const words = query
      .toLowerCase()
      .split(/[\s_,]+/)
      .filter(Boolean);
    const limit = options.limit ?? 25;

    const scored: Array<{ entry: CatalogueEntry; score: number }> = [];
    for (const entry of this.entries.values()) {
      if (options.access && entry.access !== options.access) continue;
      if (options.component && !entry.name.startsWith(options.component)) continue;

      const name = entry.name.toLowerCase();
      const nameParts = name.split('_');
      const description = entry.description.toLowerCase();
      let score = 0;
      let allMatch = true;
      for (const word of words) {
        if (nameParts.includes(word)) score += 5;
        else if (name.includes(word)) score += 3;
        else if (description.includes(word)) score += 1;
        else {
          allMatch = false;
          break;
        }
      }
      if (allMatch) scored.push({ entry, score });
    }

    return scored
      .sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name))
      .slice(0, limit)
      .map((s) => s.entry);
  }
}
