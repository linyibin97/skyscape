export type WeatherModel = 'best_match' | 'ecmwf_ifs025' | 'gfs_seamless';

export type LandscapeType = 'sunrise' | 'sunset' | 'seaOfClouds' | 'rime';

export type ProbabilityLevel = '极佳' | '较高' | '中等' | '较低' | '极低';

export type FactorStatus = 'good' | 'warn' | 'bad';

export type PressureLevelHpa = 925 | 850 | 700 | 600 | 500;

export type BasemapId = 'dark' | 'topo' | 'satellite' | 'light';

export type WindyOverlay = 'clouds' | 'satellite' | 'rain' | 'temp' | 'wind';

export interface SubscribedLocation {
  id: string;
  name: string;
  region?: string;
  lat: number;
  lon: number;
  elevation?: number;
  customElevation?: number;
  createdAt: string;
}

export interface PredictionFactor {
  id: string;
  label: string;
  score: number;
  maxScore: number;
  valueText: string;
  status: FactorStatus;
  explanation: string;
}

export interface BestWindow {
  start: string;
  end: string;
  peakTime: string;
}

export interface LandscapeScore {
  type: LandscapeType;
  probability: number;
  level: ProbabilityLevel;
  bestWindow: BestWindow;
  summary: string;
  azimuthDeg?: number;
  factors: PredictionFactor[];
}

export interface PressureLevelPoint {
  pressureHpa: PressureLevelHpa;
  altitudeM: number;
  temperatureC: number;
  relativeHumidity: number;
  cloudCover: number;
}

export interface HourlySeriesPoint {
  time: string;
  temperature: number;
  dewPoint: number;
  relativeHumidity: number;
  precipitation: number;
  weatherCode: number;
  cloudCover: number;
  cloudLow: number;
  cloudMid: number;
  cloudHigh: number;
  visibility: number;
  windSpeed: number;
  windDirection: number;
  aod: number | null;
  seaOfCloudsProb: number;
  rimeProb: number;
  pressureProfile: PressureLevelPoint[];
  freezingLevelM: number | null;
}

export interface DailyLandscapeForecast {
  date: string;
  sunrise: string;
  sunset: string;
  sunriseAzimuthDeg: number;
  sunsetAzimuthDeg: number;
  tempMin: number;
  tempMax: number;
  weatherCode: number;
  scores: Record<LandscapeType, LandscapeScore>;
  peakPressureProfile: PressureLevelPoint[];
}

export interface LocationTerrainInfo {
  lat: number;
  lon: number;
  elevationM: number;
  demElevationM: number;
  valleyElevationM: number;
  prominenceM: number;
  timezone: string;
  isCustomElevation: boolean;
}

export interface CurrentWeatherSummary {
  time: string;
  temperature: number;
  relativeHumidity: number;
  windSpeed: number;
  cloudCover: number;
  weatherCode: number;
  visibility: number;
}

export interface LocationForecastResponse {
  location: LocationTerrainInfo;
  model: WeatherModel;
  fetchedAt: string;
  dataNotes: string[];
  current: CurrentWeatherSummary;
  days: DailyLandscapeForecast[];
  hourly72: HourlySeriesPoint[];
}

export interface HorizonProbSnapshot {
  sunrise: number;
  sunset: number;
  seaOfClouds: number;
  rime: number;
  bestType: LandscapeType;
  bestProb: number;
  bestDate: string;
  bestWindowLabel: string;
}

export interface LocationSummaryItem {
  id: string;
  lat: number;
  lon: number;
  elevationM: number;
  prominenceM: number;
  model: WeatherModel;
  fetchedAt: string;
  current: CurrentWeatherSummary;
  today: HorizonProbSnapshot;
  tomorrow: HorizonProbSnapshot;
  peak3d: HorizonProbSnapshot;
  bestAlert: {
    type: LandscapeType;
    probability: number;
    date: string;
    windowLabel: string;
  } | null;
}

export interface GeocodingResult {
  id: string;
  name: string;
  region: string;
  country: string;
  lat: number;
  lon: number;
  elevation?: number;
}
