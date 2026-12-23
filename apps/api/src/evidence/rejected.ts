import type { Rejection } from '@studio/shared';

/** The file itself is the problem, so trying again would not help. */
export class Rejected extends Error {
  readonly reason: Rejection;

  constructor(reason: Rejection) {
    super(reason);
    this.reason = reason;
  }
}
