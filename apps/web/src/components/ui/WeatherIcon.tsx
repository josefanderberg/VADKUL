/**
 * Vädret som linjeikon (#439) - ersätter kontraktets väderemoji där vädret
 * ritas. Nyckeln väljs i utils/weatherIcon (testad). Solen är gul (flaggans
 * gula), resten följer textens färg.
 */
import { Cloud, CloudLightning, CloudRain, CloudSnow, CloudSun, CloudSunRain, Moon, Snowflake, Sun, Thermometer, type LucideIcon } from 'lucide-react';
import { weatherIconKey, type WeatherIconKey } from '@/utils/weatherIcon';

const ICONS: Record<WeatherIconKey, LucideIcon> = {
    'sun': Sun,
    'moon': Moon,
    'cloud-sun': CloudSun,
    'cloud': Cloud,
    'cloud-sun-rain': CloudSunRain,
    'cloud-lightning': CloudLightning,
    'cloud-rain': CloudRain,
    'snowflake': Snowflake,
    'cloud-snow': CloudSnow,
    'thermometer': Thermometer,
};

export default function WeatherIcon({ emoji, size = 15, className }: { emoji: string | null | undefined; size?: number; className?: string }) {
    const key = weatherIconKey(emoji);
    const Icon = ICONS[key];
    return (
        <Icon
            size={size}
            strokeWidth={2.4}
            aria-hidden="true"
            className={className}
            style={key === 'sun' ? { color: '#FECC02' } : undefined}
        />
    );
}
