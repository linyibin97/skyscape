import type {
  BasemapId,
  LandscapeType,
  ProbabilityLevel,
  SubscribedLocation,
  WeatherModel,
  WindyOverlay,
} from '@/types/weather';

export const DEFAULT_LOCATIONS: SubscribedLocation[] = [
  {
    id: 'huangshan',
    name: '黄山光明顶',
    region: '安徽省黄山市',
    lat: 30.1328,
    lon: 118.1695,
    elevation: 1466,
    customElevation: 1860,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'niubeishan',
    name: '牛背山观景台',
    region: '四川省雅安市',
    lat: 29.7575,
    lon: 102.3578,
    elevation: 2831,
    customElevation: 3660,
    createdAt: '2026-01-01T00:01:00.000Z',
  },
  {
    id: 'wusongdao',
    name: '吉林雾凇岛',
    region: '吉林省吉林市',
    lat: 44.1322,
    lon: 126.4694,
    elevation: 190,
    customElevation: 195,
    createdAt: '2026-01-01T00:02:00.000Z',
  },
  {
    id: 'wugongshan',
    name: '武功山金顶',
    region: '江西省萍乡市',
    lat: 27.4608,
    lon: 114.1722,
    elevation: 1400,
    customElevation: 1918,
    createdAt: '2026-01-01T00:03:00.000Z',
  },
  {
    id: 'erhai',
    name: '大理洱海',
    region: '云南省大理州',
    lat: 25.7885,
    lon: 100.1844,
    elevation: 1972,
    customElevation: 1972,
    createdAt: '2026-01-01T00:04:00.000Z',
  },
];

export const WEATHER_MODELS: Array<{
  id: WeatherModel;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'best_match',
    label: 'Best Match（智能融合）',
    shortLabel: 'Best Match',
    description: 'Open-Meteo 自动选择当前区域分辨率最高的气象模型融合预报',
  },
  {
    id: 'ecmwf_ifs025',
    label: 'ECMWF IFS 0.25°（欧洲中心）',
    shortLabel: 'ECMWF IFS',
    description: '欧洲中期天气预报中心全球模型，云量与大气环流公认准确（空缺字段自动物理推算）',
  },
  {
    id: 'gfs_seamless',
    label: 'NOAA GFS（美国全球）',
    shortLabel: 'NOAA GFS',
    description: '美国海洋大气局无缝全球模型，气压层与能见度字段完整',
  },
];

export const LANDSCAPE_META: Record<
  LandscapeType,
  {
    label: string;
    english: string;
    color: string;
    bgClass: string;
    borderClass: string;
    textClass: string;
    barClass: string;
    glowShadow: string;
    description: string;
  }
> = {
  sunrise: {
    label: '朝霞',
    english: 'Sunrise Glow',
    color: '#f59e0b',
    bgClass: 'bg-amber-500/12',
    borderClass: 'border-amber-400/30',
    textClass: 'text-amber-300',
    barClass: 'from-amber-500 via-orange-400 to-yellow-300',
    glowShadow: 'shadow-[0_0_24px_rgba(245,158,11,0.18)]',
    description: '基于日出方位角 120/240km 双光路云量、本地画布与 AOD 气溶胶',
  },
  sunset: {
    label: '晚霞',
    english: 'Sunset Glow',
    color: '#f43f5e',
    bgClass: 'bg-rose-500/12',
    borderClass: 'border-rose-400/30',
    textClass: 'text-rose-300',
    barClass: 'from-rose-600 via-rose-400 to-orange-300',
    glowShadow: 'shadow-[0_0_24px_rgba(244,63,94,0.18)]',
    description: '基于日落方位角远端光路通透度、雨后放晴加成与中高云分布',
  },
  seaOfClouds: {
    label: '云海',
    english: 'Sea of Clouds',
    color: '#22d3ee',
    bgClass: 'bg-cyan-500/12',
    borderClass: 'border-cyan-400/30',
    textClass: 'text-cyan-300',
    barClass: 'from-teal-500 via-cyan-400 to-sky-300',
    glowShadow: 'shadow-[0_0_24px_rgba(34,211,238,0.18)]',
    description: '基于周边 8 点地形落差、925–500hPa 逆温层结与山顶脱云视野',
  },
  rime: {
    label: '雾凇',
    english: 'Rime Ice',
    color: '#7dd3fc',
    bgClass: 'bg-sky-400/12',
    borderClass: 'border-sky-300/30',
    textClass: 'text-sky-200',
    barClass: 'from-blue-400 via-sky-300 to-slate-100',
    glowShadow: 'shadow-[0_0_24px_rgba(125,211,252,0.18)]',
    description: '基于零下过冷温度窗、温露差饱和度、持续结凇时长与微风附着',
  },
};

export const LANDSCAPE_ORDER: LandscapeType[] = [
  'sunrise',
  'sunset',
  'seaOfClouds',
  'rime',
];

export const BASEMAP_OPTIONS: Array<{
  id: BasemapId;
  label: string;
  url: string;
  overlayUrl?: string;
  attribution: string;
  maxZoom: number;
}> = [
  {
    id: 'topo',
    label: '地形地貌',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri World Topo Map',
    maxZoom: 18,
  },
  {
    id: 'dark',
    label: '暗夜底图',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    overlayUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri Dark Gray Canvas',
    maxZoom: 16,
  },
  {
    id: 'satellite',
    label: '卫星影像',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    overlayUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri World Imagery',
    maxZoom: 18,
  },
  {
    id: 'light',
    label: '标准地图',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  },
];

export const WINDY_EMBED_OVERLAYS: Array<{
  id: WindyOverlay;
  label: string;
}> = [
  { id: 'clouds', label: '云层' },
  { id: 'satellite', label: '卫星' },
  { id: 'rain', label: '降水' },
  { id: 'temp', label: '温度' },
  { id: 'wind', label: '风场' },
];

export function scoreToLevel(probability: number): ProbabilityLevel {
  if (probability >= 80) return '极佳';
  if (probability >= 65) return '较高';
  if (probability >= 45) return '中等';
  if (probability >= 25) return '较低';
  return '极低';
}

export function buildWindyEmbedUrl(
  lat: number,
  lon: number,
  overlay: WindyOverlay = 'clouds',
  zoom = 8
): string {
  const params = new URLSearchParams({
    lat: lat.toFixed(4),
    lon: lon.toFixed(4),
    detailLat: lat.toFixed(4),
    detailLon: lon.toFixed(4),
    zoom: String(zoom),
    level: 'surface',
    overlay,
    product: 'ecmwf',
    menu: '',
    message: '',
    marker: 'true',
    calendar: 'now',
    pressure: '',
    type: 'map',
    location: 'coordinates',
    detail: '',
    metricWind: 'km/h',
    metricTemp: '°C',
    radarRange: '-1',
  });
  return `https://embed.windy.com/embed2.html?${params.toString()}`;
}

export function buildWindyDeepLinks(lat: number, lon: number, zoom = 9) {
  const fLat = lat.toFixed(4);
  const fLon = lon.toFixed(4);
  return [
    {
      id: 'lclouds',
      label: '低云层 (lclouds)',
      desc: '最适合排查云海范围与厚度',
      url: `https://www.windy.com/${fLat}/${fLon}?lclouds,${fLat},${fLon},${zoom}`,
    },
    {
      id: 'fog',
      label: '雾层 (fog)',
      desc: '辅助判断山谷平流雾与雾凇起雾',
      url: `https://www.windy.com/${fLat}/${fLon}?fog,${fLat},${fLon},${zoom}`,
    },
    {
      id: 'ctops',
      label: '云顶高度 (ctops)',
      desc: '对比观景台海拔判断是否在云海之上',
      url: `https://www.windy.com/${fLat}/${fLon}?ctops,${fLat},${fLon},${zoom}`,
    },
    {
      id: 'clouds',
      label: '总云量与逐时预报',
      desc: '打开复用 Windy Premium 1h 步长与 ECMWF',
      url: `https://www.windy.com/${fLat}/${fLon}?clouds,${fLat},${fLon},${zoom}`,
    },
  ];
}

export function describeWeatherCode(code: number): string {
  if (code === 0) return '晴朗';
  if (code === 1) return '大部晴';
  if (code === 2) return '局部多云';
  if (code === 3) return '阴天';
  if (code === 45) return '有雾';
  if (code === 48) return '冻雾';
  if (code >= 51 && code <= 55) return '毛毛雨';
  if (code === 56 || code === 57) return '冻毛毛雨';
  if (code >= 61 && code <= 65) return '降雨';
  if (code === 66 || code === 67) return '冻雨';
  if (code >= 71 && code <= 77) return '降雪';
  if (code >= 80 && code <= 82) return '阵雨';
  if (code === 85 || code === 86) return '阵雪';
  if (code >= 95) return '雷暴';
  return '多云';
}

export function formatCompassDirection(deg: number): string {
  const dirs = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
  const idx = Math.round(((deg % 360) + 360) % 360 / 45) % 8;
  return dirs[idx];
}

export function formatLocationDetailUrl(params: {
  lat: number;
  lon: number;
  name?: string;
  elevation?: number;
  id?: string;
}): string {
  const sp = new URLSearchParams({
    lat: params.lat.toFixed(4),
    lon: params.lon.toFixed(4),
  });
  if (params.name) sp.set('name', params.name);
  if (params.elevation !== undefined && Number.isFinite(params.elevation)) {
    sp.set('elevation', String(Math.round(params.elevation)));
  }
  if (params.id) sp.set('id', params.id);
  return `/location?${sp.toString()}`;
}
