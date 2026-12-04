import { desc, eq, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import {
  deviceBatteryState,
  externalWidgetCache,
  lifeWeatherDaily,
  ouraRingBatteryLevel,
} from '@/db/schema';
import { toLondonDay } from '@/lib/life/helpers';

const DEFAULT_LAT = Number(process.env.LATITUDE ?? '54.7761');
const DEFAULT_LON = Number(process.env.LONGITUDE ?? '-1.5733');
const PURCHASE_PRICE_GBP = 385.0;
const PURE_GOLD_WEIGHT_G = 3.66;
const GRAMS_PER_TROY_OUNCE = 31.1034768;

export interface WeatherForecastCache {
  locationLabel: string;
  lat: number;
  lon: number;
  temp: number;
  apparentTemp: number;
  weatherCode: number;
  label: string;
  precipitation: number;
  isDay: number;
  aqi: number | null;
  pm25: number | null;
  highToday: number | null;
  lowToday: number | null;
  rainTodayMaxPct: number | null;
  highTomorrow: number | null;
  lowTomorrow: number | null;
  rainTomorrowMaxPct: number | null;
  rainNext4hMaxPct: number;
  hourly: Array<{
    time: string;
    temp: number;
    precipProb: number;
    weatherCode: number;
  }>;
  updatedAt: string;
}

export interface GoldSpotCache {
  goldPerGram: number;
  currentValue: number;
  purchasePrice: number;
  profitLossGbp: number;
  profitLossPct: number;
  isProfit: boolean;
  paxgUsdt?: number;
  gbpUsd?: number;
  records: Array<{ date: string; value: number }>;
  updatedAt: string;
}

export interface FuelStationItem {
  name: string;
  address: string;
  lat: number;
  lon: number;
  price: number;
}

export interface FuelQueryResult {
  name: string;
  address: string;
  price: number;
  distance: number;
  tripCost: string;
  metrics: Array<{ amount: number; miles: string }>;
  fullTankCost: string;
  fullTankMiles: string;
  wazeUrl: string;
}

export function weatherLabelForWmo(code: number): string {
  if (code === 0) return 'Clear';
  if (code === 1) return 'Mostly Clear';
  if (code === 2) return 'Partly Cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Cloudy';
}

function mean(arr: Array<number | null | undefined>): number | null {
  const valid = arr.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (valid.length === 0) return null;
  return Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 100) / 100;
}

export async function syncWeatherAndDaily(
  lat = DEFAULT_LAT,
  lon = DEFAULT_LON,
): Promise<WeatherForecastCache | null> {
  const db = getDb();
  const forecastUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,apparent_temperature,weather_code,precipitation,is_day,surface_pressure` +
    `&hourly=temperature_2m,precipitation_probability,weather_code,relative_humidity_2m,cloud_cover,surface_pressure` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,uv_index_max,daylight_duration` +
    `&timezone=Europe%2FLondon&forecast_days=2`;

  const aqiUrl =
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}` +
    `&current=european_aqi,pm2_5&hourly=european_aqi,pm2_5&timezone=Europe%2FLondon&forecast_days=1`;

  const [fRes, aRes] = await Promise.all([
    fetch(forecastUrl, { signal: AbortSignal.timeout(8000), cache: 'no-store' }),
    fetch(aqiUrl, { signal: AbortSignal.timeout(8000), cache: 'no-store' }).catch(() => null),
  ]);

  if (!fRes.ok) return null;
  const fJson = (await fRes.json()) as {
    current?: {
      temperature_2m?: number;
      apparent_temperature?: number;
      weather_code?: number;
      precipitation?: number;
      is_day?: number;
      surface_pressure?: number;
    };
    hourly?: {
      time?: string[];
      temperature_2m?: number[];
      precipitation_probability?: number[];
      weather_code?: number[];
      relative_humidity_2m?: number[];
      cloud_cover?: number[];
      surface_pressure?: number[];
    };
    daily?: {
      time?: string[];
      temperature_2m_max?: number[];
      temperature_2m_min?: number[];
      precipitation_sum?: number[];
      precipitation_probability_max?: number[];
      uv_index_max?: number[];
      daylight_duration?: number[];
    };
  };

  const aJson =
    aRes && aRes.ok
      ? ((await aRes.json()) as {
          current?: { european_aqi?: number; pm2_5?: number };
          hourly?: { european_aqi?: number[]; pm2_5?: number[] };
        })
      : null;

  const now = new Date();
  const nowIso = now.toISOString();
  const todayStr = toLondonDay(now);

  const times = fJson.hourly?.time ?? [];
  const hTemps = fJson.hourly?.temperature_2m ?? [];
  const hProbs = fJson.hourly?.precipitation_probability ?? [];
  const hCodes = fJson.hourly?.weather_code ?? [];

  const nowLondonHourPrefix = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
  })
    .format(now)
    .replace(' ', 'T');

  let startIdx = times.findIndex((t) => t >= nowLondonHourPrefix);
  if (startIdx < 0) startIdx = 0;

  const hourlySlice: WeatherForecastCache['hourly'] = [];
  let rainNext4hMaxPct = 0;
  for (let i = startIdx; i < Math.min(times.length, startIdx + 12); i++) {
    const prob = Math.round(hProbs[i] ?? 0);
    if (i < startIdx + 4 && prob > rainNext4hMaxPct) {
      rainNext4hMaxPct = prob;
    }
    hourlySlice.push({
      time: times[i],
      temp: Math.round((hTemps[i] ?? 0) * 10) / 10,
      precipProb: prob,
      weatherCode: hCodes[i] ?? 0,
    });
  }

  const code = fJson.current?.weather_code ?? 0;
  const cachePayload: WeatherForecastCache = {
    locationLabel: 'Durham',
    lat,
    lon,
    temp: Math.round(fJson.current?.temperature_2m ?? 0),
    apparentTemp: Math.round(fJson.current?.apparent_temperature ?? fJson.current?.temperature_2m ?? 0),
    weatherCode: code,
    label: weatherLabelForWmo(code),
    precipitation: fJson.current?.precipitation ?? 0,
    isDay: fJson.current?.is_day ?? 1,
    aqi: aJson?.current?.european_aqi ?? null,
    pm25: aJson?.current?.pm2_5 ?? null,
    highToday: fJson.daily?.temperature_2m_max?.[0] ?? null,
    lowToday: fJson.daily?.temperature_2m_min?.[0] ?? null,
    rainTodayMaxPct: fJson.daily?.precipitation_probability_max?.[0] ?? null,
    highTomorrow: fJson.daily?.temperature_2m_max?.[1] ?? null,
    lowTomorrow: fJson.daily?.temperature_2m_min?.[1] ?? null,
    rainTomorrowMaxPct: fJson.daily?.precipitation_probability_max?.[1] ?? null,
    rainNext4hMaxPct,
    hourly: hourlySlice,
    updatedAt: nowIso,
  };

  await db
    .insert(externalWidgetCache)
    .values({
      cacheKey: 'weather_forecast',
      payloadJson: cachePayload as unknown as Record<string, unknown>,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: externalWidgetCache.cacheKey,
      set: {
        payloadJson: cachePayload as unknown as Record<string, unknown>,
        updatedAt: now,
      },
    });

  // Upsert today's life_weather_daily row so causal analytics never depends on Mac wake
  const todayIndices = times
    .map((t, idx) => (t.startsWith(todayStr) ? idx : -1))
    .filter((idx) => idx >= 0);

  const todayTemps = todayIndices.map((i) => hTemps[i]);
  const todayHumidity = todayIndices.map((i) => fJson.hourly?.relative_humidity_2m?.[i]);
  const todayCloud = todayIndices.map((i) => fJson.hourly?.cloud_cover?.[i]);
  const todayPressure = todayIndices.map((i) => fJson.hourly?.surface_pressure?.[i]);
  const daylightSec = fJson.daily?.daylight_duration?.[0];

  await db
    .insert(lifeWeatherDaily)
    .values({
      day: todayStr,
      locationKey: 'durham_uk',
      lat,
      lon,
      tempMeanC: mean(todayTemps),
      tempMinC: fJson.daily?.temperature_2m_min?.[0] ?? null,
      tempMaxC: fJson.daily?.temperature_2m_max?.[0] ?? null,
      humidityPct: mean(todayHumidity),
      uvMax: fJson.daily?.uv_index_max?.[0] ?? null,
      cloudCoverPct: mean(todayCloud),
      precipitationMm: fJson.daily?.precipitation_sum?.[0] ?? 0,
      pressureHpa: mean(todayPressure) ?? fJson.current?.surface_pressure ?? null,
      pm25: mean(aJson?.hourly?.pm2_5 ?? []) ?? aJson?.current?.pm2_5 ?? null,
      europeanAqi: mean(aJson?.hourly?.european_aqi ?? []) ?? aJson?.current?.european_aqi ?? null,
      photoperiodHours:
        typeof daylightSec === 'number' ? Math.round((daylightSec / 3600) * 100) / 100 : null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: lifeWeatherDaily.day,
      set: {
        tempMeanC: sql`excluded.temp_mean_c`,
        tempMinC: sql`excluded.temp_min_c`,
        tempMaxC: sql`excluded.temp_max_c`,
        humidityPct: sql`excluded.humidity_pct`,
        uvMax: sql`excluded.uv_max`,
        cloudCoverPct: sql`excluded.cloud_cover_pct`,
        precipitationMm: sql`excluded.precipitation_mm`,
        pressureHpa: sql`excluded.pressure_hpa`,
        pm25: sql`excluded.pm25`,
        europeanAqi: sql`excluded.european_aqi`,
        photoperiodHours: sql`excluded.photoperiod_hours`,
        updatedAt: now,
      },
    });

  return cachePayload;
}

export async function syncGoldPriceAndHistory(): Promise<GoldSpotCache | null> {
  const db = getDb();
  const now = new Date();

  const existingRow = await db
    .select()
    .from(externalWidgetCache)
    .where(eq(externalWidgetCache.cacheKey, 'gold_spot_30d'))
    .limit(1);

  const prevRecords =
    (existingRow[0]?.payloadJson as { records?: Array<{ date: string; value: number }> } | undefined)
      ?.records ?? [];

  const spotRes = await fetch('https://api.coinbase.com/v2/prices/PAXG-GBP/spot', {
    signal: AbortSignal.timeout(6000),
    cache: 'no-store',
  });
  if (!spotRes.ok) return null;

  const spotJson = (await spotRes.json()) as { data?: { amount?: string } };
  const spotGbpPerOz = parseFloat(spotJson.data?.amount ?? '0');
  if (!Number.isFinite(spotGbpPerOz) || spotGbpPerOz <= 0) return null;

  const goldPerGram = spotGbpPerOz / GRAMS_PER_TROY_OUNCE;
  const currentValue = goldPerGram * PURE_GOLD_WEIGHT_G;
  const profitLossGbp = currentValue - PURCHASE_PRICE_GBP;
  const profitLossPct = (profitLossGbp / PURCHASE_PRICE_GBP) * 100;

  let records = [...prevRecords];
  const todayStr = toLondonDay(now);

  // Refresh 30-day portfolio value series from Binance + Frankfurter if missing or stale
  try {
    const endStr = todayStr;
    const startDate = new Date(now.getTime() - 32 * 86_400_000);
    const startStr = toLondonDay(startDate);
    const [klineRes, fxRes] = await Promise.all([
      fetch('https://data-api.binance.vision/api/v3/klines?symbol=PAXGUSDT&interval=1d&limit=30', {
        signal: AbortSignal.timeout(6000),
        cache: 'no-store',
      }),
      fetch(`https://api.frankfurter.dev/v1/${startStr}..${endStr}?base=USD&symbols=GBP`, {
        signal: AbortSignal.timeout(6000),
        cache: 'no-store',
      }),
    ]);

    if (klineRes.ok && fxRes.ok) {
      const klines = (await klineRes.json()) as Array<[number, string, string, string, string]>;
      const fxData = (await fxRes.json()) as { rates?: Record<string, { GBP?: number }> };
      const rates = fxData.rates ?? {};
      let lastRate = 0.79;
      for (const d of Object.keys(rates).sort()) {
        if (rates[d]?.GBP) lastRate = rates[d].GBP!;
      }

      const computed: Array<{ date: string; value: number }> = [];
      for (const k of klines) {
        const dStr = new Date(k[0]).toISOString().slice(0, 10);
        if (rates[dStr]?.GBP) lastRate = rates[dStr].GBP!;
        const closeUsdPerOz = parseFloat(k[4]);
        if (Number.isFinite(closeUsdPerOz) && closeUsdPerOz > 0) {
          const gbpPerGram = (closeUsdPerOz * lastRate) / GRAMS_PER_TROY_OUNCE;
          computed.push({
            date: dStr,
            value: Math.round(gbpPerGram * PURE_GOLD_WEIGHT_G * 100) / 100,
          });
        }
      }
      if (computed.length >= 7) {
        records = computed;
      }
    }
  } catch {
    // Fall back to appending today's live spot value onto existing 30d history
  }

  const roundedCurrent = Math.round(currentValue * 100) / 100;
  const filtered = records.filter((r) => r.date !== todayStr);
  filtered.push({ date: todayStr, value: roundedCurrent });
  records = filtered.slice(-30);

  const payload: GoldSpotCache = {
    goldPerGram: Math.round(goldPerGram * 100) / 100,
    currentValue: roundedCurrent,
    purchasePrice: PURCHASE_PRICE_GBP,
    profitLossGbp: Math.round(profitLossGbp * 100) / 100,
    profitLossPct: Math.round(profitLossPct * 100) / 100,
    isProfit: profitLossGbp >= 0,
    records,
    updatedAt: now.toISOString(),
  };

  await db
    .insert(externalWidgetCache)
    .values({
      cacheKey: 'gold_spot_30d',
      payloadJson: payload as unknown as Record<string, unknown>,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: externalWidgetCache.cacheKey,
      set: {
        payloadJson: payload as unknown as Record<string, unknown>,
        updatedAt: now,
      },
    });

  return payload;
}

export async function syncFuelFinder(): Promise<{ count: number; updatedAt: string } | null> {
  const clientId = process.env.FUEL_CLIENT_ID;
  const clientSecret = process.env.FUEL_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;

  const ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
  const tokRes = await fetch(
    'https://www.fuel-finder.service.gov.uk/api/v1/oauth/generate_access_token',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': ua },
      body: JSON.stringify({ client_id: clientId, client_secret: clientSecret }),
      signal: AbortSignal.timeout(12000),
    },
  );
  if (!tokRes.ok) {
    throw new Error(`Fuel Finder OAuth HTTP ${tokRes.status}`);
  }
  const tokJson = (await tokRes.json()) as {
    access_token?: string;
    data?: { access_token?: string };
  };
  const token = tokJson.data?.access_token ?? tokJson.access_token;
  if (!token) {
    throw new Error('Fuel Finder OAuth missing access_token');
  }

  async function fetchAllBatches(baseUrl: string): Promise<Array<Record<string, unknown>>> {
    const out: Array<Record<string, unknown>> = [];
    for (let batch = 1; batch <= 35; batch += 5) {
      const chunk = await Promise.all(
        [0, 1, 2, 3, 4].map(async (offset) => {
          try {
            const r = await fetch(`${baseUrl}?batch-number=${batch + offset}`, {
              headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': ua },
              signal: AbortSignal.timeout(12000),
            });
            if (!r.ok) return [];
            const j = (await r.json()) as unknown;
            if (Array.isArray(j)) return j as Array<Record<string, unknown>>;
            if (j && typeof j === 'object') {
              const obj = j as Record<string, unknown>;
              const items = obj.data ?? obj.stations ?? obj.prices ?? obj;
              if (Array.isArray(items)) return items as Array<Record<string, unknown>>;
              if (items && typeof items === 'object') {
                return Object.values(items as Record<string, unknown>) as Array<Record<string, unknown>>;
              }
            }
            return [];
          } catch {
            return [];
          }
        }),
      );
      let stop = false;
      for (const items of chunk) {
        if (items.length === 0) {
          stop = true;
          continue;
        }
        out.push(...items);
        if (items.length < 50) stop = true;
      }
      if (stop) break;
    }
    return out;
  }

  const [stations, prices] = await Promise.all([
    fetchAllBatches('https://www.fuel-finder.service.gov.uk/api/v1/pfs'),
    fetchAllBatches('https://www.fuel-finder.service.gov.uk/api/v1/pfs/fuel-prices'),
  ]);

  const stationMap = new Map<string, Omit<FuelStationItem, 'price'>>();
  for (const s of stations) {
    const sid = String(s.node_id ?? s.site_id ?? s.id ?? '');
    const loc = (s.location as Record<string, unknown> | undefined) ?? {};
    const lat = Number(s.latitude ?? loc.latitude);
    const lon = Number(s.longitude ?? loc.longitude);
    if (!sid || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const addrParts = [
      s.address_line_1 ?? loc.address_line_1 ?? s.address ?? loc.address ?? s.street,
      s.town ?? loc.town ?? s.city ?? loc.city,
      s.postcode ?? loc.postcode,
    ]
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      .map((p) => p.trim());
    stationMap.set(sid, {
      name: String(s.trading_name ?? s.brand_name ?? s.brand ?? 'Independent Station'),
      address: addrParts.join(', ') || 'Address unavailable',
      lat,
      lon,
    });
  }

  const merged: FuelStationItem[] = [];
  for (const f of prices) {
    const sid = String(f.node_id ?? f.site_id ?? f.id ?? '');
    const node = stationMap.get(sid);
    if (!node) continue;
    let price: number | null = null;
    if (Array.isArray(f.fuel_prices)) {
      for (const p of f.fuel_prices as Array<Record<string, unknown>>) {
        if (p.fuel_type === 'E10' || p.fuel_type === 'unleaded' || p.fuel_type === 'Unleaded') {
          price = Number(p.price);
          break;
        }
      }
    } else if (f.prices && typeof f.prices === 'object') {
      const pObj = f.prices as Record<string, unknown>;
      if (pObj.E10 !== undefined) price = Number(pObj.E10);
    }
    if (price !== null && Number.isFinite(price) && price > 0) {
      merged.push({ ...node, price });
    }
  }

  const now = new Date();
  const db = getDb();
  await db
    .insert(externalWidgetCache)
    .values({
      cacheKey: 'fuel_dataset',
      payloadJson: { updatedAt: now.toISOString(), stations: merged },
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: externalWidgetCache.cacheKey,
      set: {
        payloadJson: { updatedAt: now.toISOString(), stations: merged },
        updatedAt: now,
      },
    });

  return { count: merged.length, updatedAt: now.toISOString() };
}

export function queryFuelStations(
  stations: FuelStationItem[],
  lat: number,
  lon: number,
  radiusMiles = 5.5,
): FuelQueryResult[] {
  const MPG = 35;
  const TANK_LITRES = 40;
  const LITRES_PER_GAL = 4.54609;
  const R = 3958.8;

  return stations
    .map((s): FuelQueryResult | null => {
      const dLat = ((s.lat - lat) * Math.PI) / 180;
      const dLon = ((s.lon - lon) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((lat * Math.PI) / 180) *
          Math.cos((s.lat * Math.PI) / 180) *
          Math.sin(dLon / 2) *
          Math.sin(dLon / 2);
      const distance = R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
      if (distance > radiusMiles) return null;

      const poundPerLitre = s.price / 100;
      const tripCost = ((distance * 2) / MPG) * LITRES_PER_GAL * poundPerLitre;
      const metrics = [10, 15, 20].map((amount) => ({
        amount,
        miles: ((amount / poundPerLitre) * (MPG / LITRES_PER_GAL)).toFixed(1),
      }));

      return {
        name: s.name,
        address: s.address,
        price: s.price,
        distance: Number(distance.toFixed(2)),
        tripCost: tripCost.toFixed(2),
        metrics,
        fullTankCost: (TANK_LITRES * poundPerLitre).toFixed(2),
        fullTankMiles: (TANK_LITRES * (MPG / LITRES_PER_GAL)).toFixed(1),
        wazeUrl: `https://waze.com/ul?ll=${s.lat},${s.lon}&navigate=yes`,
      };
    })
    .filter((item): item is FuelQueryResult => item !== null)
    .sort((a, b) => a.price - b.price || a.distance - b.distance);
}

export async function syncOuraRingBatteryToFleet(): Promise<void> {
  const db = getDb();
  const latest = await db
    .select()
    .from(ouraRingBatteryLevel)
    .orderBy(desc(ouraRingBatteryLevel.timestampUnix))
    .limit(1);

  const row = latest[0];
  if (!row) return;

  const updatedAt = new Date(row.timestamp || Date.now());
  await db
    .insert(deviceBatteryState)
    .values({
      deviceKey: 'oura',
      label: 'Oura Ring',
      percent: row.level,
      isCharging: Boolean(row.charging || row.inCharger),
      powerSource: row.inCharger ? 'Charger' : 'Battery',
      source: 'oura_webhook',
      updatedAt: Number.isNaN(updatedAt.getTime()) ? new Date() : updatedAt,
    })
    .onConflictDoUpdate({
      target: deviceBatteryState.deviceKey,
      set: {
        percent: row.level,
        isCharging: Boolean(row.charging || row.inCharger),
        powerSource: row.inCharger ? 'Charger' : 'Battery',
        source: 'oura_webhook',
        updatedAt: Number.isNaN(updatedAt.getTime()) ? new Date() : updatedAt,
      },
    });
}
