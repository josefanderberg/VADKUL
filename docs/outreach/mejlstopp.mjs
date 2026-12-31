// Lägg till adresser som sagt nej till mejl, så att de automatiska mejlen
// (functions: skyltMejl, #521) hoppar över dem.
//
//   node docs/outreach/mejlstopp.mjs /tmp/zoho-avregistrerade.csv
//   echo "namn@exempel.se" | node docs/outreach/mejlstopp.mjs -
//
// Filen får vara vilken text som helst, alla adresser i den tas med: exportera
// de avregistrerade ur Zoho Campaigns, och lägg till den som svarar STOPP (ta
// bort hen ur listan i Zoho Campaigns också). Radera filen efteråt. Bara en
// hash av adressen sparas, i mejlStopp/{sha256}.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import admin from 'firebase-admin';

const fil = process.argv[2];
if (!fil) {
    console.error('Ange filen med adresser, eller - för att läsa från stdin.');
    process.exit(1);
}
const text = await readFile(fil === '-' ? '/dev/stdin' : fil, 'utf8');
const adresser = [...new Set((text.match(/[^\s",;<>]+@[^\s",;<>]+\.[^\s",;<>]+/g) ?? []).map(a => a.toLowerCase()))];
if (adresser.length === 0) {
    console.error('Hittade inga adresser.');
    process.exit(1);
}

const nyckel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../apps/scraper/service-account.json');
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(await readFile(nyckel, 'utf8'))) });
const skrivare = admin.firestore().bulkWriter();
for (const a of adresser) {
    // Samma id som stoppId i apps/functions/src/utils/skyltMejl.ts.
    const id = createHash('sha256').update(a).digest('hex');
    void skrivare.set(admin.firestore().doc(`mejlStopp/${id}`), { tillagd: new Date() });
}
await skrivare.close();
console.log(`${adresser.length} adresser får inga fler automatiska mejl.`);
