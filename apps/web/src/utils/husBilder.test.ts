import { describe, expect, it } from 'vitest';
import { franDataUrl, lasBilder, sparaBild, taBortBild } from './husBilder';

function lager(tak = Infinity) {
    const m = new Map<string, string>();
    return {
        getItem: (k: string) => m.get(k) ?? null,
        setItem: (k: string, v: string) => { if (v.length > tak) throw new Error('QuotaExceededError'); m.set(k, v); },
        removeItem: (k: string) => { m.delete(k); },
    };
}
const PNG = 'data:image/png;base64,iVBORw==';

describe('bilderna före köpet (#495)', () => {
    it('sparas per erbjudande och går att läsa tillbaka', () => {
        const l = lager();
        expect(sparaBild('a', PNG, l)).toBe(true);
        expect(lasBilder(['a', 'b'], l)).toEqual({ a: PNG });
        taBortBild('a', l);
        expect(lasBilder(['a'], l)).toEqual({});
    });
    it('säger till när den inte får plats, och lämnar ingen gammal bild kvar', () => {
        const l = lager(PNG.length);
        sparaBild('a', PNG, l);
        expect(sparaBild('a', PNG + 'AAAA', l)).toBe(false);
        expect(lasBilder(['a'], l)).toEqual({});
    });
    it('blir samma fil igen, och annat än bilder nekas', async () => {
        const fil = franDataUrl(PNG)!;
        expect(fil.typ).toBe('png');
        expect(fil.blob.type).toBe('image/png');
        expect([...new Uint8Array(await fil.blob.arrayBuffer())]).toEqual([0x89, 0x50, 0x4e, 0x47]);
        expect(franDataUrl('data:text/html;base64,PGI+')).toBeNull();
        expect(franDataUrl('https://ond.se/x.png')).toBeNull();
    });
});
