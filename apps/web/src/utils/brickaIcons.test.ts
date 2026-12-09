import { describe, expect, it } from 'vitest';
import {
    brickaIconFor, brickaIconSvgHtml, BRICKA_ICON_PATHS, CATEGORY_ICON, EMOJI_ICON, FALLBACK_ICON, normEmoji, symbolIconFor,
} from './brickaIcons';
import { BRICKA_SYMBOL_STYLES } from './brickaSymbolStyle';
import { EVENT_CATEGORIES } from './categories';

describe('ikonregistret', () => {
    it('varje emoji och kategori pekar på en ikon som finns', () => {
        for (const name of [...Object.values(EMOJI_ICON), ...Object.values(CATEGORY_ICON)]) {
            expect(BRICKA_ICON_PATHS[name], name).toBeTruthy();
        }
    });
    it('varje kategori har en reservikon', () => {
        for (const id of Object.keys(EVENT_CATEGORIES)) {
            expect(CATEGORY_ICON[id as keyof typeof CATEGORY_ICON], id).toBeTruthy();
        }
    });
    it('formerna är path-strängar utan tecken som bryter en SVG-attribut', () => {
        for (const [name, d] of Object.entries(BRICKA_ICON_PATHS)) {
            expect(/^[Mm]/.test(d), name).toBe(true);
            expect(/["'<>&]/.test(d), name).toBe(false);
        }
    });
    it('nycklarna i EMOJI_ICON står utan variantväljare', () => {
        for (const key of Object.keys(EMOJI_ICON)) expect(normEmoji(key)).toBe(key);
    });
});

describe('normEmoji', () => {
    it('tar bort variantväljare och hudton, behåller sammansatta emoji', () => {
        expect(normEmoji('🍽️')).toBe('🍽');
        expect(normEmoji('🏋️')).toBe('🏋');
        expect(normEmoji('🏃🏽')).toBe('🏃');
        expect(normEmoji('🧑‍💻')).toBe('🧑‍💻');
    });
});

describe('brickaIconFor', () => {
    it('emojins egen ikon går före kategorins', () => {
        expect(brickaIconFor('🏒', EVENT_CATEGORIES.sport.markerHex)).toBe('hockey');
        expect(brickaIconFor('🍽️', EVENT_CATEGORIES.music.markerHex)).toBe('utensils');
    });
    it('okänd emoji får kategorins ikon via brickans färg', () => {
        expect(brickaIconFor('🦄', EVENT_CATEGORIES.music.markerHex)).toBe('music');
        expect(brickaIconFor('🦄', EVENT_CATEGORIES.sport.markerHex.toUpperCase())).toBe('trophy');
    });
    it('dansen har en egen ikon (#394) - även med hudton och oavsett kategori', () => {
        expect(brickaIconFor('💃', EVENT_CATEGORIES.party.markerHex)).toBe('dancer');
        expect(brickaIconFor('🕺🏽')).toBe('dancer');
        expect(brickaIconFor('👯‍♀️')).toBe('dancer');
    });
    it('okänd emoji utan känd färg får Övrigts ikon - aldrig emojin (#421)', () => {
        expect(FALLBACK_ICON).toBe(CATEGORY_ICON.other);
        expect(brickaIconFor('🦄')).toBe(FALLBACK_ICON);
        expect(brickaIconFor('🦄', '#123456')).toBe(FALLBACK_ICON);
        expect(brickaIconFor('🦄', null)).toBe(FALLBACK_ICON);
    });
    it('fåglarna har en egen ikon (#421), även med variantväljare', () => {
        for (const e of ['🐦', '🕊️', '🦅', '🦆', '🦉', '🦢', '🐦‍⬛', '🐔']) {
            expect(brickaIconFor(e, null), e).toBe('bird');
            expect(symbolIconFor(e, 'other').icon, e).toBe('bird');
        }
    });
});

describe('brickaIconSvgHtml', () => {
    it('ritar ikonen som linje i den givna färgen', () => {
        const html = brickaIconSvgHtml('music', 24, '#ffffff');
        expect(html).toContain('stroke="#ffffff"');
        expect(html).toContain('fill="none"');
        expect(html).toContain(BRICKA_ICON_PATHS.music);
        expect(html).toContain('width="24"');
    });
});

describe('testknappens varv', () => {
    it('börjar på emoji, som i produktion', () => {
        expect(BRICKA_SYMBOL_STYLES[0].style).toBe('emoji');
        expect(new Set(BRICKA_SYMBOL_STYLES.map(s => s.style)).size).toBe(BRICKA_SYMBOL_STYLES.length);
    });
});

describe('symbolIconFor (listor, kort och kategorirader, #371)', () => {
    it('emojins egen ikon går före kategorins, färgen är kategorins', () => {
        expect(symbolIconFor('🏒', 'sport')).toEqual({ icon: 'hockey', hex: EVENT_CATEGORIES.sport.markerHex });
        expect(symbolIconFor('🍽️', 'music')).toEqual({ icon: 'utensils', hex: EVENT_CATEGORIES.music.markerHex });
    });
    it('okänd eller saknad emoji får kategorins ikon', () => {
        expect(symbolIconFor('🦄', 'music').icon).toBe('music');
        expect(symbolIconFor(undefined, 'sport').icon).toBe('trophy');
        expect(symbolIconFor(null, 'family').icon).toBe('blocks');
    });
    it('utan känd kategori: emojins ikon utan färg, annars Övrigts (#421)', () => {
        expect(symbolIconFor('⛪', 'svenskakyrkan')).toEqual({ icon: 'church', hex: null });
        // Hoverbubblan över en multibricka visade 💃 som emoji (#394).
        expect(symbolIconFor('💃')).toEqual({ icon: 'dancer', hex: null });
        expect(symbolIconFor('🦄')).toEqual({ icon: FALLBACK_ICON, hex: null });
        expect(symbolIconFor('📍', null)).toEqual({ icon: FALLBACK_ICON, hex: null });
    });
    it('varje kategoris egen emoji har en ikon - kategoriraderna visar aldrig emoji', () => {
        for (const cat of Object.values(EVENT_CATEGORIES)) {
            expect(symbolIconFor(cat.emoji).icon, cat.id).toBeTruthy();
        }
    });
});
