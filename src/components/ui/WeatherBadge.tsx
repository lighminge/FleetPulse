import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Sun,
} from 'lucide-react';
import type { WeatherIconType } from '../../types/fleet';

export function WeatherIcon({
  type,
  className = 'h-3.5 w-3.5',
}: {
  type: WeatherIconType;
  className?: string;
}) {
  switch (type) {
    case 'sunny':
      return <Sun className={`${className} text-amber-400`} aria-hidden="true" />;
    case 'partly_cloudy':
      return (
        <CloudSun className={`${className} text-amber-300`} aria-hidden="true" />
      );
    case 'cloudy':
      return (
        <Cloud className={`${className} text-slate-400`} aria-hidden="true" />
      );
    case 'fog':
      return (
        <CloudFog className={`${className} text-slate-400`} aria-hidden="true" />
      );
    case 'drizzle':
      return (
        <CloudDrizzle
          className={`${className} text-sky-400`}
          aria-hidden="true"
        />
      );
    case 'rain':
      return (
        <CloudRain className={`${className} text-blue-400`} aria-hidden="true" />
      );
    case 'thunderstorm':
      return (
        <CloudLightning
          className={`${className} text-indigo-400`}
          aria-hidden="true"
        />
      );
    default:
      return (
        <Cloud className={`${className} text-slate-400`} aria-hidden="true" />
      );
  }
}
