const API_ROOT = 'https://api.open-meteo.com/v1/forecast';

function weatherDescription(code: number): string {
  if (code === 0) return 'Clear';
  if (code === 1) return 'Mostly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 67) return 'Drizzle or rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Current conditions';
}

function buildAdvice(rainChance: number, rainNow: number, feelsLike: number): string {
  let advice = '';
  if (rainNow >= 0.2 || rainChance >= 40) {
    advice = 'Rain is possible during the next few hours; bring an umbrella and check the route before leaving.';
  }
  if (feelsLike >= 33.0) {
    if (advice) advice += ' ';
    advice += 'It may feel very hot; carry water and consider reducing outdoor walking.';
  }
  if (feelsLike <= 5.0) {
    if (advice) advice += ' ';
    advice += 'Chilly outdoor weather; wear warm layers when walking between spots.';
  }
  if (!advice) {
    advice = 'No strong rain or extreme weather signal right now, though conditions can change.';
  }
  return advice;
}

function maxNextHoursRainChance(
  times: string[] | undefined,
  chances: Array<number | null> | undefined,
  currentTime: string,
  hoursToCheck: number
): number {
  if (!Array.isArray(times) || !Array.isArray(chances) || times.length === 0 || chances.length === 0) {
    return 0;
  }
  const currentHour = currentTime.length >= 13 ? currentTime.slice(0, 13) : '';
  let start = 0;
  for (let i = 0; i < times.length; i++) {
    if (typeof times[i] === 'string' && times[i].slice(0, 13) === currentHour) {
      start = i;
      break;
    }
  }
  let max = 0;
  const end = Math.min(chances.length, start + hoursToCheck + 1);
  for (let i = start; i < end; i++) {
    const val = chances[i] ?? 0;
    if (val > max) max = val;
  }
  return max;
}

function roundOne(val: number): number {
  return Math.round(val * 10.0) / 10.0;
}

export async function getTripWeather(latitude: number, longitude: number) {
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return { available: false, message: 'The destination coordinates are invalid.' };
  }

  try {
    const url = `${API_ROOT}?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,apparent_temperature,precipitation,rain,showers,weather_code&hourly=precipitation_probability&forecast_days=1&timezone=auto`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SpotGemAtlas/2.0',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!response.ok) {
      return { available: false, message: `Weather service returned HTTP ${response.status}.` };
    }

    const data = (await response.json()) as {
      timezone?: string;
      current?: {
        temperature_2m?: number;
        apparent_temperature?: number;
        precipitation?: number;
        weather_code?: number;
        time?: string;
      };
      hourly?: {
        time?: string[];
        precipitation_probability?: Array<number | null>;
      };
    };

    const current = data.current;
    if (!current || typeof current.temperature_2m !== 'number' || typeof current.apparent_temperature !== 'number') {
      return { available: false, message: 'Weather service returned incomplete conditions.' };
    }

    const temperature = current.temperature_2m;
    const feelsLike = current.apparent_temperature;
    const rainNow = typeof current.precipitation === 'number' ? current.precipitation : 0.0;
    const weatherCode = typeof current.weather_code === 'number' ? current.weather_code : -1;
    const currentTime = current.time ?? '';
    const rainChance = maxNextHoursRainChance(
      data.hourly?.time,
      data.hourly?.precipitation_probability,
      currentTime,
      6
    );

    const condition = weatherDescription(weatherCode);
    const tempRounded = roundOne(temperature);

    return {
      available: true,
      timezone: data.timezone ?? 'UTC',
      temperatureC: tempRounded,
      feelsLikeC: roundOne(feelsLike),
      rainNowMm: roundOne(rainNow),
      rainChanceNext6Hours: rainChance,
      weatherCode,
      condition,
      current: {
        temperature: tempRounded,
        description: condition,
      },
      advice: buildAdvice(rainChance, rainNow, feelsLike),
      updatedAt: currentTime,
      source: 'Open-Meteo',
    };
  } catch {
    return {
      available: false,
      message: 'Could not load a forecast right now. Check your connection and try again.',
    };
  }
}
