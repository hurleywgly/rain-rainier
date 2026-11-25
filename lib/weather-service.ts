import type {
  WeatherData,
  WeatherParameters,
  VisibilityResult,
  CloudLayer,
  METARCloud,
  NWSObservation,
  METARResponse,
  WeatherFetchResult,
  DataStatus,
  WeatherState
} from '../types/weather';

// Configuration
const NWS_STATIONS_URL = "https://api.weather.gov/stations/KSEA/observations/latest";
const AVIATION_METAR_URL = "https://aviationweather.gov/api/data/metar?ids=KSEA&format=json";
const NWS_CONTACT_EMAIL = process.env.NWS_CONTACT_EMAIL || "contact@example.com";
const FETCH_TIMEOUT_MS = 5000; // 5 second timeout per upstream request
const MEMORY_CACHE_TTL_MS = 60 * 1000; // 1 minute in-memory cache (matches route revalidate)

let cachedWeather: { data: WeatherData; expiresAt: number } | null = null;
let inFlightWeather: Promise<WeatherData> | null = null;

// ============================================================================
// UTILITIES
// ============================================================================

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function celsiusToFahrenheit(celsius: number): number {
  return (celsius * 9) / 5 + 32;
}

export function parseMETARVisibility(visib: string | number | null | undefined): number | null {
  if (isFiniteNumber(visib)) {
    return visib >= 0 ? visib : null;
  }

  if (typeof visib !== 'string') {
    return null;
  }

  const cleaned = visib.trim().replace(/^M/i, '').replace(/\+$/, '').replace(/SM$/i, '').trim();
  if (!cleaned) {
    return null;
  }

  // Mixed fraction e.g. "1 1/2"
  const mixedMatch = cleaned.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixedMatch) {
    const whole = Number(mixedMatch[1]);
    const num = Number(mixedMatch[2]);
    const den = Number(mixedMatch[3]);
    return den > 0 ? whole + num / den : null;
  }

  // Simple fraction e.g. "1/2"
  const fracMatch = cleaned.match(/^(\d+)\/(\d+)$/);
  if (fracMatch) {
    const num = Number(fracMatch[1]);
    const den = Number(fracMatch[2]);
    return den > 0 ? num / den : null;
  }

  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

const METAR_PRECIP_CODES = ['RA', 'SN', 'DZ', 'SH', 'PL', 'GR', 'GS', 'SG'];

function detectMETARPrecipitation(wxString: string): boolean {
  const upper = wxString.toUpperCase();
  return METAR_PRECIP_CODES.some(code => upper.includes(code));
}

function isSnowWeatherDescription(description: string | null): boolean {
  if (!description) return false;
  if (description.toLowerCase().includes('snow')) return true;
  return /(?:^|[\s+-])(?:vc|mi|pr|bc|dr|bl|sh|ts|fz)?(?:sn|sg)/i.test(description);
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit & { next?: { revalidate: number } },
  timeout: number = FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    return response;
  } finally {
    clearTimeout(timeoutId);
  }
}

// ============================================================================
// MAIN FUNCTION
// ============================================================================

export async function getWeatherData(): Promise<WeatherData> {
  const now = Date.now();
  if (cachedWeather && now < cachedWeather.expiresAt) {
    return cachedWeather.data;
  }

  if (inFlightWeather) {
    return inFlightWeather;
  }

  inFlightWeather = (async (): Promise<WeatherData> => {
    const dataStatus: DataStatus = 'fresh';

    try {
      // Step 1: Fetch weather data from NWS and METAR in parallel
      const weatherData = await fetchWeatherData();

      // Check if we got any data
      const hasData = weatherData.nws_observation !== null || weatherData.metar !== null;
      if (!hasData) {
        return {
          state: 'DRY',
          temperature: null,
          feelsLike: null,
          precipitationChance: null,
          visibility: null,
          timestamp: new Date().toISOString(),
          dataStatus: 'error',
        };
      }

      // Step 2: Extract parameters
      const params = extractParameters(weatherData);

      // Step 3: Determine weather state
      const state = determineWeatherState(params);

      // Step 4: Return formatted data (preserve null for missing readings rather than coercing to 0)
      const result: WeatherData = {
        state,
        temperature: params.temperature,
        feelsLike: params.feelsLike,
        precipitationChance: params.hasPrecipitation ? 100 : 0,
        visibility: params.visibilityMiles,
        timestamp: new Date().toISOString(),
        dataStatus,
      };

      cachedWeather = {
        data: result,
        expiresAt: Date.now() + MEMORY_CACHE_TTL_MS,
      };

      return result;
    } catch (error) {
      console.error('Error fetching weather data:', error);
      // Return fallback data with error status and explicit null readings
      return {
        state: 'DRY',
        temperature: null,
        feelsLike: null,
        precipitationChance: null,
        visibility: null,
        timestamp: new Date().toISOString(),
        dataStatus: 'error',
      };
    } finally {
      inFlightWeather = null;
    }
  })();

  return inFlightWeather;
}

// ============================================================================
// DATA FETCHING
// ============================================================================

async function fetchWeatherData(): Promise<WeatherFetchResult> {
  const fetchNws = async (): Promise<NWSObservation | null> => {
    try {
      const response = await fetchWithTimeout(NWS_STATIONS_URL, {
        headers: {
          'User-Agent': `RainOrRainier/1.0 (${NWS_CONTACT_EMAIL})`,
        },
        next: { revalidate: 60 },
      });
      if (response.ok) {
        return (await response.json()) as NWSObservation;
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        console.error('NWS API timeout');
      } else {
        console.error('NWS API error:', error);
      }
    }
    return null;
  };

  const fetchMetar = async (): Promise<METARResponse[] | null> => {
    try {
      const response = await fetchWithTimeout(AVIATION_METAR_URL, {
        next: { revalidate: 60 },
      });
      if (response.ok) {
        return (await response.json()) as METARResponse[];
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        console.error('METAR API timeout');
      } else {
        console.error('METAR API error:', error);
      }
    }
    return null;
  };

  const [nws_observation, metar] = await Promise.all([fetchNws(), fetchMetar()]);

  return {
    nws_observation,
    metar,
    timestamp: new Date().toISOString(),
  };
}

// ============================================================================
// PARAMETER EXTRACTION
// ============================================================================

export function extractParameters(weatherData: WeatherFetchResult): WeatherParameters {
  const params: WeatherParameters = {
    visibilityMiles: null,
    cloudCeilingFt: null,
    cloudCoverPct: null,
    hasPrecipitation: false,
    humidityPct: null,
    weatherDescription: null,
    temperature: null,
    feelsLike: null,
  };

  // Extract from NWS observation
  if (weatherData.nws_observation?.properties) {
    const nws = weatherData.nws_observation.properties;

    // Visibility (convert meters to miles; preserve valid 0 values)
    if (isFiniteNumber(nws.visibility?.value) && nws.visibility.value >= 0) {
      params.visibilityMiles = nws.visibility.value / 1609.34;
    }

    // Temperature and feels like kept paired from NWS (primary source for apparent temp)
    if (isFiniteNumber(nws.temperature?.value)) {
      params.temperature = celsiusToFahrenheit(nws.temperature.value);

      if (isFiniteNumber(nws.windChill?.value)) {
        params.feelsLike = celsiusToFahrenheit(nws.windChill.value);
      } else if (isFiniteNumber(nws.heatIndex?.value)) {
        params.feelsLike = celsiusToFahrenheit(nws.heatIndex.value);
      } else {
        params.feelsLike = params.temperature;
      }
    }

    // Cloud layers
    if (Array.isArray(nws.cloudLayers)) {
      params.cloudCeilingFt = findCloudCeiling(nws.cloudLayers);
      params.cloudCoverPct = calculateCloudCover(nws.cloudLayers);
    }

    // Precipitation
    if (nws.textDescription) {
      params.hasPrecipitation = detectPrecipitation(nws.textDescription);
      params.weatherDescription = nws.textDescription;
    }

    // Humidity
    if (isFiniteNumber(nws.relativeHumidity?.value)) {
      params.humidityPct = nws.relativeHumidity.value;
    }
  }

  // Extract from METAR (override aviation visibility/clouds; fallback only for paired temp/feelsLike)
  if (weatherData.metar && Array.isArray(weatherData.metar) && weatherData.metar.length > 0) {
    const metar = weatherData.metar[0];

    // Visibility (statute miles; handles numbers, "10+", fractions, and 0)
    const metarVisib = parseMETARVisibility(metar.visib);
    if (metarVisib !== null) {
      params.visibilityMiles = metarVisib;
    }

    // Fallback to METAR temperature only if NWS temperature was unavailable,
    // keeping temperature and feelsLike sourced from the same observation
    if (params.temperature === null && isFiniteNumber(metar.temp)) {
      params.temperature = celsiusToFahrenheit(metar.temp);
      params.feelsLike = params.temperature;
    }

    // Cloud ceiling
    if (Array.isArray(metar.clouds)) {
      params.cloudCeilingFt = parseMETARCeiling(metar.clouds);
      params.cloudCoverPct = parseMETARCloudCover(metar.clouds);
    }

    // Precipitation (do not let non-precip wxString like "BR"/"FG" clear NWS rain)
    if (metar.wxString && detectMETARPrecipitation(metar.wxString)) {
      params.hasPrecipitation = true;
      if (!params.weatherDescription) {
        params.weatherDescription = metar.wxString;
      }
    }

    // Humidity
    if (isFiniteNumber(metar.relh)) {
      params.humidityPct = metar.relh;
    }
  }

  return params;
}

export function findCloudCeiling(cloudLayers: CloudLayer[]): number | null {
  let ceilingFt: number | null = null;

  for (const layer of cloudLayers) {
    const amount = layer.amount || '';
    const rawBase = layer.base?.value;

    // BKN = broken (5/8 to 7/8), OVC = overcast (8/8)
    if (isFiniteNumber(rawBase) && (amount === 'BKN' || amount === 'OVC')) {
      // NWS base.value is meters AGL unless unitCode specifies feet
      const unitCode = layer.base?.unitCode?.toLowerCase() ?? '';
      const baseFt =
        unitCode.includes('ft') || unitCode.includes('foot')
          ? rawBase
          : rawBase * 3.28084;

      if (ceilingFt === null || baseFt < ceilingFt) {
        ceilingFt = baseFt;
      }
    }
  }

  return ceilingFt;
}

export function calculateCloudCover(cloudLayers: CloudLayer[]): number | null {
  const coverageMap: Record<string, number> = {
    'FEW': 12.5,
    'SCT': 37.5,
    'BKN': 75.0,
    'OVC': 100.0,
  };

  let maxCover = 0;
  for (const layer of cloudLayers) {
    const amount = layer.amount || '';
    const cover = coverageMap[amount] || 0;
    if (cover > maxCover) {
      maxCover = cover;
    }
  }

  return maxCover;
}

export function parseMETARCeiling(clouds: METARCloud[]): number | null {
  let ceilingFt: number | null = null;

  for (const cloud of clouds) {
    const cover = cloud.cover || '';
    if ((cover === 'BKN' || cover === 'OVC') && isFiniteNumber(cloud.base)) {
      const baseFt = cloud.base * 100; // Base is in hundreds of feet AGL
      if (ceilingFt === null || baseFt < ceilingFt) {
        ceilingFt = baseFt;
      }
    }
  }

  return ceilingFt;
}

export function parseMETARCloudCover(clouds: METARCloud[]): number | null {
  if (!clouds || clouds.length === 0) return 0;

  const coverageMap: Record<string, number> = {
    'FEW': 12.5,
    'SCT': 37.5,
    'BKN': 75.0,
    'OVC': 100.0,
  };

  let maxCover = 0;
  for (const cloud of clouds) {
    const cover = (cloud.cover && coverageMap[cloud.cover]) || 0;
    maxCover = Math.max(maxCover, cover);
  }

  return maxCover;
}

function detectPrecipitation(description: string): boolean {
  const precipKeywords = ['rain', 'snow', 'drizzle', 'showers', 'sleet', 'hail'];
  return precipKeywords.some(keyword => description.toLowerCase().includes(keyword));
}

// ============================================================================
// MOUNT RAINIER VISIBILITY LOGIC
// Tuned production thresholds from PR #2 (origin/main), derived from
// Documents/parameter_thresholds.csv & Documents/mount_rainier_visibility_implementation.txt
// ============================================================================

export const VISIBILITY_THRESHOLDS = {
  visibilityMiles: { criticalMin: 10, optimalMin: 10 },
  cloudCeilingFt: { criticalMin: 12000, optimalMin: 14000 },
  cloudCoverPct: { criticalMax: 75, optimalMax: 25 },
  humidityPct: { optimalLt: 70, moderateLt: 85 },
  minConfidenceScore: 70,
} as const;

export const VISIBILITY_WEIGHTS = {
  visibility: 0.35,
  ceiling: 0.30,
  cloudCover: 0.20,
  precipitation: 0.10,
  humidity: 0.05,
} as const;

export function evaluateRainierVisibility(params: WeatherParameters): VisibilityResult {
  // Decision tree evaluation
  const treeResult = decisionTreeEvaluation(params);

  // Scoring evaluation
  const scoreResult = scoringEvaluation(params);

  // Combine both: visible only if tree passes AND score >= minConfidenceScore
  return {
    isVisible:
      treeResult.isVisible &&
      scoreResult.score >= VISIBILITY_THRESHOLDS.minConfidenceScore,
    confidence: scoreResult.score,
    visibilityStatus: getStatusText(scoreResult.score),
    parameters: params,
    timestamp: new Date().toISOString(),
  };
}

export function decisionTreeEvaluation(params: WeatherParameters): { isVisible: boolean; reason: string } {
  const { visibilityMiles, cloudCeilingFt, hasPrecipitation, cloudCoverPct } = params;

  // Check horizontal visibility (PR #2 tuned: >= 10 miles)
  if (
    visibilityMiles === null ||
    visibilityMiles < VISIBILITY_THRESHOLDS.visibilityMiles.criticalMin
  ) {
    return {
      isVisible: false,
      reason: `Insufficient horizontal visibility (${visibilityMiles} mi < ${VISIBILITY_THRESHOLDS.visibilityMiles.criticalMin} mi required)`,
    };
  }

  // Check for precipitation (critical: None)
  if (hasPrecipitation) {
    return {
      isVisible: false,
      reason: 'Active precipitation obscuring view',
    };
  }

  // Check cloud ceiling (PR #2 tuned: >= 12,000 ft AGL or clear)
  if (
    cloudCeilingFt !== null &&
    cloudCeilingFt < VISIBILITY_THRESHOLDS.cloudCeilingFt.criticalMin
  ) {
    return {
      isVisible: false,
      reason: `Cloud ceiling too low (${cloudCeilingFt.toFixed(0)} ft < 12,000 ft required)`,
    };
  }

  // Check cloud cover (PR #2 tuned: <= 75%)
  if (
    cloudCoverPct !== null &&
    cloudCoverPct > VISIBILITY_THRESHOLDS.cloudCoverPct.criticalMax
  ) {
    return {
      isVisible: false,
      reason: `Heavy cloud cover (${cloudCoverPct.toFixed(0)}% > ${VISIBILITY_THRESHOLDS.cloudCoverPct.criticalMax}%)`,
    };
  }

  return {
    isVisible: true,
    reason: 'All visibility conditions met',
  };
}

export function scoringEvaluation(params: WeatherParameters): { score: number; breakdown: Record<string, number> } {
  const scores = {
    visibility: scoreVisibility(params.visibilityMiles),
    ceiling: scoreCeiling(params.cloudCeilingFt),
    cloudCover: scoreCloudCover(params.cloudCoverPct),
    precipitation: scorePrecipitation(params.hasPrecipitation),
    humidity: scoreHumidity(params.humidityPct),
  };

  const totalScore = (
    Object.keys(VISIBILITY_WEIGHTS) as Array<keyof typeof VISIBILITY_WEIGHTS>
  ).reduce((sum, key) => {
    return sum + scores[key] * VISIBILITY_WEIGHTS[key];
  }, 0);

  return {
    score: Math.round(totalScore),
    breakdown: scores,
  };
}

// Scoring functions (PR #2 tuned production thresholds)
export function scoreVisibility(visibilityMiles: number | null): number {
  if (visibilityMiles === null) return 50;
  if (visibilityMiles >= VISIBILITY_THRESHOLDS.visibilityMiles.optimalMin) return 100;
  if (visibilityMiles >= 8) return 70;
  if (visibilityMiles >= 5) return 50;
  if (visibilityMiles >= 3) return 20;
  return 0;
}

export function scoreCeiling(ceilingFt: number | null): number {
  if (ceilingFt === null) return 100; // No ceiling = clear
  if (ceilingFt >= VISIBILITY_THRESHOLDS.cloudCeilingFt.optimalMin) return 100;
  if (ceilingFt >= 11500) return 70;
  if (ceilingFt >= 8000) return 40;
  if (ceilingFt >= 5000) return 20;
  return 0;
}

export function scoreCloudCover(cloudCoverPct: number | null): number {
  if (cloudCoverPct === null) return 50;
  if (cloudCoverPct <= VISIBILITY_THRESHOLDS.cloudCoverPct.optimalMax) return 100;
  if (cloudCoverPct <= 50) return 60;
  if (cloudCoverPct <= VISIBILITY_THRESHOLDS.cloudCoverPct.criticalMax) return 30;
  return 0;
}

export function scorePrecipitation(hasPrecipitation: boolean): number {
  return hasPrecipitation ? 0 : 100;
}

export function scoreHumidity(humidityPct: number | null): number {
  if (humidityPct === null) return 50;
  if (humidityPct < VISIBILITY_THRESHOLDS.humidityPct.optimalLt) return 100;
  if (humidityPct < VISIBILITY_THRESHOLDS.humidityPct.moderateLt) return 50;
  return 0;
}

function getStatusText(score: number): string {
  if (score >= 80) return "Likely Visible";
  if (score >= 60) return "Possibly Visible";
  if (score >= 40) return "Unlikely Visible";
  return "Not Visible";
}

// ============================================================================
// WEATHER STATE DETERMINATION
// ============================================================================

export function determineWeatherState(params: WeatherParameters): WeatherState {
  // Priority 1 & 2: Active precipitation
  if (params.hasPrecipitation) {
    if (params.temperature !== null) {
      // Priority 1: Snowing (precipitation + temp <= 32°F)
      if (params.temperature <= 32) {
        return 'SNOWING';
      }
      // Priority 2: Raining (precipitation + temp > 32°F)
      return 'RAINING';
    }

    // Active precipitation with missing temperature: infer snow from description/code, else rain
    return isSnowWeatherDescription(params.weatherDescription) ? 'SNOWING' : 'RAINING';
  }

  // Priority 3: Rainier Out (no precipitation + high visibility score)
  const visibilityResult = evaluateRainierVisibility(params);
  if (visibilityResult.isVisible) {
    return 'RAINIER_OUT';
  }

  // Priority 4: Dry/Overcast (default)
  return 'DRY';
}
