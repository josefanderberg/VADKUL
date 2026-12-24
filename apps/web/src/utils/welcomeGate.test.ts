import { describe, it, expect } from 'vitest';
import { shouldAutoShowWelcome, WELCOME_SEEN_KEY } from './welcomeGate';

const lagring = (varden: Record<string, string>) => ({ getItem: (k: string) => varden[k] ?? null });

describe('shouldAutoShowWelcome: en gång per webbläsare', () => {
    it('första besöket får rutan, sedan aldrig mer', () => {
        expect(shouldAutoShowWelcome(lagring({}))).toBe(true);
        expect(shouldAutoShowWelcome(lagring({ [WELCOME_SEEN_KEY]: '1' }))).toBe(false);
    });
    it('spärrad lagring: hellre ingen ruta än en varje gång', () => {
        expect(shouldAutoShowWelcome(null)).toBe(false);
        expect(shouldAutoShowWelcome({ getItem: () => { throw new Error('spärrad'); } })).toBe(false);
    });
});
