import { describe, expect, it } from 'vitest';
import { egenSkyltId, HUSSKYLT_PLATSER, PROVHUS } from '@vadkul/kontrakt';
import { lasSkyltHandelse, vartEgetNamn } from './skyltStatistik';

describe('skyltstatistiken (#502)', () => {
    it('läser bara kända händelser på riktiga skylt-id', () => {
        const id = egenSkyltId(5) as string;
        expect(lasSkyltHandelse({ id, vad: 'oppnad' })).toEqual({ skyltId: id, vad: 'oppnad' });
        for (const fel of [null, {}, { id }, { id, vad: 'köpt' }, { id: 'x', vad: 'oppnad' }, { id: 5, vad: 'oppnad' }, { id: '../x', vad: 'vidare' }]) {
            expect(lasSkyltHandelse(fel)).toBeNull();
        }
    });
    it('våra egna skyltar får varsitt namn, kundernas inget', () => {
        const namn = HUSSKYLT_PLATSER.map(p => vartEgetNamn(egenSkyltId(p.nr) as string));
        expect(new Set(namn).size).toBe(HUSSKYLT_PLATSER.length);
        expect(namn).toContain('Vår skylt i Växjö, Hela staden');
        expect(vartEgetNamn(PROVHUS.skyltId)).toBe('Exempelhuset i Växjö');
        expect(vartEgetNamn(egenSkyltId(123456) as string)).toBeNull();
    });
});
