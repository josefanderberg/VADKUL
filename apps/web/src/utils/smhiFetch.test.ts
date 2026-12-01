import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSmhiLoader, SMHI_RETRY_MS } from '@/utils/smhiWeather';
import { fetchSmhiJson, SMHI_TIMEOUT_MS } from './smhiFetch';

// Inget nät i testerna: fetch byts ut mot en fejk.
const URL_A = 'https://smhi.invalid/a';

const svar = (status: number, json: unknown = null) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
        if (status !== 200) throw new Error('ska inte läsas');
        return json;
    },
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe('fetchSmhiJson', () => {
    it('ger svarets JSON och frågar efter just den adressen', async () => {
        const fejk = vi.fn(async (_url: string, _init?: RequestInit) => svar(200, { timeSeries: [] }));
        vi.stubGlobal('fetch', fejk);
        expect(await fetchSmhiJson(URL_A)).toEqual({ timeSeries: [] });
        expect(fejk).toHaveBeenCalledTimes(1);
        expect(fejk.mock.calls[0][0]).toBe(URL_A);
    });

    it('SMHI saknar data (404): null, inget kast', async () => {
        vi.stubGlobal('fetch', async () => svar(404));
        expect(await fetchSmhiJson(URL_A)).toBeNull();
    });

    it('serverfel och hastighetsspärren kastar, de betyder inte att orten saknas', async () => {
        for (const status of [500, 503, 406, 429]) {
            vi.stubGlobal('fetch', async () => svar(status));
            await expect(fetchSmhiJson(URL_A)).rejects.toThrow(`SMHI svarade ${status}`);
        }
    });

    it('nätfel kastar', async () => {
        vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
        await expect(fetchSmhiJson(URL_A)).rejects.toThrow('Failed to fetch');
    });

    it('en hängd hämtning avbryts efter tidsgränsen', async () => {
        vi.useFakeTimers();
        // Svarar aldrig - faller först när signalen avbryts, som riktig fetch.
        vi.stubGlobal('fetch', (_url: string, init?: RequestInit) => new Promise((_, avvisa) => {
            init?.signal?.addEventListener('abort', () => avvisa(new Error('avbruten')));
        }));
        const utfall = fetchSmhiJson(URL_A).then(() => 'svar', (e: Error) => e.message);
        await vi.advanceTimersByTimeAsync(SMHI_TIMEOUT_MS - 1);
        expect(await Promise.race([utfall, Promise.resolve('väntar')])).toBe('väntar');
        await vi.advanceTimersByTimeAsync(1);
        expect(await utfall).toBe('avbruten');
    });

    it('med laddaren: ett 500 från SMHI ger nytt försök efter en minut, inte en halvtimme', async () => {
        let nu = 0;
        const fejk = vi.fn(async () => svar(500));
        vi.stubGlobal('fetch', fejk);
        const load = createSmhiLoader(fetchSmhiJson, () => nu);
        expect(await load(URL_A)).toEqual([]);
        nu = SMHI_RETRY_MS - 1;
        await load(URL_A);
        expect(fejk).toHaveBeenCalledTimes(1);
        nu = SMHI_RETRY_MS;
        await load(URL_A);
        expect(fejk).toHaveBeenCalledTimes(2);
    });
});
