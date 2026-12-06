const BASE_URL = 'https://psgc.gitlab.io/api/';

export interface Region {
  code: string;
  name: string;
  regionName?: string;
  islandGroupCode?: string;
  psgcCode?: string;
}

export interface Province {
  code: string;
  name: string;
  regionCode?: string;
  islandGroupCode?: string;
  psgcCode?: string;
}

export interface CityMunicipality {
  code: string;
  name: string;
  oldName?: string;
  isCapital?: boolean;
  isCity?: boolean;
  isMunicipality?: boolean;
  provinceCode?: string;
  regionCode?: string;
  psgcCode?: string;
}

export interface Barangay {
  code: string;
  name: string;
  oldName?: string;
  cityCode?: string;
  municipalityCode?: string;
  provinceCode?: string;
  regionCode?: string;
  psgcCode?: string;
}

/**
 * Converted from Task<List<Region>> GetRegionsAsync()
 */
export async function getRegionsAsync(): Promise<Region[]> {
  try {
    const res = await fetch(`${BASE_URL}regions/`, { next: { revalidate: 86400 } });
    if (!res.ok) return [];
    const data: Region[] = await res.json();
    return data.sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    console.error('Error in GetRegionsAsync:', err);
    return [];
  }
}

/**
 * Converted from Task<List<Province>> GetProvincesByRegionAsync(string regionCode)
 */
export async function getProvincesByRegionAsync(regionCode: string): Promise<Province[]> {
  // NCR SPECIAL HANDLING: If region is NCR (130000000), return a virtual province item
  if (regionCode === '130000000') {
    return [
      {
        code: 'NCR',
        name: 'Metro Manila (NCR)',
        regionCode: '130000000',
      },
    ];
  }

  try {
    const res = await fetch(`${BASE_URL}regions/${regionCode}/provinces/`, { next: { revalidate: 86400 } });
    if (!res.ok) return [];
    const data: Province[] = await res.json();
    return data.sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    console.error(`Error in GetProvincesByRegionAsync for region ${regionCode}:`, err);
    return [];
  }
}

/**
 * Converted from Task<List<CityMunicipality>> GetCitiesByProvinceAsync(string provinceCode)
 */
export async function getCitiesByProvinceAsync(provinceCode: string): Promise<CityMunicipality[]> {
  try {
    const res = await fetch(`${BASE_URL}provinces/${provinceCode}/cities-municipalities/`, { next: { revalidate: 86400 } });
    if (!res.ok) return [];
    const data: CityMunicipality[] = await res.json();
    return data.sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    console.error(`Error in GetCitiesByProvinceAsync for province ${provinceCode}:`, err);
    return [];
  }
}

/**
 * Converted from Task<List<CityMunicipality>> GetCitiesByRegionAsync(string regionCode)
 * Uses /regions/{regionCode}/cities/ specifically for NCR (130000000)
 */
export async function getCitiesByRegionAsync(regionCode: string): Promise<CityMunicipality[]> {
  try {
    const res = await fetch(`${BASE_URL}regions/${regionCode}/cities/`, { next: { revalidate: 86400 } });
    if (!res.ok) return [];
    const data: CityMunicipality[] = await res.json();
    return data.sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    console.error(`Error in GetCitiesByRegionAsync for region ${regionCode}:`, err);
    return [];
  }
}

/**
 * Converted from Task<List<Barangay>> GetBarangaysByCityAsync(string cityCode)
 */
export async function getBarangaysByCityAsync(cityCode: string): Promise<Barangay[]> {
  try {
    const res = await fetch(`${BASE_URL}cities-municipalities/${cityCode}/barangays/`, { next: { revalidate: 86400 } });
    if (!res.ok) return [];
    const data: Barangay[] = await res.json();
    return data.sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    console.error(`Error in GetBarangaysByCityAsync for city ${cityCode}:`, err);
    return [];
  }
}
