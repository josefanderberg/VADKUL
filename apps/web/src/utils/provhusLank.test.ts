import { afterEach, describe, expect, it, vi } from 'vitest';
import { provhusHref } from '@vadkul/kontrakt';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe('länken till exempelhuset (#506)', () => {
    it('minns valet fast adressen skrivs om innan kartan laddats', async () => {
        const location = { search: provhusHref().slice(1) };
        vi.stubGlobal('window', { location });
        await import('./provhusLank');
        location.search = '?dag=1';
        expect((await import('./provhusLank')).PROVHUS_BEGART).toBe(true);
    });
    it('utan länken syns inget exempel', async () => {
        vi.stubGlobal('window', { location: { search: '?plats=56.88,14.8,17' } });
        expect((await import('./provhusLank')).PROVHUS_BEGART).toBe(false);
    });
});
