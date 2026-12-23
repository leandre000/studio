'use client';

import Link from 'next/link';
import { useEffect, useState, type ComponentProps } from 'react';

const LOAD_AFTER_MS = 3000;

/**
 * A link that loads its page ahead only once this one has had time to appear. On a slow phone,
 * the pages behind the menu would otherwise hold up the page that was asked for.
 */
export function LaterLink(props: Omit<ComponentProps<typeof Link>, 'prefetch'>) {
  const [loads, setLoads] = useState(false);
  useEffect(() => {
    const later = setTimeout(() => {
      setLoads(true);
    }, LOAD_AFTER_MS);
    return () => {
      clearTimeout(later);
    };
  }, []);
  return <Link {...props} prefetch={loads ? null : false} />;
}
