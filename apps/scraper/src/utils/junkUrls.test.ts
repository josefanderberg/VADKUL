import { describe, it, expect } from 'vitest';
import { junkUrlRule } from './junkUrls';

const BASE = 'https://www.almhult.se/upplevgora/evenemang/';

describe('junkUrlRule — Älmhults temasidor (#485)', () => {
    it('temasidor och den tomma mallsidan', () => {
        expect(junkUrlRule(`${BASE}visaevenemang.4144.html`)).toBe('almhult-temasida');
        expect(junkUrlRule(`${BASE}midsommar.6478.html`)).toBe('almhult-temasida');
    });
    it('riktiga event ur kalendern och andra sajter rörs inte', () => {
        expect(junkUrlRule(`${BASE}visaevenemang.4144.html?sv.target=12.18df5c9518529a085143c844&sv.12.18df5c9518529a085143c844.route=/event&id=6ae89289e47c165ce7363c30`)).toBeNull();
        expect(junkUrlRule('https://www.stromstad.se/evenemang/midsommar.1.html')).toBeNull();
    });
});
