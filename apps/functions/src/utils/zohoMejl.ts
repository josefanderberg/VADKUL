/**
 * Skicka mejl via Zoho Mail (#521). Samma koppling som studion
 * (vadkulyt/zoho.py): hemligheten ZOHO_MEJL i Secret Manager är innehållet i
 * studions zoho.json. vadkul.se ligger i Zohos EU-datacenter.
 */
interface ZohoKonto {
    client_id: string; client_secret: string; refresh_token: string; konto_id: string; standard_fran: string;
}

/** Zoho tog emot anropet och sa nej: mejlet har säkert INTE gått ut. */
export class ZohoNej extends Error {}

export function lasKonto(json: string | undefined): ZohoKonto {
    const k = JSON.parse(json || '{}');
    for (const f of ['client_id', 'client_secret', 'refresh_token', 'konto_id', 'standard_fran']) {
        if (!k[f]) throw new Error(`ZOHO_MEJL saknar ${f}`);
    }
    return k;
}

const TIDSGRANS_MS = 30_000;

/** En access-token gäller en timme: hämta en per körning. */
export async function zohoToken(k: ZohoKonto, hamta: typeof fetch = fetch): Promise<string> {
    const res = await hamta('https://accounts.zoho.eu/oauth/v2/token', {
        method: 'POST',
        signal: AbortSignal.timeout(TIDSGRANS_MS),
        body: new URLSearchParams({
            grant_type: 'refresh_token', refresh_token: k.refresh_token,
            client_id: k.client_id, client_secret: k.client_secret,
        }),
    });
    const svar = await res.json().catch(() => ({})) as { access_token?: string; error?: string };
    if (!svar.access_token) throw new Error(`Zoho gav ingen token (${res.status}, ${svar.error ?? 'okänt fel'})`);
    return svar.access_token;
}

export async function skickaMejl(
    k: ZohoKonto, token: string, mejl: { till: string; amne: string; html: string }, hamta: typeof fetch = fetch,
): Promise<void> {
    const res = await hamta(`https://mail.zoho.eu/api/accounts/${k.konto_id}/messages`, {
        method: 'POST',
        signal: AbortSignal.timeout(TIDSGRANS_MS),
        headers: { Authorization: `Zoho-oauthtoken ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            fromAddress: k.standard_fran, toAddress: mejl.till, subject: mejl.amne,
            content: mejl.html, mailFormat: 'html', encoding: 'UTF-8',
        }),
    });
    // Bara 4xx är ett säkert nej. Vid 5xx kan mejlet ha gått ut ändå.
    if (res.status >= 400 && res.status < 500) throw new ZohoNej(`Zoho Mail svarade ${res.status}`);
    if (!res.ok) throw new Error(`Zoho Mail svarade ${res.status}`);
}
