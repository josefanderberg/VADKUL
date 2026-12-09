/**
 * VÄDRET SOM EGEN IKON i stället för emoji (#439, Josef 9/12 2026: "jag vill
 * inte ha några emoji ikoner kvar någonstans, på varken webb eller app").
 * Kontraktets smhiWeather ger fortfarande en emoji per SMHI-symbol (appen och
 * cachen bär den); här översätts den till en nyckel som components/ui/
 * WeatherIcon ritar som lucide-linjeikon. Ren logik, testad.
 */
export type WeatherIconKey =
    | 'sun' | 'moon' | 'cloud-sun' | 'cloud' | 'cloud-sun-rain'
    | 'cloud-lightning' | 'cloud-rain' | 'snowflake' | 'cloud-snow' | 'thermometer';

const BY_EMOJI: Record<string, WeatherIconKey> = {
    '☀': 'sun',
    '🌙': 'moon',
    '🌤': 'cloud-sun',
    '⛅': 'cloud-sun',
    '🌥': 'cloud',
    '☁': 'cloud',
    '🌦': 'cloud-sun-rain',
    '⛈': 'cloud-lightning',
    '🌧': 'cloud-rain',
    '❄': 'snowflake',
    '🌨': 'cloud-snow',
    '🌡': 'thermometer',
};

/** Ikonnyckeln för kontraktets väderemoji (variantväljaren ignoreras). Okänt = termometern. */
export function weatherIconKey(emoji: string | null | undefined): WeatherIconKey {
    return (emoji && BY_EMOJI[emoji.replace(/️/g, '')]) || 'thermometer';
}
