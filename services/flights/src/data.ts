import { decodeSchedule, type Airport, type AirportCatalogue, type Schedule } from '@ft/flights';
// Bundled into dist/main.js by tsup, so the image needs no data files next to the code.
import airportsFile from '@ft/flights/data/airports.json' with { type: 'json' };
import scheduleFile from '@ft/flights/data/schedule.json' with { type: 'json' };

export interface FlightsData {
  airports: Airport[];
  schedule: Schedule;
  airportSource: AirportCatalogue['source'];
}

/** Loads and validates the bundled data; throws (and so stops start-up) if a file is damaged. */
export function loadBundledData(): FlightsData {
  const catalogue = airportsFile as unknown as AirportCatalogue;
  if (!Array.isArray(catalogue.airports) || catalogue.airports.length < 1000) {
    throw new Error('Bundled airport catalogue is missing or truncated');
  }
  return {
    airports: catalogue.airports,
    schedule: decodeSchedule(scheduleFile),
    airportSource: catalogue.source,
  };
}
