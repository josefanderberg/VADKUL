import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { loggskyltBildHref } from '@vadkul/kontrakt';

// Routen är TSX med klassisk JSX i testmiljön.
(globalThis as { React?: typeof React }).React = React;

describe('loggskylten som färdig bild (appen, #333)', () => {
    it('ritar en PNG med lång cache', async () => {
        const { GET } = await import('./route');
        const res = await GET(new Request(`https://vadkul.se${loggskyltBildHref({ typ: 'restaurang', namn: 'Pizzeria Napoli' })}`));
        expect(res.status).toBe(200);
        expect(res.headers.get('content-type')).toBe('image/png');
        expect(res.headers.get('cache-control')).toContain('immutable');
        const png = new Uint8Array(await res.arrayBuffer());
        expect([...png.slice(1, 4)].map(c => String.fromCharCode(c)).join('')).toBe('PNG');
    }, 30000);

    it('ritar företagets spelhus i sin färg (#489)', async () => {
        const { GET } = await import('./route');
        const res = await GET(new Request(`https://vadkul.se${loggskyltBildHref({ typ: 'verksamhet', namn: 'X', hyrtHus: { farg: 'hav' } })}`));
        expect(res.status).toBe(200);
        expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(1500);
    }, 30000);

    it('en felaktig adress ger 400 och cachas inte', async () => {
        const { GET } = await import('./route');
        const res = await GET(new Request('https://vadkul.se/api/skyltar/bild?typ=kafe&namn=X&logga=https://annan.se/a.png'));
        expect(res.status).toBe(400);
        expect(res.headers.get('cache-control')).toBe('no-store');
    });
});
