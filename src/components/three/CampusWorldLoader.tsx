'use client';

import dynamic from 'next/dynamic';
import { CampusIsometricSvg } from '@/components/illustrations/CampusIsometricSvg';
import type { CampusWorldProps } from './CampusWorld';

const LazyCampusWorld = dynamic(() => import('./CampusWorld').then((m) => m.CampusWorld), {
  ssr: false,
  loading: () => (
    <div className="h-full w-full overflow-hidden">
      <CampusIsometricSvg beaconState="verified" className="h-full w-full object-cover" />
    </div>
  ),
});

export function CampusWorldLoader(props: CampusWorldProps) {
  return <LazyCampusWorld {...props} />;
}
