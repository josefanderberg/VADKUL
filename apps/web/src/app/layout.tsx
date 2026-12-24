import { safeJsonLd } from '@/utils/jsonLd';
import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';
import { Fredoka } from 'next/font/google';
import './globals.css';
import { Providers } from '@/components/Providers';
import SamtyckeRuta from '@/components/analytics/SamtyckeRuta';
import Hotjar from '@/components/analytics/Hotjar';
import FirebaseAnalytics from '@/components/analytics/FirebaseAnalytics';
import SiteVisitBeacon from '@/components/analytics/SiteVisitBeacon';
import { roundedEventTotal } from './(v1)/evenemang/cityData';
import { APP_STORE_ID } from '@/utils/installPrompt';

// Rundad, vänlig display-font för moln-texten och andra "lockande" inslag.
// Variabel font så vi får alla vikter (300–700) i en fil.
const fredoka = Fredoka({
    subsets: ['latin'],
    weight: ['400', '500', '600', '700'],
    display: 'swap',
    variable: '--font-fredoka',
});

// "Över X evenemang" räknas ur eventdatat vid build (nedåtavrundat till
// 5 000-tal — alltid sant) i stället för att hårdkodas: "Över 20 000" hann
// bli 44 000+ i verkligheten innan någon märkte det. Den dagliga auto-
// deployen håller siffran ikapp av sig själv framöver.
const overClaim = (n: number) => `Över ${n.toLocaleString('sv-SE')} evenemang i hela Sverige på en karta`;

export async function generateMetadata(): Promise<Metadata> {
    const claim = overClaim(await roundedEventTotal());
    return {
        metadataBase: new URL('https://vadkul.se'),
        title: {
            default: 'VADKUL – Hitta events och saker att göra nära dig',
            template: '%s – VADKUL',
        },
        description:
            `${claim} – konserter, marknader, sport och saker att göra med barn. Se vad som händer nära dig idag. Gratis.`,
        applicationName: 'VADKUL',
        // Delnings-länkar (?event=...) pekar alla på kartan — self-canonical håller
        // ihop dem i Googles index. /integritet sätter sin egen canonical.
        alternates: { canonical: '/' },
        openGraph: {
            type: 'website',
            locale: 'sv_SE',
            url: '/',
            siteName: 'VADKUL',
            title: 'VADKUL – Hitta events och saker att göra nära dig',
            description:
                `${claim}. Se vad som händer nära dig idag – gratis.`,
        },
        twitter: {
            card: 'summary_large_image',
            title: 'VADKUL – Hitta events och saker att göra nära dig',
            description:
                `${claim}. Se vad som händer nära dig idag – gratis.`,
        },
        // fb:app_id är frivilligt (Sharing Debugger varnar ändå) — ger Facebook-
        // appen Insights för delningar. Sätts via NEXT_PUBLIC_FB_APP_ID i .env/WEB_ENV.
        ...(process.env.NEXT_PUBLIC_FB_APP_ID ? { other: { 'fb:app_id': process.env.NEXT_PUBLIC_FB_APP_ID } } : {}),
        manifest: '/manifest.json',
        // Smart App Banner: Safari på iPhone visar sin egen Hämta/Öppna-rad
        // överst, redan vid första besöket (vår egen butiksbanner kommer först
        // vid andra). Bara Safari - Chrome på iOS och FB/IG-webbvyerna har
        // InstallPrompt. /villkor och /integritet stänger av raden (appen
        // öppnar dem själv).
        ...(APP_STORE_ID ? { itunes: { appId: APP_STORE_ID } } : {}),
        appleWebApp: {
            capable: true,
            statusBarStyle: 'black-translucent',
            title: 'VADKUL',
        },
        other: {
            'mobile-web-app-capable': 'yes',
        },
    };
}

// Strukturerad data (schema.org) — hjälper Google förstå vad VADKUL är och visa
// varumärket rätt i sökresultat. Event-markup per event hör hemma på kommande
// stads-/kategorisidor; på sajtnivå räcker WebSite + Organization.
const buildJsonLd = (total: number) => ({
    '@context': 'https://schema.org',
    '@graph': [
        {
            '@type': 'WebSite',
            '@id': 'https://vadkul.se/#website',
            url: 'https://vadkul.se',
            name: 'VADKUL',
            description:
                `${overClaim(total)} – se vad som händer nära dig idag.`,
            inLanguage: 'sv',
            publisher: { '@id': 'https://vadkul.se/#organization' },
        },
        {
            '@type': 'Organization',
            '@id': 'https://vadkul.se/#organization',
            name: 'VADKUL',
            url: 'https://vadkul.se',
            // Blå plattan sedan 1/9 — Organization-loggan kan dyka upp i
            // sökresultat och vit-på-transparent försvinner där (samma skäl
            // som favicon-bytet 30/8).
            logo: 'https://vadkul.se/pwa-icon-bla-512.png',
        },
    ],
});

// Temat sätts FÖRE första målningen. ThemeProvider (context/ThemeContext) gör
// samma sak, men först i en effekt efter hydreringen — och /evenemang-sidorna
// är statiskt genererade, så den som kör mörkt läge hann se en vit blink innan
// klassen kom på plats. Samma villkor som providern: ett sparat val vinner,
// annars webbläsarens/OS:ets prefers-color-scheme. Inline och synkront i <head>
// (därför suppressHydrationWarning på <html> — klassen finns inte i SSR-HTML:en).
const THEME_BOOT = `(function(){try{
var t=localStorage.theme;
if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches))
document.documentElement.classList.add('dark');
}catch(e){}})();`;

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    maximumScale: 1,
};

export default async function RootLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const jsonLd = buildJsonLd(await roundedEventTotal());
    return (
        <html lang="sv" suppressHydrationWarning className={fredoka.variable}>
            <head>
                <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
                {/* ALLA favicons på blå platta (#006AA7) sedan 30/8 — vitt moln på
                    transparent syns inte i sökresultatens vita cirkel. 7/9: -helbla
                    ersatte -bla: den rundade plattan hade genomskinliga hörn och
                    förminskat moln, vilket blev "fyrkant i cirkel" när Google beskar —
                    blått ska gå ända ut i kanterna (Google/iOS rundar själva) och
                    molnet ha samma storlek som gamla favicon.png. Nytt filnamn i
                    stället för överskrivning: favicons cachas hårt. Ordningen är
                    medveten: Safari väljer sist deklarerade ikonen, Chrome går på sizes. */}
                <link rel="icon" type="image/png" sizes="192x192" href="/favicon-192-helbla.png" />
                <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32-helbla.png" />
                <link rel="apple-touch-icon" href="/favicon-192-helbla.png" />
                <meta name="theme-color" content="#38bdf8" />
                {/* Impact kräver value-attributet (inte content) — spread eftersom Reacts typer saknar value på meta */}
                <meta name="impact-site-verification" {...({ value: 'dfee543c-aa2e-4d41-8f1e-0496d288b344' } as Record<string, string>)} />
            </head>
            <body>
                <script
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
                />
                <Providers>
                    {children}
                    <SamtyckeRuta />
                    <Hotjar />
                    <SiteVisitBeacon />
                    {/* useSearchParams() i FirebaseAnalytics kräver en Suspense-gräns —
                        annars kan sidor tvingas ur statisk rendering. */}
                    <Suspense fallback={null}>
                        <FirebaseAnalytics />
                    </Suspense>
                </Providers>
            </body>
        </html>
    );
}
