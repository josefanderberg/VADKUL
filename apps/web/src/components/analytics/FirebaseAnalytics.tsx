'use client';

import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { hamtaAnalytics } from '@/lib/firebase';
import { useSamtycke } from './useSamtycke';
import { logEvent } from 'firebase/analytics';

export default function FirebaseAnalytics() {
    const pathname = usePathname();
    const searchParams = useSearchParams();

    const samtycke = useSamtycke();

    useEffect(() => {
        if (pathname && samtycke === 'ja') {
            hamtaAnalytics().then(instance => {
                if (instance) {
                    logEvent(instance, 'page_view', {
                        page_path: pathname + (searchParams?.toString() ? `?${searchParams.toString()}` : ''),
                    });
                }
            }).catch(err => {
                console.error('Firebase Analytics error:', err);
            });
        }
    }, [pathname, searchParams, samtycke]);

    return null;
}
