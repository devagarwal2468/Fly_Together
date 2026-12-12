export interface City {
  /** IATA airport/city code. */
  code: string;
  name: string;
  state: string;
  aliases: readonly string[];
}

/** Indian cities with commercial airports. Codes are IATA location identifiers. */
export const CITIES: readonly City[] = [
  { code: 'DEL', name: 'Delhi', state: 'Delhi', aliases: ['new delhi', 'ncr'] },
  { code: 'BOM', name: 'Mumbai', state: 'Maharashtra', aliases: ['bombay'] },
  { code: 'BLR', name: 'Bengaluru', state: 'Karnataka', aliases: ['bangalore'] },
  { code: 'HYD', name: 'Hyderabad', state: 'Telangana', aliases: [] },
  { code: 'MAA', name: 'Chennai', state: 'Tamil Nadu', aliases: ['madras'] },
  { code: 'CCU', name: 'Kolkata', state: 'West Bengal', aliases: ['calcutta'] },
  { code: 'PNQ', name: 'Pune', state: 'Maharashtra', aliases: ['poona'] },
  { code: 'AMD', name: 'Ahmedabad', state: 'Gujarat', aliases: [] },
  { code: 'GOI', name: 'Goa (Dabolim)', state: 'Goa', aliases: ['goa', 'dabolim'] },
  { code: 'COK', name: 'Kochi', state: 'Kerala', aliases: ['cochin'] },
  { code: 'TRV', name: 'Thiruvananthapuram', state: 'Kerala', aliases: ['trivandrum'] },
  { code: 'JAI', name: 'Jaipur', state: 'Rajasthan', aliases: [] },
  { code: 'LKO', name: 'Lucknow', state: 'Uttar Pradesh', aliases: [] },
  {
    code: 'VNS',
    name: 'Varanasi',
    state: 'Uttar Pradesh',
    aliases: ['banaras', 'benares', 'kashi'],
  },
  { code: 'PAT', name: 'Patna', state: 'Bihar', aliases: [] },
  { code: 'GAY', name: 'Gaya', state: 'Bihar', aliases: ['bodh gaya'] },
  { code: 'DBR', name: 'Darbhanga', state: 'Bihar', aliases: [] },
  { code: 'IXR', name: 'Ranchi', state: 'Jharkhand', aliases: [] },
  { code: 'BBI', name: 'Bhubaneswar', state: 'Odisha', aliases: [] },
  { code: 'GAU', name: 'Guwahati', state: 'Assam', aliases: [] },
  {
    code: 'IXB',
    name: 'Bagdogra (Siliguri)',
    state: 'West Bengal',
    aliases: ['bagdogra', 'siliguri'],
  },
  { code: 'DED', name: 'Dehradun', state: 'Uttarakhand', aliases: ['jolly grant'] },
  { code: 'IXC', name: 'Chandigarh', state: 'Chandigarh', aliases: [] },
  { code: 'ATQ', name: 'Amritsar', state: 'Punjab', aliases: [] },
  { code: 'SXR', name: 'Srinagar', state: 'Jammu and Kashmir', aliases: [] },
  { code: 'IXJ', name: 'Jammu', state: 'Jammu and Kashmir', aliases: [] },
  { code: 'IDR', name: 'Indore', state: 'Madhya Pradesh', aliases: [] },
  { code: 'BHO', name: 'Bhopal', state: 'Madhya Pradesh', aliases: [] },
  { code: 'NAG', name: 'Nagpur', state: 'Maharashtra', aliases: [] },
  { code: 'RPR', name: 'Raipur', state: 'Chhattisgarh', aliases: [] },
  { code: 'VTZ', name: 'Visakhapatnam', state: 'Andhra Pradesh', aliases: ['vizag'] },
  { code: 'CJB', name: 'Coimbatore', state: 'Tamil Nadu', aliases: [] },
  { code: 'IXM', name: 'Madurai', state: 'Tamil Nadu', aliases: [] },
  { code: 'IXE', name: 'Mangaluru', state: 'Karnataka', aliases: ['mangalore'] },
  { code: 'UDR', name: 'Udaipur', state: 'Rajasthan', aliases: [] },
  { code: 'STV', name: 'Surat', state: 'Gujarat', aliases: [] },
  { code: 'BDQ', name: 'Vadodara', state: 'Gujarat', aliases: ['baroda'] },
] as const;

const normalise = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ');

const INDEX: ReadonlyMap<string, City> = (() => {
  const m = new Map<string, City>();
  for (const c of CITIES) {
    for (const key of [c.code, c.name, ...c.aliases]) m.set(normalise(key), c);
    // "Goa (Dabolim)" should also resolve as "goa"; strip any parenthetical.
    m.set(normalise(c.name.replace(/\s*\(.*\)/, '')), c);
  }
  return m;
})();

export function resolveCity(input: string): City | undefined {
  return INDEX.get(normalise(input));
}

export function isKnownCityCode(code: string): boolean {
  return CITIES.some((c) => c.code === code);
}
