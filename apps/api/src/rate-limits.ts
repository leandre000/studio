import { RateLimiterMemory, RateLimiterRes } from 'rate-limiter-flexible';
import type { RateLimit } from './endpoint.ts';
import { Problem } from './problem.ts';

/**
 * Counts requests in memory, which is right while one API instance runs. Several
 * instances would need a shared store.
 */
export class RateLimits {
  readonly #limiters = new Map<string, RateLimiterMemory>();

  async check(
    endpoint: string,
    limits: readonly RateLimit[],
    caller: { userId: string | undefined; email: string | undefined; address: string },
  ): Promise<void> {
    for (const { by, limit, windowSeconds } of limits) {
      const name = `${endpoint} ${by} ${limit}/${windowSeconds}`;
      let limiter = this.#limiters.get(name);
      if (!limiter) {
        limiter = new RateLimiterMemory({ points: limit, duration: windowSeconds });
        this.#limiters.set(name, limiter);
      }
      const keys = {
        account: caller.userId ?? caller.address,
        email: caller.email ?? caller.address,
        address: caller.address,
      };
      const key = keys[by];
      try {
        await limiter.consume(key);
      } catch (error) {
        if (!(error instanceof RateLimiterRes)) throw error;
        throw new Problem('RATE_LIMITED', {
          retryAfterSeconds: Math.ceil(error.msBeforeNext / 1000),
        });
      }
    }
  }
}
