/**
 * Corrections for Indian airports where OurAirports' "municipality" is not the city travellers
 * search for (GOI is listed under Vasco da Gama, SAG under Kakadi), plus common alternative names.
 * Each entry was checked against the airport's OurAirports record and its DGCA station heading.
 */
export const INDIA_CITY: Readonly<
  Record<string, { city: string; aliases?: string[]; /** ISO 3166-2 fix */ region?: string }>
> = {
  GOI: { city: 'Goa', aliases: ['dabolim', 'vasco da gama', 'panaji', 'panjim', 'south goa'] },
  GOX: { city: 'Goa', aliases: ['mopa', 'north goa', 'manohar'] },
  BOM: { city: 'Mumbai', aliases: ['bombay'] },
  NMI: { city: 'Navi Mumbai', aliases: ['mumbai', 'bombay', 'panvel'] },
  DEL: { city: 'Delhi', aliases: ['new delhi', 'ncr'] },
  DXN: { city: 'Noida', aliases: ['jewar', 'delhi', 'ncr', 'greater noida'] },
  HDO: { city: 'Ghaziabad', aliases: ['hindon', 'delhi', 'ncr'] },
  BLR: { city: 'Bengaluru', aliases: ['bangalore'] },
  MAA: { city: 'Chennai', aliases: ['madras'] },
  CCU: { city: 'Kolkata', aliases: ['calcutta'] },
  PNQ: { city: 'Pune', aliases: ['poona'] },
  COK: { city: 'Kochi', aliases: ['cochin', 'ernakulam'] },
  TRV: { city: 'Thiruvananthapuram', aliases: ['trivandrum'] },
  CCJ: { city: 'Kozhikode', aliases: ['calicut'] },
  VNS: { city: 'Varanasi', aliases: ['banaras', 'benares', 'kashi'] },
  GAY: { city: 'Gaya', aliases: ['bodh gaya'] },
  IXB: { city: 'Siliguri', aliases: ['bagdogra', 'darjeeling', 'gangtok', 'sikkim'] },
  DED: { city: 'Dehradun', aliases: ['jolly grant', 'rishikesh'] },
  IXD: { city: 'Prayagraj', aliases: ['allahabad'] },
  AYJ: { city: 'Ayodhya', aliases: ['faizabad'] },
  VTZ: { city: 'Visakhapatnam', aliases: ['vizag'] },
  IXE: { city: 'Mangaluru', aliases: ['mangalore'] },
  BDQ: { city: 'Vadodara', aliases: ['baroda'] },
  IXG: { city: 'Belagavi', aliases: ['belgaum'] },
  HBX: { city: 'Hubballi', aliases: ['hubli', 'dharwad'] },
  SAG: { city: 'Shirdi', aliases: ['kakadi'] },
  JSA: { city: 'Jaisalmer' },
  JRG: { city: 'Jharsuguda' },
  TEZ: { city: 'Tezpur' },
  AJL: { city: 'Aizawl', aliases: ['lengpui'] },
  KQH: { city: 'Ajmer', aliases: ['kishangarh'] },
  HGI: { city: 'Itanagar', aliases: ['hollongi', 'donyi polo'] },
  TCR: { city: 'Thoothukudi', aliases: ['tuticorin'] },
  TRZ: { city: 'Tiruchirappalli', aliases: ['trichy'] },
  KJB: { city: 'Kurnool', aliases: ['orvakal'] },
  AIP: { city: 'Jalandhar', aliases: ['adampur'] },
  KUU: { city: 'Kullu', aliases: ['bhuntar', 'manali'] },
  DHM: { city: 'Dharamshala', aliases: ['kangra', 'gaggal', 'dharamsala'] },
  IXI: { city: 'North Lakhimpur', aliases: ['lilabari'] },
  HWR: { city: 'Ludhiana', aliases: ['halwara'] },
  PNY: { city: 'Puducherry', aliases: ['pondicherry'] },
  RJA: { city: 'Rajahmundry', aliases: ['rajamahendravaram'] },
  IXZ: { city: 'Port Blair', aliases: ['sri vijaya puram', 'andaman'] },
  CDP: { city: 'Kadapa', aliases: ['cuddapah'] },
  PXN: { city: 'Purnia', aliases: ['purnea'] },
  NNS: { city: 'Pithoragarh', aliases: ['naini saini'] },
  SDW: { city: 'Sindhudurg', aliases: ['chipi'] },
  DIU: { city: 'Diu' },
  IXL: { city: 'Leh', aliases: ['ladakh'] },
  AGX: { city: 'Agatti', aliases: ['lakshadweep'] },
  UKE: { city: 'Bhawanipatna', aliases: ['utkela'] },
  RDP: { city: 'Durgapur' },
  DGH: { city: 'Deoghar' },
  GBI: { city: 'Kalaburagi', aliases: ['gulbarga'] },
  MYQ: { city: 'Mysuru', aliases: ['mysore'] },
  BBI: { city: 'Bhubaneswar' },
  GAU: { city: 'Guwahati' },
  IXC: { city: 'Chandigarh', aliases: ['mohali'] },
  IXU: { city: 'Chhatrapati Sambhajinagar', aliases: ['aurangabad'] },
  // OurAirports lists Shimla's airport under its village and Vidyanagar under Toranagallu.
  SLV: { city: 'Shimla', aliases: ['jubbarhatti'] },
  MDA: { city: 'Mundra' },
  VDY: { city: 'Ballari', aliases: ['vidyanagar', 'toranagallu', 'hampi', 'bellary'] },
  // Pantnagar is in Uttarakhand (Udham Singh Nagar district); OurAirports files it under IN-UP.
  PGH: { city: 'Pantnagar', aliases: ['nainital', 'haldwani', 'rudrapur'], region: 'IN-UT' },
};

/**
 * Cities abroad that OurAirports files under a suburb or district (KUL under Sepang, DPS under
 * Kuta), named as travellers search for them.
 */
export const WORLD_CITY: Readonly<Record<string, { city: string; aliases?: string[] }>> = {
  KUL: { city: 'Kuala Lumpur', aliases: ['sepang', 'klia'] },
  DPS: { city: 'Bali', aliases: ['denpasar', 'kuta', 'ngurah rai'] },
  MLE: { city: 'Malé', aliases: ['male', 'maldives'] },
  CMB: { city: 'Colombo', aliases: ['katunayake', 'bandaranaike'] },
  HKT: { city: 'Phuket' },
  USM: { city: 'Koh Samui', aliases: ['samui'] },
};

/**
 * Metro areas whose airports a search for the city should cover together. Keys for the Indian ones
 * are our own; the others use the IATA metropolitan area code. Codes not in the catalogue are
 * ignored, so the list can name an airport before OurAirports marks it as scheduled.
 */
export const METROS: Readonly<Record<string, { name: string; codes: readonly string[] }>> = {
  GOA: { name: 'Goa', codes: ['GOI', 'GOX'] },
  BOM: { name: 'Mumbai', codes: ['BOM', 'NMI'] },
  DEL: { name: 'Delhi NCR', codes: ['DEL', 'DXN', 'HDO'] },
  LON: { name: 'London', codes: ['LHR', 'LGW', 'STN', 'LTN', 'LCY', 'SEN'] },
  NYC: { name: 'New York', codes: ['JFK', 'EWR', 'LGA'] },
  PAR: { name: 'Paris', codes: ['CDG', 'ORY', 'BVA'] },
  DXB: { name: 'Dubai', codes: ['DXB', 'DWC'] },
  BKK: { name: 'Bangkok', codes: ['BKK', 'DMK'] },
  TYO: { name: 'Tokyo', codes: ['HND', 'NRT'] },
  OSA: { name: 'Osaka', codes: ['KIX', 'ITM'] },
  SEL: { name: 'Seoul', codes: ['ICN', 'GMP'] },
  SHA: { name: 'Shanghai', codes: ['PVG', 'SHA'] },
  BJS: { name: 'Beijing', codes: ['PEK', 'PKX'] },
  IST: { name: 'Istanbul', codes: ['IST', 'SAW'] },
  MOW: { name: 'Moscow', codes: ['SVO', 'DME', 'VKO'] },
  MIL: { name: 'Milan', codes: ['MXP', 'LIN', 'BGY'] },
  ROM: { name: 'Rome', codes: ['FCO', 'CIA'] },
  STO: { name: 'Stockholm', codes: ['ARN', 'BMA', 'NYO'] },
  CHI: { name: 'Chicago', codes: ['ORD', 'MDW'] },
  WAS: { name: 'Washington', codes: ['IAD', 'DCA', 'BWI'] },
  YTO: { name: 'Toronto', codes: ['YYZ', 'YTZ'] },
  JKT: { name: 'Jakarta', codes: ['CGK', 'HLP'] },
  SAO: { name: 'São Paulo', codes: ['GRU', 'CGH', 'VCP'] },
};

/**
 * DGCA station headings whose IATA code the rows do not settle on their own (two codes tie, or too
 * few votes). Checked by hand: each is the only scheduled airport of that town in OurAirports.
 */
export const DGCA_STATION_OVERRIDES: Readonly<Record<string, string>> = {
  Dibrugarh: 'DIB',
  Gwalior: 'GWL',
  Ambikapur: 'AHA',
  Porbandar: 'PBD',
  Ziro: 'ZER',
  Bareilly: 'BEK',
  Kishangarh: 'KQH',
  Raurkela: 'RRK',
  Kandla: 'IXY',
};

/** Display names for the airline designators that appear in the DGCA domestic schedule. */
export const AIRLINE_NAMES: Readonly<Record<string, string>> = {
  '6E': 'IndiGo',
  AI: 'Air India',
  IX: 'Air India Express',
  QP: 'Akasa Air',
  SG: 'SpiceJet',
  '9I': 'Alliance Air',
  S5: 'Star Air',
  IC: 'Fly91',
  I7: 'IndiaOne Air',
};

/**
 * IATA codes OurAirports does not record yet, keyed by OurAirports ident. The codes are the ones the
 * DGCA schedule uses for these stations (Purnia, Pithoragarh).
 */
export const IATA_SUPPLEMENT: Readonly<Record<string, string>> = {
  VEPU: 'PXN',
  VIDF: 'NNS',
  // Mundra has no IATA code; DGCA's schedules use "MDA" for it. (OurAirports' MDA is a US Army
  // heliport with no scheduled flights, which this record therefore replaces.)
  VAMA: 'MDA',
};

/** Short airport names for cities with two airports, used where a list shows the city name. */
export const DISAMBIGUATION: Readonly<Record<string, string>> = {
  GOI: 'Dabolim',
  GOX: 'Mopa',
};
