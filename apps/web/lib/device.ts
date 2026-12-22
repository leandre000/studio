// Order matters: most browsers also claim to be Chrome or Safari, and Android to be Linux.
const BROWSERS = [
  [/Edg/, 'Edge'],
  [/OPR|Opera/, 'Opera'],
  [/SamsungBrowser/, 'Samsung Internet'],
  [/Firefox|FxiOS/, 'Firefox'],
  [/Chrome|CriOS/, 'Chrome'],
  [/Safari/, 'Safari'],
] as const;
const DEVICES = [
  [/iPhone/, 'iPhone'],
  [/iPad/, 'iPad'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Mac OS X/, 'Mac'],
  [/CrOS/, 'Chromebook'],
  [/Linux/, 'Linux'],
] as const;

/** A guess that helps people recognise their own devices. Never used to decide anything. */
export function describeDevice(userAgent: string | null): string {
  const nameIn = (names: typeof BROWSERS | typeof DEVICES) =>
    names.find(([pattern]) => pattern.test(userAgent ?? ''))?.[1];
  const known = [nameIn(DEVICES), nameIn(BROWSERS)].filter((name) => name !== undefined);
  return known.length > 0 ? known.join(', ') : 'Unknown device';
}

export const isPhone = (userAgent: string | null): boolean =>
  /Mobile|iPhone|Android/.test(userAgent ?? '');
