// Vilka i medlemslistan har raderat sitt konto? (#479) Kör före varje utskick.
//
//   firebase auth:export /tmp/raw.json --format=json --project vadkul-f2cb2
//   node docs/outreach/medlemmar-att-ta-bort.mjs /tmp/raw.json /tmp/zoho-export.csv
//   rm /tmp/raw.json /tmp/zoho-export.csv
//
// Skriver adresserna i terminalen, aldrig till en fil (personuppgifter). Ta
// bort dem ur listan i Zoho för hand. Listan ska bara innehålla medlemmar:
// en adress som lagts till på annat sätt syns också här.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const EPOST = /[^\s",;<>]+@[^\s",;<>]+\.[^\s",;<>]+/g;

/** Adresserna i exporten som inte hör till något konto. */
export function attTaBort(csv, users) {
    const konton = new Set(users.map(u => (u.email ?? '').trim().toLowerCase()).filter(Boolean));
    // Utan konton är exporten trasig: då hade HELA listan pekats ut.
    if (konton.size === 0) throw new Error('Kontoexporten innehåller inga e-postadresser.');
    const lista = new Set((csv.match(EPOST) ?? []).map(e => e.toLowerCase()));
    return [...lista].filter(e => !konton.has(e)).sort();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [, , kontofil, listfil] = process.argv;
    if (!kontofil || !listfil) {
        console.error('Ange kontoexporten och Zoho-exporten: node medlemmar-att-ta-bort.mjs raw.json zoho.csv');
        process.exit(1);
    }
    const bort = attTaBort(await readFile(listfil, 'utf8'), JSON.parse(await readFile(kontofil, 'utf8')).users ?? []);
    console.log(bort.length ? `${bort.length} adresser utan konto:\n${bort.join('\n')}` : 'Alla i listan har ett konto.');
}
