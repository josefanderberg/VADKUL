import Link from 'next/link';
import type { Metadata } from 'next';
import { SamtyckeVal } from '@/components/analytics/SamtyckeRuta';

export const metadata: Metadata = {
    // Root-layoutens title-template lägger själv till "– VADKUL"
    title: 'Integritet',
    description: 'Så hanterar VADKUL dina uppgifter: vem som är ansvarig, vad som lagras, var, och hur du raderar det.',
    alternates: { canonical: '/integritet' },
    // Appen öppnar sidan själv - ingen Hämta-rad (isInAppOpenedPage).
    itunes: null,
};

/**
 * Integritetspolicy — den enda "riktiga sidan" utöver kartan, eftersom en
 * policy behöver en stabil URL (länkas från kontoskapandet och profilen).
 * Innehållet speglar vad koden faktiskt gör — uppdatera sidan när datahanteringen ändras.
 */
export default function IntegritetPage() {
    const sections: { id?: string; title: string; body: React.ReactNode }[] = [
        {
            id: 'ansvarig',
            title: 'Vem som är ansvarig',
            body: (
                <>Josef Anderberg, privatperson, driver VADKUL och är personuppgiftsansvarig för
                vadkul.se och mobilappen. Du når mig på{' '}
                <a href="mailto:hej@vadkul.se" className="underline hover:text-slate-900 transition-colors">
                    hej@vadkul.se
                </a>{' '}
                i alla frågor om dina uppgifter.</>
            ),
        },
        {
            title: 'Vad VADKUL är',
            body: (
                <>VADKUL visar publika evenemang i Sverige på en karta. Eventen samlas in från
                öppna källor — arrangörers webbplatser, biljettplattformar och föreningskalendrar —
                samt skapas av användare direkt i appen.</>
            ),
        },
        {
            title: 'Utan konto',
            body: (
                <>Du kan använda hela kartan utan konto. Event du sparar (hjärtan) ligger då bara
                lokalt i din webbläsare. Tipsar du om ett event eller svarar att du kommer får du ett
                slumpat id som svaret eller tipset knyts till, utan namn och e-post. Skickar du
                feedback eller en felrapport sparar vi texten, vilken webbläsare du använder och de
                kontaktuppgifter du själv fyller i. Servrarna som levererar sidan och kartbilderna
                får din IP-adress, som all trafik på nätet.</>
            ),
        },
        {
            title: 'Din plats',
            body: (
                <>Kartan frågar inte om din plats när du öppnar den. Frågan kommer först när du
                går vidare till kartan utan att ha valt en stad, och du kan alltid välja en stad i
                stället eller svara nej. Säger du ja används positionen i din webbläsare för att visa
                kartan där du är och avståndet till eventen. Koordinaterna skickas aldrig till
                våra servrar. Har du konto sparar vi bara namnet på närmaste ort (t.ex. ”Falun”)
                på kontot, så att utskick kan handla om din stad. Det ändrar du i profilen.</>
            ),
        },
        {
            title: 'Med konto',
            body: (
                <>Skapar du ett konto lagrar vi din e-postadress och ditt visningsnamn. Om du själv
                fyller i det sparar vi också ålder, kön, om du har barn, din ort och en profilbild.
                Därtill sparas det du gör inloggad: sparade event, svar på event, event, önskningar
                och bilder du lägger upp, meddelanden, vänner, blockerade användare, påminnelser och
                inbjudningar. Slår du på notiser sparas en teknisk adress till din enhet. Köper du
                något sparas köpet, men kortuppgifterna hanteras bara av Stripe. Event du skapar,
                meddelanden i eventens öppna chattar, bilder och svaren Kommer och Intresserad visas
                publikt med ditt visningsnamn och din profilbild. Dina vänner ser dessutom en lista
                över event du svarat på, om du inte stänger av det i profilen.</>
            ),
        },
        {
            title: 'Varför vi får använda uppgifterna',
            body: (
                <>Kontot, det du gör med det och dina köp: för att uppfylla avtalet med dig, alltså
                användarvillkoren. Statistik med kakor, din plats och notiser: ditt samtycke, som du
                kan ta tillbaka när som helst. Ålder, kön och barn: ditt samtycke, du lämnar dem
                frivilligt för att vi ska förstå vilka som använder VADKUL. Moderering, kraschrapporter,
                felrapporter och skydd mot missbruk: vårt berättigade intresse av en säker och
                fungerande tjänst. Uppgifter om arrangörer i publika event och kontakt med
                arrangörer: vårt berättigade intresse av att visa vad som händer. Kvitton: skyldigheter
                enligt bokföringslagen, när den gäller.</>
            ),
        },
        {
            title: 'Vilka som behandlar uppgifterna åt oss',
            body: (
                <>Google (Firebase: konton, databas, bilder, notiser, kraschrapporter och drift, samt
                Google Analytics om du sagt ja), Hotjar (om du sagt ja), Stripe (betalningar) och Zoho
                (mejl). Kartbilderna hämtas från CARTO, OpenFreeMap och OpenStreetMap, som då ser din
                IP-adress. Vi säljer inte personuppgifter.</>
            ),
        },
        {
            title: 'Var datan lagras',
            body: (
                <>Databasen med kontodata ligger i Google Firebase i EU (europe-north2, norra Europa).
                Inloggning, notiser, kraschrapporter och statistik är globala tjänster hos Google,
                och även andra leverantörer kan behandla uppgifter utanför EU. Då skyddas de av EU:s
                standardavtalsklausuler eller av att mottagaren är ansluten till EU:s och USA:s
                dataskyddsramverk.</>
            ),
        },
        {
            title: 'Hur länge vi sparar',
            body: (
                <>Kontot och det du gjort med det sparas tills du raderar kontot. Kraschrapporter
                raderas efter 90 dagar. Kvitton sparas i sju år när bokföringslagen kräver det. Anmält
                innehåll sparas så länge det behövs för modereringen. Ditt val om kakor gäller i ett
                år, sedan frågar vi igen.</>
            ),
        },
        {
            title: 'Kraschrapporter i mobilappen',
            body: (
                <>Kraschar mobilappen skickas en rapport till Firebase Crashlytics (Google) så
                att vi kan hitta och laga felet. Rapporten innehåller tekniska uppgifter:
                enhetsmodell, operativsystemsversion, appversion och vad som hände i koden vid
                kraschen - aldrig innehållet i det du skrivit. Är du inloggad följer ditt
                konto-id med så att vi kan koppla ihop rapporter från samma konto; utan konto är
                rapporten anonym. Crashlytics är en global tjänst, så kraschdatan lagras inte
                enbart i EU, och Google raderar den efter 90 dagar. Webbplatsen skickar inga
                kraschrapporter.</>
            ),
        },
        {
            id: 'kakor',
            title: 'Analys och kakor',
            body: (
                <>På vadkul.se använder vi Google Analytics och Hotjar för att förstå hur sajten
                används (t.ex. vilka funktioner som används och var det skaver). De sätter kakor och
                laddas bara om du sagt ja. Säger du nej fungerar allt ändå. Du ändrar ditt val här,
                när du vill. Det som sajten behöver för att fungera, som inloggningen, ditt tema och
                dina sparade event, ligger i webbläsaren utan att vi frågar. Vi räknar också antalet
                besök och öppnade event, utan att spara vem som gjorde vad. Mobilappen använder
                Google Analytics för Firebase om du sagt ja där, och du ändrar det i appens
                inställningar: vilka skärmar och funktioner som används, knutet till ett
                slumpat app-id, inte till ditt namn eller din e-post.
                <SamtyckeVal /></>
            ),
        },
        {
            id: 'rattigheter',
            title: 'Dina rättigheter',
            body: (
                <>Du har rätt att få veta vilka uppgifter vi har om dig och få en kopia, att få fel
                rättade, att få uppgifter raderade, att begränsa eller invända mot hur de används, att
                få ut dem i ett format du kan ta med dig och att ta tillbaka ett samtycke. Mycket gör
                du själv i profilen. Annars mejlar du{' '}
                <a href="mailto:hej@vadkul.se" className="underline hover:text-slate-900 transition-colors">
                    hej@vadkul.se
                </a>{' '}
                så får du svar inom en månad. Är du inte nöjd kan du klaga hos{' '}
                <a href="https://www.imy.se" target="_blank" rel="noopener" className="underline hover:text-slate-900 transition-colors">
                    Integritetsskyddsmyndigheten (IMY)
                </a>.</>
            ),
        },
        {
            // Google Play kräver en webbadress där man kan begära kontoradering
            // (Data safety → Dataradering): https://vadkul.se/integritet#radera-konto
            id: 'radera-konto',
            title: 'Radera ditt konto',
            body: (
                <>Du raderar kontot själv, i appen och på vadkul.se: öppna profilen och välj Radera
                konto. Kontot och profilen tas bort direkt, och det går inte att ångra. Därefter
                raderas dina event, bilder, meddelanden, svar, vänner och notisinställningar
                automatiskt. Tips om andras event ligger kvar utan koppling till dig. Kvitton och anmält
                innehåll sparas enligt ”Hur länge vi sparar”. Har du en betald skylt säger du upp den
                innan du raderar kontot. Kommer
                du inte åt appen kan du i stället mejla{' '}
                <a href="mailto:hej@vadkul.se" className="underline hover:text-slate-900 transition-colors">
                    hej@vadkul.se
                </a>{' '}
                från kontots e-postadress, så raderar vi kontot åt dig inom 30 dagar. Kraschrapporter
                rensas automatiskt efter 90 dagar.</>
            ),
        },
        {
            title: 'Eventdata och arrangörer',
            body: (
                <>Eventen på kartan är publik information: titel, tid, plats, beskrivning, bild och
                arrangör, hämtade från arrangörernas webbplatser, biljettplattformar, sociala medier och
                kalendrar. Där kan namn på personer förekomma, t.ex. en artist eller föreläsare. Vi
                sparar också kontaktuppgifter till arrangörer och kommuner som de själva lagt ut, för
                att kunna höra av oss. Är något fel, eller vill du som arrangör att ett event tas bort,
                använd ”Rapportera event” längst ner på eventkortet eller mejla. Detsamma gäller om du
                vill att uppgifter om dig ska bort.</>
            ),
        },
        {
            title: 'Kontakt',
            body: (
                <>Mejla{' '}
                <a href="mailto:hej@vadkul.se" className="underline hover:text-slate-900 transition-colors">
                    hej@vadkul.se
                </a>{' '}
                eller använd feedbackfunktionen i appen.</>
            ),
        },
    ];

    return (
        <main className="min-h-screen bg-slate-50 text-slate-800">
            <div className="max-w-2xl mx-auto px-5 py-10">
                <Link
                    href="/"
                    className="inline-flex items-center gap-1.5 text-sm font-black text-[#006AA7] hover:text-[#005590] transition-colors"
                >
                    ← Tillbaka till kartan
                </Link>

                <h1 className="mt-5 text-3xl font-black text-[#006AA7] tracking-tight">Integritet på VADKUL</h1>
                <p className="mt-1 text-xs font-bold text-slate-400">Senast uppdaterad 24 december 2026</p>

                <div className="mt-8 flex flex-col gap-7">
                    {sections.map(s => (
                        <section key={s.title} id={s.id}>
                            <h2 className="text-base font-black text-slate-900 mb-1.5">{s.title}</h2>
                            <p className="text-sm leading-relaxed text-slate-600 font-medium">{s.body}</p>
                        </section>
                    ))}
                </div>

                <div className="mt-10 pt-6 border-t border-slate-200">
                    <Link
                        href="/"
                        className="inline-flex items-center justify-center px-6 py-3 rounded-2xl bg-[#006AA7] hover:bg-[#005590] text-white font-black text-sm shadow-lg transition-colors"
                    >
                        Utforska kartan
                    </Link>
                </div>
            </div>
        </main>
    );
}
