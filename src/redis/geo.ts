import Redis from 'ioredis';

const GEO_KEY = 'riders:geo';
const ALIVE_PREFIX = 'rider:alive:';
const ALIVE_TTL_SECONDS = 60;

export async function updateRiderLocation(
  redis: Redis,
  riderId: string,
  lat: number,
  lng: number
): Promise<void> {
  const pipe = redis.pipeline();
  pipe.geoadd(GEO_KEY, lng, lat, riderId);
  pipe.set(`${ALIVE_PREFIX}${riderId}`, JSON.stringify({ lat, lng, ts: Date.now() }), 'EX', ALIVE_TTL_SECONDS);
  await pipe.exec();
}

export async function getRiderLocation(
  redis: Redis,
  riderId: string
): Promise<{ lat: number; lng: number } | null> {
  const raw = await redis.get(`${ALIVE_PREFIX}${riderId}`);
  if (!raw) return null;
  const parsed = JSON.parse(raw);
  return { lat: parsed.lat, lng: parsed.lng };
}

export async function findNearestOnlineRiders(
  redis: Redis,
  lat: number,
  lng: number,
  radiusKm = 5,
  limit = 25
): Promise<string[]> {
  const candidates = (await redis.geosearch(
    GEO_KEY,
    'FROMLONLAT',
    lng,
    lat,
    'BYRADIUS',
    radiusKm,
    'km',
    'ASC',
    'COUNT',
    limit
  )) as string[];

  if (candidates.length === 0) return [];

  const aliveKeys = candidates.map((id) => `${ALIVE_PREFIX}${id}`);
  const aliveValues = await redis.mget(...aliveKeys);

  const online: string[] = [];
  const stale: string[] = [];
  candidates.forEach((id, i) => {
    if (aliveValues[i] !== null) online.push(id);
    else stale.push(id);
  });

  if (stale.length > 0) {
    redis.zrem(GEO_KEY, ...stale).catch(() => {});
  }
  return online;
}
