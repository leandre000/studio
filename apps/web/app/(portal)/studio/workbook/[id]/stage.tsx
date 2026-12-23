'use client';

import { MATURITIES, type Maturity } from '@studio/shared';
import { Select } from '@studio/ui';

const MATURITY_NAMES: Record<Maturity, string> = {
  outline: 'Outline',
  drafting: 'Drafting',
  revising: 'Revising',
  final: 'Final',
};
const MATURITY_OPTIONS = MATURITIES.map((value) => ({
  value,
  label: MATURITY_NAMES[value],
}));

/** How far along a section is, in the student's own view (FR-WBK-006). */
export function Stage({
  value,
  onChange,
}: {
  value: Maturity;
  onChange: (value: Maturity) => void;
}) {
  return (
    <Select
      label="Stage"
      value={value}
      options={MATURITY_OPTIONS}
      onValueChange={(chosen) => {
        const maturity = MATURITIES.find((known) => known === chosen);
        if (maturity) onChange(maturity);
      }}
    />
  );
}
