import { describe, expect, it, vi } from 'vitest';
import { eventShareSlug } from '@vadkul/kontrakt';
import { arEgetEvent, byggSkyltMejl, fornamn, mejlFonster, stoppId } from './skyltMejl';
import { ZohoNej, lasKonto, skickaMejl, zohoToken } from './zohoMejl';

describe('vem som får mejlet', () => {
    const eget = { userCreated: true, hostUid: 'u1' };
    it('bara egna event', () => {
        expect(arEgetEvent(eget)).toBe(true);
        expect(arEgetEvent({ ...eget, isTip: true })).toBe(false);
        expect(arEgetEvent({ ...eget, anonTip: true })).toBe(false);
        expect(arEgetEvent({ ...eget, hostUid: '' })).toBe(false);
        expect(arEgetEvent({ hostUid: 'u1' })).toBe(false);
    });
    it('fönstret täcker natten mellan sista och första körningen', () => {
        const nu = Date.parse('2027-01-02T08:20:00Z');
        const { fran, till } = mejlFonster(nu);
        expect(till.toISOString()).toBe('2027-01-02T07:20:00.000Z');
        expect(fran.toISOString()).toBe('2027-01-01T06:20:00.000Z');
    });
    it('stoppId bryr sig inte om versaler och mellanslag', () => {
        expect(stoppId(' Anna@Example.com ')).toBe(stoppId('anna@example.com'));
        // Fast värde: mejlstopp.mjs måste räkna exakt likadant.
        expect(stoppId('test@example.com')).toBe('973dfe463ec85785f5f95af5ba3906eedb2d931c24e69824a89ea65dba4e813b');
    });
});

describe('mejlet', () => {
    it('har titeln, eventlänken, skyltsidan och vägen ut', () => {
        const { amne, html } = byggSkyltMejl({ id: 'abc', titel: 'Loppis i parken', namn: 'malin81' });
        expect(amne).toBe('Loppis i parken är ute på kartan');
        expect(html).toContain('Hej Malin!');
        expect(html).toContain(`https://vadkul.se/e/${eventShareSlug('abc')}?`);
        expect(html).toContain('https://vadkul.se/skylt?');
        expect(html).toContain('från 100 kr');
        expect(html).toContain('subject=STOPP');
        expect(html).not.toMatch(/[\u2013\u2014]/);
    });
    it('släpper inte in HTML eller länkar från titeln', () => {
        expect(byggSkyltMejl({ id: 'a', titel: '<b>Fest</b> & dans', namn: '' }).html).toContain('&lt;b&gt;Fest&lt;/b&gt; &amp; dans');
        for (const titel of ['Vinn på https://ond.se', 'Gå till ond.se nu', 'www.ond.se', 'mejla a@b.se']) {
            const m = byggSkyltMejl({ id: 'a', titel, namn: null });
            expect(m.amne).toBe('Ditt event är ute på kartan');
            expect(m.html).not.toContain('ond.se');
        }
        expect(byggSkyltMejl({ id: 'a', titel: 'Quiz kl. 19.30', namn: null }).amne).toContain('Quiz kl. 19.30');
    });
    it('hellre inget namn än ett konstigt', () => {
        expect(fornamn('Anna Berg')).toBe('Anna');
        for (const n of ['MP', 'a@b.se', 'ond.se', '', undefined]) expect(fornamn(n)).toBe('');
    });
});

describe('zoho', () => {
    const konto = { client_id: 'i', client_secret: 's', refresh_token: 'r', konto_id: '7', standard_fran: 'x@vadkul.se' };
    const svar = (status: number, kropp: unknown) => vi.fn(async () => new Response(JSON.stringify(kropp), { status })) as any;
    const mejl = { till: 'a@b.se', amne: 'Hej', html: '<p>Hej</p>' };

    it('kräver hela hemligheten', () => {
        expect(lasKonto(JSON.stringify(konto))).toEqual(konto);
        expect(() => lasKonto(undefined)).toThrow('client_id');
    });
    it('token eller fel', async () => {
        expect(await zohoToken(konto, svar(200, { access_token: 't' }))).toBe('t');
        await expect(zohoToken(konto, svar(200, { error: 'invalid_code' }))).rejects.toThrow('invalid_code');
    });
    it('skickar från kontots adress, och skiljer nej från oklart', async () => {
        const ok = svar(200, {});
        await skickaMejl(konto, 't', mejl, ok);
        const [url, init] = ok.mock.calls[0];
        expect(url).toBe('https://mail.zoho.eu/api/accounts/7/messages');
        expect(JSON.parse(init.body)).toMatchObject({ fromAddress: 'x@vadkul.se', toAddress: 'a@b.se', subject: 'Hej' });
        await expect(skickaMejl(konto, 't', mejl, svar(400, {}))).rejects.toBeInstanceOf(ZohoNej);
        await expect(skickaMejl(konto, 't', mejl, svar(502, {}))).rejects.not.toBeInstanceOf(ZohoNej);
    });
});
