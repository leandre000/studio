'use client';

import { Button, GlassCard, Loading, Skeleton, useToast } from '@studio/ui';
import { Laptop, Smartphone } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ApiError, callApi } from '../../lib/api.ts';
import { describeDevice, isPhone } from '../../lib/device.ts';
import { forgetOnDevice } from '../../lib/offline.ts';
import { useAction } from '../../lib/hooks.ts';
import { FormError } from '../form-parts.tsx';

interface Device {
  id: string;
  current: boolean;
  userAgent: string | null;
  lastSeenAt: string;
}

const when = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
});

export function Devices() {
  const [devices, setDevices] = useState<Device[]>();
  const [loadError, setLoadError] = useState<ApiError>();
  const toast = useToast();
  useEffect(() => {
    callApi<{ sessions: Device[] }>('GET', '/auth/sessions')
      .then(({ sessions }) => {
        setDevices(sessions);
      })
      .catch((problem: unknown) => {
        setLoadError(problem instanceof ApiError ? problem : new ApiError());
      });
  }, []);
  const others = useAction(async () => {
    await callApi('DELETE', '/auth/sessions');
    setDevices((all) => all?.filter((device) => device.current));
    toast({ kind: 'success', title: 'Signed out everywhere else' });
  });
  return (
    <GlassCard as="section" aria-labelledby="devices" className="p-5 sm:p-7">
      <h2 id="devices" className="s-h2 pb-3">
        Signed in on
      </h2>
      <FormError>{loadError?.message}</FormError>
      {!devices && !loadError && (
        <Loading label="Loading your devices">
          <Skeleton shape="block" height={72} />
        </Loading>
      )}
      <ul>
        {devices?.map((device) => (
          <DeviceRow
            key={device.id}
            device={device}
            onEnded={() => {
              setDevices((all) => all?.filter(({ id }) => id !== device.id));
            }}
          />
        ))}
      </ul>
      {devices && devices.length > 1 && (
        <div className="border-line border-t pt-4">
          <FormError>{others.error?.message}</FormError>
          <Button
            variant="danger"
            onClick={others.run}
            loading={others.pending}
            loadingLabel="Signing out..."
          >
            Sign out everywhere else
          </Button>
        </div>
      )}
    </GlassCard>
  );
}

function DeviceRow({ device, onEnded }: { device: Device; onEnded: () => void }) {
  const router = useRouter();
  const Icon = isPhone(device.userAgent) ? Smartphone : Laptop;
  const name = describeDevice(device.userAgent);
  const { pending, error, run } = useAction(async () => {
    if (device.current) {
      await callApi('POST', '/auth/logout');
      await forgetOnDevice();
      router.replace('/sign-in');
    } else {
      await callApi('DELETE', `/auth/sessions/${device.id}`);
      onEnded();
    }
  });
  return (
    <li className="border-line border-t py-4">
      <div className="flex items-center gap-4">
        <Icon size={24} strokeWidth={1.75} aria-hidden className="shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{name}</p>
          <p className="s-small s-muted">
            {device.current
              ? 'This device'
              : `Last used ${when.format(new Date(device.lastSeenAt))}`}
          </p>
        </div>
        <Button variant="ghost" onClick={run} loading={pending}>
          {device.current ? 'Sign out' : 'Sign out device'}
        </Button>
      </div>
      <FormError>{error?.message}</FormError>
    </li>
  );
}
