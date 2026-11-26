export const WEATHER_STATES = ['SNOWING', 'RAINING', 'RAINIER_OUT', 'DRY'] as const;

export type WeatherState = (typeof WEATHER_STATES)[number];

export type WeatherDisplayState = WeatherState | 'UNKNOWN';

export function isWeatherState(value: string): value is WeatherState {
  return (WEATHER_STATES as readonly string[]).includes(value);
}

export type DataStatus = 'fresh' | 'stale' | 'error';

export interface WeatherData {
  state: WeatherDisplayState | null;
  temperature: number | null;
  feelsLike: number | null;
  precipitationChance: number | null;
  visibility: number | null;
  timestamp: string;
  dataStatus: DataStatus;
}

export interface WeatherParameters {
  visibilityMiles: number | null;
  cloudCeilingFt: number | null;
  cloudCoverPct: number | null;
  hasPrecipitation: boolean | null;
  humidityPct: number | null;
  weatherDescription: string | null;
  temperature: number | null;
  feelsLike: number | null;
}

export interface VisibilityResult {
  isVisible: boolean;
  confidence: number;
  visibilityStatus: string;
  parameters: WeatherParameters;
  timestamp: string;
}

export interface CloudLayer {
  amount?: string;
  base?: {
    value: number | null;
    unitCode?: string;
  } | null;
}

export interface METARCloud {
  cover?: string;
  base?: number | null;
}

// NWS API response types
export interface NWSObservation {
  properties: {
    temperature: { value: number | null } | null;
    windChill: { value: number | null } | null;
    heatIndex: { value: number | null } | null;
    visibility: { value: number | null } | null;
    relativeHumidity: { value: number | null } | null;
    textDescription: string | null;
    cloudLayers: CloudLayer[] | null;
  };
}

// METAR API response types
export interface METARResponse {
  icaoId?: string | null;
  rawOb?: string | null;
  temp?: number | null;
  visib?: string | number | null;
  clouds?: METARCloud[] | null;
  wxString?: string | null;
  relh?: number | null;
}

// Internal type for fetched weather data
export interface WeatherFetchResult {
  nws_observation: NWSObservation | null;
  metar: METARResponse[] | null;
  timestamp: string;
}
