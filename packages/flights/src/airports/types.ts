export type AirportSize = 'large' | 'medium' | 'small' | 'other';

export interface Airport {
  /** IATA code. */
  code: string;
  /** Airport name as published by OurAirports. */
  name: string;
  /** City shown to travellers ("Goa", not "Vasco da Gama"). */
  city: string;
  /** ISO 3166-1 alpha-2. */
  country: string;
  countryName: string;
  lat: number;
  lon: number;
  size: AirportSize;
  /** Other names people type ("bombay", "dabolim"). Lower case. */
  aliases: string[];
  /** Metro area key when a city has several airports ("GOA" for GOI and GOX). */
  metro?: string;
  /** ISO 3166-2 region code from OurAirports ("IN-BR"); absent when unknown. */
  region?: string;
  /** State or region name ("Bihar"); absent when unknown. */
  regionName?: string;
  /** Scheduled departures in a typical week in the bundled schedule (0 when not covered). */
  weeklyDepartures: number;
}

export interface AirportCatalogueSource {
  name: string;
  url: string;
  licence: string;
  retrievedDate: string;
}

export interface AirportCatalogue {
  source: AirportCatalogueSource;
  airports: Airport[];
}
