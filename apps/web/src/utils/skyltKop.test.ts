import { describe, expect, it } from 'vitest';
import { SKYLT_KOP_OPPET, SKYLT_SESSION_PARAM, skyltKopSynlig } from './skyltKop';

describe('skyltKopSynlig', () => {
    it('stängd spärr: bara dev-läget ser knapparna', () => {
        expect(skyltKopSynlig(false, 'production')).toBe(false);
        expect(skyltKopSynlig(false, 'test')).toBe(false);
        expect(skyltKopSynlig(false, undefined)).toBe(false);
        expect(skyltKopSynlig(false, 'development')).toBe(true);
    });

    it('öppen spärr: alla ser dem', () => {
        expect(skyltKopSynlig(true, 'production')).toBe(true);
    });

    it('spärren är en boolean som går att slå på (docs/stripe-skylt.md)', () => {
        expect(typeof SKYLT_KOP_OPPET).toBe('boolean');
    });
});

describe('returen från Stripe', () => {
    it('köpsidan och functions läser samma parameter', async () => {
        const { readFileSync } = await import('node:fs');
        const { join } = await import('node:path');
        const skylt = readFileSync(join(__dirname, '..', '..', '..', 'functions', 'src', 'skylt.ts'), 'utf8');
        expect(skylt).toContain('SKYLT_SESSION_PARAM');
        expect(SKYLT_SESSION_PARAM).toBe('skylt_session');
    });
});
