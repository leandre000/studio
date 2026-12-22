import { ROLES } from '@studio/shared';
import { z } from 'zod';
import type { Database } from '../database.ts';
import { Problem } from '../problem.ts';
import type { Identity } from '../request-context.ts';

export interface AiRequest {
  capability: string;
  /** What kind of content is sent, such as `workbook_section`. Goes in the audit log. */
  scope: string;
  purpose: string;
  /** Only what the person chose to send, with names and contact details removed. */
  text: string;
}

/** Whoever provides the AI. Adding one is a change request: TDB, Appendix D. */
export interface AiAdapter {
  /** Written to the audit log. `null` when there is no provider. */
  readonly model: string | null;
  invoke: (request: AiRequest) => Promise<string>;
}

/** The only adapter in v1.x. */
export class DisabledAdapter implements AiAdapter {
  readonly model = null;

  invoke(): Promise<never> {
    return Promise.reject(new Problem('AI_DISABLED'));
  }
}

/** Which roles may use each capability. One that is not listed is off. */
const capabilities = z.record(z.string(), z.array(z.enum(ROLES)));

/**
 * The one door for anything AI (FR-AIR-001). A lint rule stops all code from
 * importing an AI library until a provider is approved. A gate that cannot be read counts as closed.
 */
export class AiGateway {
  readonly #database: Database;
  readonly #adapter: AiAdapter;

  constructor(database: Database, adapter: AiAdapter) {
    this.#database = database;
    this.#adapter = adapter;
  }

  /** Every gate has to be open: provider, main switch, capability, role, the person's own choice. */
  async isEnabled(capability: string, actor: Identity): Promise<boolean> {
    if (this.#adapter.model === null) return false;
    return this.#database.as(actor, async (trx) => {
      const settings = await trx
        .selectFrom('settings')
        .select(['key', 'value'])
        .where('key', 'in', ['ai.enabled', 'ai.capabilities'])
        .execute();
      const valueOf = (key: string): unknown => settings.find((row) => row.key === key)?.value;
      if (valueOf('ai.enabled') !== true) return false;

      const allowed = capabilities.safeParse(valueOf('ai.capabilities'));
      const roles = new Map(Object.entries(allowed.data ?? {})).get(capability) ?? [];
      if (!actor.roles.some((role) => roles.includes(role))) return false;

      const prefs = await trx
        .selectFrom('user_prefs')
        .select('ai_opt_in')
        .where('user_id', '=', actor.userId)
        .executeTakeFirst();
      return prefs?.ai_opt_in === true;
    });
  }

  async invoke(request: AiRequest, actor: Identity): Promise<string> {
    if (!(await this.isEnabled(request.capability, actor))) throw new Problem('AI_DISABLED');
    const { capability, scope, purpose } = request;
    // Saved first, so nothing can be sent without a record of it.
    await this.#database.as(actor, (trx) =>
      trx
        .insertInto('audit_log')
        .values({
          actor_id: actor.userId,
          action: 'ai.request',
          detail: JSON.stringify({ capability, scope, purpose, model: this.#adapter.model }),
        })
        .execute(),
    );
    return this.#adapter.invoke(request);
  }
}
