'use client';

import { usePathname, useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type SubmitEvent,
} from 'react';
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
 * same function between renders. Another `round` reads it again, and what was there stays
 * until the answer comes.
 */
export function useLoaded<T>(
  load: (key: string) => Promise<T>,
  key: string,
  round = 0,
): { data: T | undefined; error: ApiError | undefined } {
  const [answer, setAnswer] = useState<{ key: string; data?: T; error?: ApiError }>();
  useEffect(() => {
    let isCurrent = true;
    load(key)
      .then((data) => {
        if (isCurrent) setAnswer({ key, data });
      })
      .catch((problem: unknown) => {
        if (!isCurrent) return;
        const error = asApiError(problem);
        setAnswer((before) => (before?.key === key ? { ...before, error } : { key, error }));
      });
    return () => {
      isCurrent = false;
    };
  }, [load, key, round]);
  // An answer for the page before this one does not count.
  const current = answer?.key === key ? answer : undefined;
  return { data: current?.data, error: current?.error };
}

const LOOK_AGAIN_MS = 2_000;

/**
 * What the API has, read again on request and while something in it is still going on. What was
 * there stays on screen meanwhile. Both functions have to stay the same between renders.
 */
export function useWatched<T>(load: () => Promise<T>, isWaiting: (data: T) => boolean) {
  const [round, setRound] = useState(0);
  const { data, error } = useLoaded(load, String(round));
  const [last, setLast] = useState<T>();
  if (data !== undefined && data !== last) setLast(data);
  const reload = useCallback(() => {
    setRound((before) => before + 1);
  }, []);
  const waits = data !== undefined && isWaiting(data);
  useEffect(() => {
    if (!waits && !(error && last !== undefined)) return;
    const timer = setTimeout(reload, LOOK_AGAIN_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [waits, error, last, reload, round]);
  return { data: data ?? last, error: last === undefined ? error : undefined, reload };
}

/** On a weak connection, or while nothing answers (FR-LIV-010). */
const SLOW_MS = 6_000;

/**
 * What the API has, asked for again and again while somebody looks. What was there stays when an
 * answer does not come, and `isLost` says so. All three have to stay the same between renders.
 */
export function usePolled<T>(
  load: (key: string) => Promise<T>,
  key: string,
  pace: (data: T | undefined) => number,
) {
  const [found, setFound] = useState<{ key: string; data?: T; error?: ApiError }>({ key });
  const lookNow = useRef<() => void>(undefined);
  useEffect(() => {
    let isCurrent = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let latest = 0;
    let last: T | undefined;
    const look = async () => {
      clearTimeout(timer);
      const mine = (latest += 1);
      const start = Date.now();
      let wait = SLOW_MS;
      if (document.visibilityState === 'visible') {
        try {
          const data = await load(key);
          // Something was changed meanwhile, so a newer question is on its way.
          if (!isCurrent || mine !== latest) return;
          last = data;
          setFound({ key, data });
          if (Date.now() - start < SLOW_MS / 3) wait = pace(data);
        } catch (problem) {
          const error = asApiError(problem);
          if (!isCurrent || mine !== latest) return;
          setFound((before) => (before.key === key ? { ...before, error } : { key, error }));
        }
      } else wait = pace(last);
      timer = setTimeout(() => void look(), wait);
    };
    const now = () => void look();
    const onShow = () => {
      if (document.visibilityState === 'visible') now();
    };
    lookNow.current = now;
    now();
    document.addEventListener('visibilitychange', onShow);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [load, key, pace]);
  const reload = useCallback(() => {
    lookNow.current?.();
  }, []);
  const current = found.key === key ? found : undefined;
  return { data: current?.data, error: current?.error, reload };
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
