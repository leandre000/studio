'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, useSyncExternalStore, type SubmitEvent } from 'react';
import { ApiError } from './api.ts';
import { getSession, nextPage, type Session } from './session.ts';

const asApiError = (error: unknown): ApiError => {
  if (error instanceof ApiError) return error;
  throw error;
};

/** Runs an action once at a time, and keeps what went wrong. */
export function useAction(work: () => Promise<void>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError>();
  const run = () => {
    if (pending) return;
    setPending(true);
    setError(undefined);
    void work()
      .catch((problem: unknown) => {
        setError(asApiError(problem));
      })
      .finally(() => {
        setPending(false);
      });
  };
  const onSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    run();
  };
  return { pending, error, run, onSubmit };
}

/** Goes wherever this person has to go next: a code, the privacy notice, or the studio. */
export function useContinue(): () => Promise<void> {
  const router = useRouter();
  return useCallback(async () => {
    router.replace(nextPage(await getSession()));
  }, [router]);
}

/**
 * What the API has under this key. `undefined` until it answers. `load` has to stay the
 * same function between renders.
 */
export function useLoaded<T>(
  load: (key: string) => Promise<T>,
  key: string,
): { data: T | undefined; error: ApiError | undefined } {
  const [answer, setAnswer] = useState<{ key: string; data?: T; error?: ApiError }>();
  useEffect(() => {
    let isCurrent = true;
    load(key)
      .then((data) => {
        if (isCurrent) setAnswer({ key, data });
      })
      .catch((problem: unknown) => {
        if (isCurrent) setAnswer({ key, error: asApiError(problem) });
      });
    return () => {
      isCurrent = false;
    };
  }, [load, key]);
  // An answer for the page before this one does not count.
  const current = answer?.key === key ? answer : undefined;
  return { data: current?.data, error: current?.error };
}

const isNextStep = (session: Session, here: string) => nextPage(session) === here;

/** The session, on pages that need one. Sends people elsewhere if they do not belong here. */
export function useSessionHere(belongs: (session: Session, here: string) => boolean = isNextStep): {
  session: Session | undefined;
  error: ApiError | undefined;
} {
  const router = useRouter();
  const here = usePathname();
  const [session, setSession] = useState<Session>();
  const [error, setError] = useState<ApiError>();
  useEffect(() => {
    let isCurrent = true;
    getSession()
      .then((found) => {
        if (!isCurrent) return;
        if (found && belongs(found, here)) setSession(found);
        else router.replace(nextPage(found));
      })
      .catch((problem: unknown) => {
        if (isCurrent) setError(asApiError(problem));
      });
    return () => {
      isCurrent = false;
    };
  }, [router, here, belongs]);
  return { session, error };
}

const never = () => () => undefined;

/** The part of an emailed link after `#`. `undefined` until the browser has it. */
export function useLinkToken(): string | undefined {
  return useSyncExternalStore(
    never,
    () => location.hash.slice(1),
    () => undefined,
  );
}
