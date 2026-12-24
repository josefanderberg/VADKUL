'use client';

import { useSyncExternalStore } from 'react';
import { lasSamtycke, subscribeSamtycke, type SamtyckeSvar } from '@/utils/samtycke';

/** Svaret om statistik, null = inte svarat. undefined under SSR/hydrering, så
 *  att frågan aldrig blinkar till för den som redan svarat. */
export function useSamtycke(): SamtyckeSvar | null | undefined {
    return useSyncExternalStore<SamtyckeSvar | null | undefined>(subscribeSamtycke, lasSamtycke, () => undefined);
}
