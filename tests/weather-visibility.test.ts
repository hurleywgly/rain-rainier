import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { WeatherFetchResult, WeatherParameters } from '../types/weather.ts';
import {
  VISIBILITY_THRESHOLDS,
  VISIBILITY_WEIGHTS,
  buildWeatherHttpResponse,
  clearWeatherCache,
  decisionTreeEvaluation,
  determineWeatherState,
  evaluateRainierVisibility,
  extractParameters,
  findCloudCeiling,
  getWeatherData,
  parseMETARCeiling,
  parseMETARVisibility,
  scoreCeiling,
  scoreCloudCover,
  scoreHumidity,
  scorePrecipitation,
  scoreVisibility,
  scoringEvaluation,
} from '../lib/weather-service.ts';
import {
  appendSceneTransition,
  pruneOutgoingScenes,
  shouldRestartEndedDeck,
} from '../lib/video-loop.ts';

interface ThresholdRow {
  parameter: string;
  critical: string;
  optimal: string;
  weightPct: number;
  source: string;
}

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function loadParameterThresholdsCsv(): ThresholdRow[] {
  const csvPath = resolve(process.cwd(), 'Documents/parameter_thresholds.csv');
  const raw = readFileSync(csvPath, 'utf8').trim();
  const lines = raw.split(/\r?\n/).slice(1);

  return lines.map(line => {
    const [parameter, critical, optimal, weightStr, source] = parseCsvLine(line);
    const weightPct = Number(weightStr.replace('%', ''));
    return { parameter, critical, optimal, weightPct, source };
  });
}

function parseThresholdNumber(expr: string): number {
  const match = expr.match(/[\d,]+(?:\.\d+)?/);
  assert.ok(match, `Expected numeric threshold in "${expr}"`);
  return Number(match[0].replace(/,/g, ''));
}

function clearParams(overrides: Partial<WeatherParameters> = {}): WeatherParameters {
  return {
    visibilityMiles: 10,
    cloudCeilingFt: null,
    cloudCoverPct: 0,
    hasPrecipitation: false,
    humidityPct: 50,
    weatherDescription: 'Clear',
    temperature: 62,
    feelsLike: 62,
    ...overrides,
  };
}

describe('PR #2 tuned visibility thresholds & CSV weight contract', () => {
  const rows = loadParameterThresholdsCsv();
  const byParam = new Map(rows.map(row => [row.parameter, row]));

  it('weights match Documents/parameter_thresholds.csv rows and sum to 100%', () => {
    assert.equal(rows.length, 5);
    const csvTotal = rows.reduce((sum, r) => sum + r.weightPct, 0);
    assert.equal(csvTotal, 100);

    assert.equal(VISIBILITY_WEIGHTS.visibility * 100, byParam.get('Horizontal Visibility')?.weightPct);
    assert.equal(VISIBILITY_WEIGHTS.ceiling * 100, byParam.get('Cloud Ceiling (AGL)')?.weightPct);
    assert.equal(VISIBILITY_WEIGHTS.cloudCover * 100, byParam.get('Cloud Cover Percentage')?.weightPct);
    assert.equal(VISIBILITY_WEIGHTS.precipitation * 100, byParam.get('Precipitation')?.weightPct);
    assert.equal(VISIBILITY_WEIGHTS.humidity * 100, byParam.get('Relative Humidity')?.weightPct);
  });

  it('Horizontal Visibility enforces PR #2 / CSV thresholds (>= 10 mi)', () => {
    const row = byParam.get('Horizontal Visibility');
    assert.ok(row);
    const critical = parseThresholdNumber(row.critical);
    const optimal = parseThresholdNumber(row.optimal);

    assert.equal(VISIBILITY_THRESHOLDS.visibilityMiles.criticalMin, critical);
    assert.equal(VISIBILITY_THRESHOLDS.visibilityMiles.optimalMin, optimal);

    assert.equal(decisionTreeEvaluation(clearParams({ visibilityMiles: null })).isVisible, false);
    assert.equal(decisionTreeEvaluation(clearParams({ visibilityMiles: critical - 0.1 })).isVisible, false);
    assert.equal(decisionTreeEvaluation(clearParams({ visibilityMiles: critical })).isVisible, true);

    assert.equal(scoreVisibility(optimal), 100);
    assert.equal(scoreVisibility(8), 70);
    assert.equal(scoreVisibility(5), 50);
    assert.equal(scoreVisibility(3), 20);
    assert.equal(scoreVisibility(2.9), 0);
  });

  it('Cloud Ceiling (AGL) enforces PR #2 tuned thresholds (>= 12,000 ft critical, >= 14,000 ft or clear optimal)', () => {
    const row = byParam.get('Cloud Ceiling (AGL)');
    assert.ok(row);
    const csvCeiling = parseThresholdNumber(row.critical);

    assert.equal(VISIBILITY_THRESHOLDS.cloudCeilingFt.criticalMin, csvCeiling);
    assert.equal(VISIBILITY_THRESHOLDS.cloudCeilingFt.optimalMin, 14000);

    // PR #2 tuned: < 12,000 fails, >= 12,000 passes
    assert.equal(decisionTreeEvaluation(clearParams({ cloudCeilingFt: 11999 })).isVisible, false);
    assert.equal(decisionTreeEvaluation(clearParams({ cloudCeilingFt: 12000 })).isVisible, true);
    assert.equal(decisionTreeEvaluation(clearParams({ cloudCeilingFt: null })).isVisible, true);

    // PR #2 tuned scoring: clear or >= 14,000 -> 100, >= 11,500 -> 70, >= 8,000 -> 40, >= 5,000 -> 20
    assert.equal(scoreCeiling(null), 100);
    assert.equal(scoreCeiling(14000), 100);
    assert.equal(scoreCeiling(13999), 70);
    assert.equal(scoreCeiling(11500), 70);
    assert.equal(scoreCeiling(8000), 40);
    assert.equal(scoreCeiling(5000), 20);
    assert.equal(scoreCeiling(4999), 0);
  });

  it('Cloud Cover Percentage enforces PR #2 tuned thresholds (<= 75% critical, <= 25% optimal)', () => {
    const row = byParam.get('Cloud Cover Percentage');
    assert.ok(row);
    const csvOptimal = parseThresholdNumber(row.optimal);

    assert.equal(VISIBILITY_THRESHOLDS.cloudCoverPct.criticalMax, 75);
    assert.equal(VISIBILITY_THRESHOLDS.cloudCoverPct.optimalMax, csvOptimal);

    // PR #2 tuned: <= 75% (including high BKN 75%) passes decision tree; > 75% (OVC 100%) fails
    assert.equal(decisionTreeEvaluation(clearParams({ cloudCoverPct: 37.5 })).isVisible, true);
    assert.equal(decisionTreeEvaluation(clearParams({ cloudCoverPct: 75 })).isVisible, true);
    assert.equal(decisionTreeEvaluation(clearParams({ cloudCoverPct: 75.1 })).isVisible, false);
    assert.equal(decisionTreeEvaluation(clearParams({ cloudCoverPct: 100 })).isVisible, false);

    // PR #2 tuned scoring: <= 25 -> 100, <= 50 -> 60, <= 75 -> 30, > 75 -> 0
    assert.equal(scoreCloudCover(0), 100);
    assert.equal(scoreCloudCover(25), 100);
    assert.equal(scoreCloudCover(37.5), 60);
    assert.equal(scoreCloudCover(50), 60);
    assert.equal(scoreCloudCover(75), 30);
    assert.equal(scoreCloudCover(76), 0);
  });

  it('Precipitation enforces CSV critical and optimal threshold (None)', () => {
    const row = byParam.get('Precipitation');
    assert.ok(row);
    assert.equal(row.critical, 'None');
    assert.equal(row.optimal, 'None');

    assert.equal(decisionTreeEvaluation(clearParams({ hasPrecipitation: false })).isVisible, true);
    assert.equal(decisionTreeEvaluation(clearParams({ hasPrecipitation: true })).isVisible, false);
    assert.equal(scorePrecipitation(false), 100);
    assert.equal(scorePrecipitation(true), 0);
  });

  it('Relative Humidity enforces PR #2 tuned scoring (< 70% -> 100, < 85% -> 50, >= 85% -> 0)', () => {
    const row = byParam.get('Relative Humidity');
    assert.ok(row);
    const csvCritical = parseThresholdNumber(row.critical);

    assert.equal(VISIBILITY_THRESHOLDS.humidityPct.optimalLt, csvCritical);
    assert.equal(VISIBILITY_THRESHOLDS.humidityPct.moderateLt, 85);

    assert.equal(scoreHumidity(69), 100);
    assert.equal(scoreHumidity(70), 50);
    assert.equal(scoreHumidity(84), 50);
    assert.equal(scoreHumidity(85), 0);
  });
});

describe('Rainier visibility & weather state determination', () => {
  it('marks Rainier visible on clear, scattered, and high-broken-deck days per PR #2 tuning', () => {
    const clear = evaluateRainierVisibility(clearParams());
    assert.equal(clear.isVisible, true);
    assert.equal(clear.confidence, 100);
    assert.equal(determineWeatherState(clearParams()), 'RAINIER_OUT');

    const scattered = evaluateRainierVisibility(
      clearParams({ cloudCoverPct: 37.5, humidityPct: 68 })
    );
    assert.equal(scattered.isVisible, true);
    assert.ok(scattered.confidence >= 70);

    // High broken deck (BKN 75% at 13,000 ft) passes PR #2 tuned cutoff (score: 35+21+6+10+5 = 77 >= 70)
    const highBroken = clearParams({ cloudCeilingFt: 13000, cloudCoverPct: 75, humidityPct: 65 });
    const highBrokenResult = evaluateRainierVisibility(highBroken);
    assert.equal(highBrokenResult.isVisible, true);
    assert.equal(highBrokenResult.confidence, 77);
    assert.equal(determineWeatherState(highBroken), 'RAINIER_OUT');
  });

  it('rejects Rainier visibility under overcast sky (> 75%) or low ceiling (< 12,000 ft)', () => {
    const overcast = clearParams({ cloudCeilingFt: 15000, cloudCoverPct: 100 });
    assert.equal(evaluateRainierVisibility(overcast).isVisible, false);
    assert.equal(determineWeatherState(overcast), 'DRY');

    const lowCeiling = clearParams({ cloudCeilingFt: 11900, cloudCoverPct: 37.5 });
    assert.equal(evaluateRainierVisibility(lowCeiling).isVisible, false);
    assert.equal(determineWeatherState(lowCeiling), 'DRY');
  });

  it('classifies SNOWING, RAINING, RAINIER_OUT, and DRY in priority order', () => {
    assert.equal(
      determineWeatherState(clearParams({ hasPrecipitation: true, temperature: 32 })),
      'SNOWING'
    );
    assert.equal(
      determineWeatherState(clearParams({ hasPrecipitation: true, temperature: 32.1 })),
      'RAINING'
    );
    assert.equal(
      determineWeatherState(clearParams({ hasPrecipitation: false, cloudCeilingFt: 4000 })),
      'DRY'
    );
    assert.equal(determineWeatherState(clearParams()), 'RAINIER_OUT');
  });

  it('does not fall back to DRY when actively precipitating with missing temperature', () => {
    assert.equal(
      determineWeatherState(
        clearParams({ hasPrecipitation: true, temperature: null, weatherDescription: 'Light Rain' })
      ),
      'RAINING'
    );
    assert.equal(
      determineWeatherState(
        clearParams({ hasPrecipitation: true, temperature: null, weatherDescription: '-SN' })
      ),
      'SNOWING'
    );
  });

  it('computes weighted total matching breakdown * weights', () => {
    const params = clearParams({
      visibilityMiles: 10,
      cloudCeilingFt: 13000,
      cloudCoverPct: 37.5,
      humidityPct: 65,
    });
    const { score, breakdown } = scoringEvaluation(params);
    const expected = Math.round(
      breakdown.visibility * 0.35 +
        breakdown.ceiling * 0.30 +
        breakdown.cloudCover * 0.20 +
        breakdown.precipitation * 0.10 +
        breakdown.humidity * 0.05
    );
    assert.equal(score, expected);
  });
});

describe('Parameter extraction & source consistency', () => {
  it('keeps temperature and feelsLike paired from NWS even when METAR temp differs', () => {
    const fetchResult: WeatherFetchResult = {
      timestamp: '2026-01-15T18:00:00Z',
      nws_observation: {
        properties: {
          temperature: { value: 10 }, // 50°F
          windChill: { value: 7 }, // 44.6°F
          heatIndex: { value: null },
          visibility: { value: 16093.4 },
          relativeHumidity: { value: 65 },
          textDescription: 'Mostly Clear',
          cloudLayers: [{ amount: 'FEW', base: { value: 5000 } }],
        },
      },
      metar: [
        {
          temp: 13, // 55.4°F — must NOT overwrite NWS temp while leaving NWS windChill
          visib: '10+',
          clouds: [{ cover: 'FEW', base: 160 }],
        },
      ],
    };

    const params = extractParameters(fetchResult);
    assert.equal(params.temperature, 50);
    assert.equal(params.feelsLike, 44.6);
    assert.equal(params.visibilityMiles, 10);
  });

  it('falls back both temperature and feelsLike to METAR when NWS temperature is missing', () => {
    const fetchResult: WeatherFetchResult = {
      timestamp: '2026-01-15T18:00:00Z',
      nws_observation: null,
      metar: [{ temp: 10, visib: 10, clouds: [] }],
    };

    const params = extractParameters(fetchResult);
    assert.equal(params.temperature, 50);
    assert.equal(params.feelsLike, 50);
  });

  it('preserves null for missing fields and ignores null METAR temp', () => {
    const fetchResult: WeatherFetchResult = {
      timestamp: '2026-01-15T18:00:00Z',
      nws_observation: null,
      metar: [{ temp: null, visib: null, relh: null, clouds: [] }],
    };

    const params = extractParameters(fetchResult);
    assert.equal(params.temperature, null);
    assert.equal(params.feelsLike, null);
    assert.equal(params.visibilityMiles, null);
    assert.equal(params.humidityPct, null);
  });

  it('preserves valid zero readings and converts NWS cloud ceiling meters accurately', () => {
    assert.equal(parseMETARVisibility('0'), 0);
    assert.equal(parseMETARVisibility(0), 0);
    assert.equal(parseMETARVisibility('10+'), 10);
    assert.equal(parseMETARVisibility('1/2'), 0.5);
    assert.equal(parseMETARVisibility('1 1/2'), 1.5);
    assert.equal(parseMETARVisibility('M1/4'), 0.25);
    assert.equal(parseMETARVisibility('invalid'), null);

    // 600 meters = ~1968.5 ft (previously stayed 600 due to inverted < 1000 check)
    const lowCeiling = findCloudCeiling([{ amount: 'OVC', base: { value: 600 } }]);
    assert.ok(lowCeiling !== null);
    assert.ok(Math.abs(lowCeiling - 600 * 3.28084) < 0.01);

    // Ground fog ceiling (0 meters) must return 0 ft, not null
    assert.equal(findCloudCeiling([{ amount: 'OVC', base: { value: 0 } }]), 0);
    assert.equal(parseMETARCeiling([{ cover: 'OVC', base: 0 }]), 0);
    assert.equal(parseMETARCeiling([{ cover: 'OVC', base: null }]), null);

    // AWC METAR JSON already returns base in feet AGL (e.g. BKN032 arrives as base: 3200, NOT 32)
    assert.equal(parseMETARCeiling([{ cover: 'BKN', base: 3200 }]), 3200);
    assert.equal(
      parseMETARCeiling([
        { cover: 'FEW', base: 1800 },
        { cover: 'BKN', base: 3200 },
        { cover: 'OVC', base: 6500 },
      ]),
      3200
    );
    assert.equal(parseMETARCeiling([{ cover: 'BKN', base: 15000 }]), 15000);
  });

  it('rejects Rainier visibility when AWC METAR reports a low BKN032 (3,200 ft) ceiling', () => {
    const fetchResult: WeatherFetchResult = {
      timestamp: '2026-01-15T18:00:00Z',
      nws_observation: null,
      metar: [
        {
          icaoId: 'KSEA',
          rawOb: 'KSEA 151753Z 18006KT 10SM BKN032 11/06 A3012',
          temp: 11,
          visib: '10+',
          wxString: null,
          relh: 62,
          clouds: [{ cover: 'BKN', base: 3200 }],
        },
      ],
    };

    const params = extractParameters(fetchResult);
    assert.equal(params.cloudCeilingFt, 3200);
    assert.equal(params.hasPrecipitation, false);
    assert.equal(evaluateRainierVisibility(params).isVisible, false);
    assert.equal(determineWeatherState(params), 'DRY');
  });

  it('does not fall back to DRY when precipitation status is unknown', () => {
    assert.equal(
      determineWeatherState(clearParams({ hasPrecipitation: null })),
      'UNKNOWN'
    );
  });

  it('does not let partial METAR with empty clouds[] overwrite valid NWS ceiling or cloud cover', () => {
    const fetchResult: WeatherFetchResult = {
      timestamp: '2026-01-15T18:00:00Z',
      nws_observation: {
        properties: {
          temperature: { value: 11 },
          windChill: null,
          heatIndex: null,
          visibility: { value: 16093.4 },
          relativeHumidity: { value: 65 },
          textDescription: 'Overcast',
          cloudLayers: [{ amount: 'OVC', base: { value: 1500 } }], // ~4921 ft, 100%
        },
      },
      metar: [{ temp: 12, visib: '10+', clouds: [] }], // partial METAR, no rawOb CLR/SKC
    };

    const params = extractParameters(fetchResult);
    assert.ok(params.cloudCeilingFt !== null);
    assert.ok(Math.abs(params.cloudCeilingFt - 1500 * 3.28084) < 0.01);
    assert.equal(params.cloudCoverPct, 100);
    assert.equal(determineWeatherState(params), 'DRY');

    // Explicit clear sky in METAR rawOb SHOULD clear NWS cloud layers
    const clearMetarResult: WeatherFetchResult = {
      ...fetchResult,
      metar: [
        {
          rawOb: 'KSEA 151753Z 18005KT 10SM CLR 12/04 A3018',
          temp: 12,
          visib: '10+',
          wxString: null,
          clouds: [],
        },
      ],
    };
    const clearMetarParams = extractParameters(clearMetarResult);
    assert.equal(clearMetarParams.cloudCeilingFt, null);
    assert.equal(clearMetarParams.cloudCoverPct, 0);
  });

  it('does not let non-precipitating METAR wxString clear NWS precipitation', () => {
    const fetchResult: WeatherFetchResult = {
      timestamp: '2026-01-15T18:00:00Z',
      nws_observation: {
        properties: {
          temperature: { value: 8 },
          windChill: null,
          heatIndex: null,
          visibility: { value: 4828 },
          relativeHumidity: { value: 92 },
          textDescription: 'Light Rain and Mist',
          cloudLayers: [{ amount: 'OVC', base: { value: 500 } }],
        },
      },
      metar: [{ wxString: 'BR', visib: '3', clouds: [{ cover: 'OVC', base: 1500 }] }],
    };

    const params = extractParameters(fetchResult);
    assert.equal(params.hasPrecipitation, true);
  });
});

describe('API-level handling of empty, unusable, and partial responses', () => {
  const originalFetch = globalThis.fetch;

  async function withMockFetch(
    handler: (url: string) => Promise<Response>,
    fn: () => Promise<void>
  ) {
    clearWeatherCache();
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      return handler(url);
    }) as typeof fetch;

    try {
      await fn();
    } finally {
      globalThis.fetch = originalFetch;
      clearWeatherCache();
    }
  }

  it('returns 503 error (not DRY / fresh / 0%) when NWS fails and METAR is empty []', async () => {
    await withMockFetch(
      async (url) => {
        if (url.includes('api.weather.gov')) {
          return new Response('Service Unavailable', { status: 503 });
        }
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
      async () => {
        const res = await buildWeatherHttpResponse(60);
        assert.equal(res.status, 503);
        assert.equal(res.headers['Cache-Control'], 'no-store');
        assert.equal(res.body.dataStatus, 'error');
        assert.equal(res.body.state, null);
        assert.equal(res.body.precipitationChance, null);
        assert.equal(res.body.temperature, null);
        assert.equal(res.body.visibility, null);
      }
    );
  });

  it('returns 503 error (not DRY / fresh / 0%) when NWS fails and METAR is unusable [{}]', async () => {
    await withMockFetch(
      async (url) => {
        if (url.includes('api.weather.gov')) {
          throw new Error('NWS network failure');
        }
        return new Response(JSON.stringify([{ clouds: [] }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
      async () => {
        const res = await buildWeatherHttpResponse(60);
        assert.equal(res.status, 503);
        assert.equal(res.headers['Cache-Control'], 'no-store');
        assert.equal(res.body.dataStatus, 'error');
        assert.equal(res.body.state, null);
        assert.equal(res.body.precipitationChance, null);
      }
    );
  });

  it('returns UNKNOWN state (never DRY) and null precipitationChance on partial NWS missing textDescription', async () => {
    await withMockFetch(
      async (url) => {
        if (url.includes('api.weather.gov')) {
          return new Response(
            JSON.stringify({
              properties: {
                temperature: { value: 10 },
                windChill: { value: null },
                heatIndex: { value: null },
                visibility: { value: 16093.4 },
                relativeHumidity: { value: 60 },
                textDescription: null,
                cloudLayers: null,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response('Upstream error', { status: 502 });
      },
      async () => {
        const res = await buildWeatherHttpResponse(60);
        assert.equal(res.status, 200);
        assert.equal(res.body.temperature, 50);
        assert.equal(res.body.feelsLike, 50);
        assert.equal(res.body.precipitationChance, null);
        // Unknown precipitation must return UNKNOWN, never DRY or RAINIER_OUT
        assert.equal(res.body.state, 'UNKNOWN');
      }
    );
  });

  it('returns UNKNOWN state and null precipitationChance on partial METAR lacking wxString/rawOb', async () => {
    await withMockFetch(
      async (url) => {
        if (url.includes('api.weather.gov')) {
          return new Response('Error', { status: 500 });
        }
        return new Response(JSON.stringify([{ temp: 12 }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
      async () => {
        const data = await getWeatherData();
        assert.equal(data.dataStatus, 'fresh');
        assert.equal(data.state, 'UNKNOWN');
        assert.equal(data.temperature, 53.6);
        assert.equal(data.feelsLike, 53.6);
        assert.equal(data.precipitationChance, null);
        assert.equal(data.visibility, null);
      }
    );
  });

  it('does not let one slow upstream source block response when the other source is fast', async () => {
    let slowTimer: ReturnType<typeof setTimeout> | null = null;
    await withMockFetch(
      async (url) => {
        if (url.includes('api.weather.gov')) {
          // Simulate stalled NWS source (2.5s)
          return new Promise<Response>((resolve) => {
            slowTimer = setTimeout(() => {
              resolve(new Response('Too slow', { status: 504 }));
            }, 2500);
          });
        }
        // Fast METAR response
        return new Response(
          JSON.stringify([
            {
              icaoId: 'KSEA',
              rawOb: 'KSEA 151753Z 18006KT 10SM FEW150 14/06 A3014',
              temp: 14,
              visib: '10+',
              wxString: null,
              relh: 58,
              clouds: [{ cover: 'FEW', base: 15000 }],
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      },
      async () => {
        const start = performance.now();
        const data = await getWeatherData();
        const elapsedMs = performance.now() - start;
        if (slowTimer) clearTimeout(slowTimer);

        assert.ok(elapsedMs < 1300, `Expected hedged fast return (<1300ms), got ${elapsedMs.toFixed(0)}ms`);
        assert.equal(data.dataStatus, 'fresh');
        assert.equal(data.state, 'RAINIER_OUT');
        assert.equal(data.temperature, 57.2);
      }
    );
  });
});

describe('Dual-deck loop & scene queue stability', () => {
  it('preserves outgoing scene React key across transitions and prunes cleanly after dissolve', () => {
    const initial = [{ id: 1, state: 'DRY' as const }];
    const transitioning = appendSceneTransition(initial, 'RAINING', 2, false);
    assert.deepEqual(transitioning, [
      { id: 1, state: 'DRY' },
      { id: 2, state: 'RAINING' },
    ]);
    // Outgoing scene kept id=1 (no remount!), incoming got id=2
    const pruned = pruneOutgoingScenes(transitioning);
    assert.deepEqual(pruned, [{ id: 2, state: 'RAINING' }]);

    // Reduced motion swaps directly with no outgoing layer
    const reduced = appendSceneTransition(initial, 'SNOWING', 3, true);
    assert.deepEqual(reduced, [{ id: 3, state: 'SNOWING' }]);
  });

  it('restarts the active deck if ended fires before standby deck takes over', () => {
    assert.equal(shouldRestartEndedDeck(0, 0), true);
    assert.equal(shouldRestartEndedDeck(1, 1), true);
    // Outgoing deck ending after standby already became active must NOT restart
    assert.equal(shouldRestartEndedDeck(1, 0), false);
  });
});
