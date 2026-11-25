import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { WeatherFetchResult, WeatherParameters } from '../types/weather.ts';
import {
  VISIBILITY_THRESHOLDS,
  VISIBILITY_WEIGHTS,
  decisionTreeEvaluation,
  determineWeatherState,
  evaluateRainierVisibility,
  extractParameters,
  findCloudCeiling,
  parseMETARCeiling,
  parseMETARVisibility,
  scoreCeiling,
  scoreCloudCover,
  scoreHumidity,
  scorePrecipitation,
  scoreVisibility,
  scoringEvaluation,
} from '../lib/weather-service.ts';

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

describe('Documents/parameter_thresholds.csv contract', () => {
  const rows = loadParameterThresholdsCsv();
  const byParam = new Map(rows.map(row => [row.parameter, row]));

  it('weights match CSV rows and sum to 100%', () => {
    assert.equal(rows.length, 5);
    const csvTotal = rows.reduce((sum, r) => sum + r.weightPct, 0);
    assert.equal(csvTotal, 100);

    assert.equal(VISIBILITY_WEIGHTS.visibility * 100, byParam.get('Horizontal Visibility')?.weightPct);
    assert.equal(VISIBILITY_WEIGHTS.ceiling * 100, byParam.get('Cloud Ceiling (AGL)')?.weightPct);
    assert.equal(VISIBILITY_WEIGHTS.cloudCover * 100, byParam.get('Cloud Cover Percentage')?.weightPct);
    assert.equal(VISIBILITY_WEIGHTS.precipitation * 100, byParam.get('Precipitation')?.weightPct);
    assert.equal(VISIBILITY_WEIGHTS.humidity * 100, byParam.get('Relative Humidity')?.weightPct);
  });

  it('Horizontal Visibility enforces CSV critical and optimal thresholds (>= 10 mi)', () => {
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
    assert.ok(scoreVisibility(optimal - 0.1) < 100);
  });

  it('Cloud Ceiling (AGL) enforces CSV critical (> 12,000 ft) and optimal (> 15,000 ft or clear)', () => {
    const row = byParam.get('Cloud Ceiling (AGL)');
    assert.ok(row);
    const critical = parseThresholdNumber(row.critical);
    const optimal = parseThresholdNumber(row.optimal);

    assert.equal(VISIBILITY_THRESHOLDS.cloudCeilingFt.criticalGt, critical);
    assert.equal(VISIBILITY_THRESHOLDS.cloudCeilingFt.optimalGt, optimal);

    // Strict > 12,000 ft critical threshold
    assert.equal(decisionTreeEvaluation(clearParams({ cloudCeilingFt: critical - 1 })).isVisible, false);
    assert.equal(decisionTreeEvaluation(clearParams({ cloudCeilingFt: critical })).isVisible, false);
    assert.equal(decisionTreeEvaluation(clearParams({ cloudCeilingFt: critical + 1 })).isVisible, true);
    assert.equal(decisionTreeEvaluation(clearParams({ cloudCeilingFt: null })).isVisible, true);

    // Optimal > 15,000 ft or clear (null)
    assert.equal(scoreCeiling(null), 100);
    assert.equal(scoreCeiling(optimal + 1), 100);
    assert.ok(scoreCeiling(optimal) < 100);
    assert.ok(scoreCeiling(critical + 1) > scoreCeiling(critical));
  });

  it('Cloud Cover Percentage enforces CSV critical (< 40%) and optimal (< 25%)', () => {
    const row = byParam.get('Cloud Cover Percentage');
    assert.ok(row);
    const critical = parseThresholdNumber(row.critical);
    const optimal = parseThresholdNumber(row.optimal);

    assert.equal(VISIBILITY_THRESHOLDS.cloudCoverPct.criticalLt, critical);
    assert.equal(VISIBILITY_THRESHOLDS.cloudCoverPct.optimalLt, optimal);

    // Strict < 40% critical threshold (SCT 37.5% passes, BKN 75% fails)
    assert.equal(decisionTreeEvaluation(clearParams({ cloudCoverPct: 37.5 })).isVisible, true);
    assert.equal(decisionTreeEvaluation(clearParams({ cloudCoverPct: critical - 0.1 })).isVisible, true);
    assert.equal(decisionTreeEvaluation(clearParams({ cloudCoverPct: critical })).isVisible, false);
    assert.equal(decisionTreeEvaluation(clearParams({ cloudCoverPct: 75 })).isVisible, false);

    // Optimal < 25%
    assert.equal(scoreCloudCover(0), 100);
    assert.equal(scoreCloudCover(12.5), 100);
    assert.equal(scoreCloudCover(optimal - 0.1), 100);
    assert.ok(scoreCloudCover(optimal) < 100);
    assert.ok(scoreCloudCover(critical - 1) > scoreCloudCover(critical));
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

  it('Relative Humidity enforces CSV critical (< 70%) and optimal (< 60%) scoring', () => {
    const row = byParam.get('Relative Humidity');
    assert.ok(row);
    const critical = parseThresholdNumber(row.critical);
    const optimal = parseThresholdNumber(row.optimal);

    assert.equal(VISIBILITY_THRESHOLDS.humidityPct.criticalLt, critical);
    assert.equal(VISIBILITY_THRESHOLDS.humidityPct.optimalLt, optimal);

    assert.equal(scoreHumidity(optimal - 1), 100);
    assert.ok(scoreHumidity(optimal) < 100);
    assert.ok(scoreHumidity(critical - 1) > scoreHumidity(critical));
    assert.equal(scoreHumidity(90), 0);
  });
});

describe('Rainier visibility & weather state determination', () => {
  it('marks Rainier visible on clear day and scattered-cloud day', () => {
    const clear = evaluateRainierVisibility(clearParams());
    assert.equal(clear.isVisible, true);
    assert.equal(clear.confidence, 100);
    assert.equal(determineWeatherState(clearParams()), 'RAINIER_OUT');

    const scattered = evaluateRainierVisibility(
      clearParams({ cloudCoverPct: 37.5, humidityPct: 68 })
    );
    assert.equal(scattered.isVisible, true);
    assert.ok(scattered.confidence >= 70);
  });

  it('rejects Rainier visibility under broken high deck (75% >= 40%)', () => {
    const highBroken = clearParams({ cloudCeilingFt: 13000, cloudCoverPct: 75 });
    assert.equal(evaluateRainierVisibility(highBroken).isVisible, false);
    assert.equal(determineWeatherState(highBroken), 'DRY');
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
      metar: [{ wxString: 'BR', visib: '3', clouds: [{ cover: 'OVC', base: 15 }] }],
    };

    const params = extractParameters(fetchResult);
    assert.equal(params.hasPrecipitation, true);
  });
});
