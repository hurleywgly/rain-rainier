import { NextResponse } from 'next/server';
import { buildWeatherHttpResponse } from '@/lib/weather-service';

export const revalidate = 60; // Next requires a statically analyzable literal.
const CACHE_SECONDS = revalidate;

export async function GET() {
  try {
    const { status, headers, body } = await buildWeatherHttpResponse(CACHE_SECONDS);

    return NextResponse.json(body, {
      status,
      headers,
    });
  } catch (error) {
    console.error('Weather API error:', error);

    return NextResponse.json(
      { error: 'Failed to fetch weather data' },
      { status: 500 }
    );
  }
}
