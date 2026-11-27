import type { RetrievedPassage } from '../types/knowledge';
import { fetchJson } from './http';
import { SOURCE_CATALOG } from './registry';
import type { KnowledgeAdapter } from './types';

interface GeocodingResponse {
  readonly results?: ReadonlyArray<{
    readonly name: string;
    readonly latitude: number;
    readonly longitude: number;
    readonly country?: string;
    readonly admin1?: string;
  }>;
}

interface ForecastResponse {
  readonly timezone?: string;
  readonly current?: {
    readonly temperature_2m?: number;
    readonly relative_humidity_2m?: number;
    readonly apparent_temperature?: number;
    readonly weather_code?: number;
    readonly wind_speed_10m?: number;
  };
  readonly daily?: {
    readonly time?: readonly string[];
    readonly temperature_2m_max?: readonly number[];
    readonly temperature_2m_min?: readonly number[];
    readonly precipitation_probability_max?: readonly number[];
    readonly weather_code?: readonly number[];
  };
}

const WMO_CODES: Readonly<Record<number, string>> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  71: 'Slight snow',
  73: 'Moderate snow',
  75: 'Heavy snow',
  80: 'Slight rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with hail',
};

export function extractWeatherLocation(rawQuery: string): string {
  const prepMatch =
    /\b(?:weather|forecast|temperature|climate|rain|snow|wind)\b[^a-zA-Z0-9]*\b(?:in|for|at|near)\s+([a-zA-Z\s,.-]+?)(?:\s+(?:today|tomorrow|now|this\s+week|currently))?[?!.]*$/i.exec(
      rawQuery,
    );
  if (prepMatch?.[1]) {
    return prepMatch[1].trim();
  }

  const stripped = rawQuery
    .replace(
      /\b(what\s+is\s+the|current|today|tomorrow|now|weather|forecast|temperature|humidity|wind|in|for|at)\b/gi,
      ' ',
    )
    .replace(/[?!.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return stripped;
}

export const openmeteoAdapter: KnowledgeAdapter = {
  metadata: SOURCE_CATALOG.openmeteo,
  async search(query, context) {
    const locationQuery = extractWeatherLocation(query);
    if (!locationQuery) return [];

    const geoParams = new URLSearchParams({
      name: locationQuery,
      count: '1',
      language: 'en',
      format: 'json',
    });

    const geo = await fetchJson<GeocodingResponse>(
      `https://geocoding-api.open-meteo.com/v1/search?${geoParams.toString()}`,
      { timeoutMs: context.timeoutMs, signal: context.signal },
    );

    const place = geo?.results?.[0];
    if (!place) return [];

    const forecastParams = new URLSearchParams({
      latitude: String(place.latitude),
      longitude: String(place.longitude),
      current:
        'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m',
      daily:
        'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code',
      timezone: 'auto',
      forecast_days: '3',
    });

    const forecast = await fetchJson<ForecastResponse>(
      `https://api.open-meteo.com/v1/forecast?${forecastParams.toString()}`,
      { timeoutMs: context.timeoutMs, signal: context.signal },
    );

    const current = forecast?.current;
    if (!current) return [];

    const placeLabel = [place.name, place.admin1, place.country].filter(Boolean).join(', ');
    const condition =
      typeof current.weather_code === 'number'
        ? (WMO_CODES[current.weather_code] ?? `Weather code ${current.weather_code}`)
        : 'Current conditions';

    const dailySummaries: string[] = [];
    const structuredOutlook: string[] = [];
    const dates = forecast?.daily?.time ?? [];
    for (let i = 0; i < Math.min(3, dates.length); i += 1) {
      const date = dates[i];
      const maxT = forecast?.daily?.temperature_2m_max?.[i];
      const minT = forecast?.daily?.temperature_2m_min?.[i];
      const rainProb = forecast?.daily?.precipitation_probability_max?.[i];
      const dayCode = forecast?.daily?.weather_code?.[i];
      const dayCond =
        typeof dayCode === 'number' ? (WMO_CODES[dayCode] ?? '') : '';
      if (date && maxT !== undefined && minT !== undefined) {
        const line = `${minT}–${maxT}°C${dayCond ? `, ${dayCond}` : ''}${rainProb !== undefined ? ` (${rainProb}% precip)` : ''}`;
        dailySummaries.push(`${date}: ${line}`);
        structuredOutlook.push(`${date} | ${line}`);
      }
    }

    const snippet = [
      `Current weather in ${placeLabel}: ${condition}, ${current.temperature_2m ?? '?'}°C`,
      current.apparent_temperature !== undefined
        ? `(feels like ${current.apparent_temperature}°C)`
        : '',
      current.relative_humidity_2m !== undefined
        ? `• Humidity: ${current.relative_humidity_2m}%`
        : '',
      current.wind_speed_10m !== undefined
        ? `• Wind: ${current.wind_speed_10m} km/h.`
        : '.',
      dailySummaries.length > 0 ? `3-day outlook: ${dailySummaries.join('; ')}.` : '',
    ]
      .filter(Boolean)
      .join(' ');

    const passage: RetrievedPassage = {
      id: `openmeteo:${place.latitude.toFixed(2)},${place.longitude.toFixed(2)}`,
      sourceId: 'openmeteo',
      sourceName: SOURCE_CATALOG.openmeteo.name,
      title: `Live Weather: ${placeLabel}`,
      snippet,
      url: `https://open-meteo.com/en/docs#latitude=${place.latitude}&longitude=${place.longitude}`,
      license: SOURCE_CATALOG.openmeteo.license,
      metadata: {
        temperatureC: current.temperature_2m ?? 0,
        humidityPct: current.relative_humidity_2m ?? 0,
        ...(structuredOutlook.length > 0
          ? { dailyOutlook: structuredOutlook.join('; ') }
          : {}),
      },
    };

    return [passage];
  },
};
