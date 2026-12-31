"""Regenerate terrain.json with Python 3 + NumPy and Mapzen Skadi 1 arc-second tiles."""
import gzip
import json
import sys
from functools import lru_cache
from pathlib import Path
from urllib.request import urlretrieve

import numpy as np

ROOT = Path(__file__).resolve().parents[1] / 'src/lib/golden-mountain'
CACHE = Path(sys.argv[1])
CACHE.mkdir(parents=True, exist_ok=True)
R = 6371000


@lru_cache(maxsize=9)
def tile(lat, lon):
    name = f'N{lat:02d}E{lon:03d}.hgt.gz'
    path = CACHE / name
    if not path.exists():
        urlretrieve(f'https://s3.amazonaws.com/elevation-tiles-prod/skadi/{name[:3]}/{name}', path)
    with gzip.open(path) as stream:
        return np.frombuffer(stream.read(), '>i2').reshape(3601, 3601)[::-1]


def samples(origin, azimuth, distance):
    lat, lon = np.radians([origin['lat'], origin['lon']])
    d = distance / R
    phi = np.arcsin(np.sin(lat)*np.cos(d) + np.cos(lat)*np.sin(d)*np.cos(azimuth))
    lam = lon + np.arctan2(np.sin(azimuth)*np.sin(d)*np.cos(lat), np.cos(d)-np.sin(lat)*np.sin(phi))
    y, x = np.degrees(phi), np.degrees(lam)
    keys = y.astype(int)*1000 + x.astype(int)
    heights = np.empty_like(y)
    for k in np.unique(keys):
        i, j = divmod(int(k), 1000)
        mask = keys == k
        heights[mask] = tile(i, j)[np.rint((y[mask]-i)*3600).astype(int), np.rint((x[mask]-j)*3600).astype(int)]
    if np.min(heights) < -500:
        raise ValueError('Missing elevation')
    return heights


def sightline(site, peak):
    a, b, c, d = np.radians([site['lat'], site['lon'], peak['lat'], peak['lon']])
    az = np.arctan2(np.sin(d-b)*np.cos(c), np.cos(a)*np.sin(c)-np.sin(a)*np.cos(c)*np.cos(d-b))
    length = R*np.arccos(np.sin(a)*np.sin(c) + np.cos(a)*np.cos(c)*np.cos(d-b))
    # Skip the nearest three pixels to avoid treating the observer's own DEM cell as a ridge.
    x = np.arange(100, length-30, 25)
    ground = samples(site, az, x)
    origin = max(site['elevation'], float(samples(site, az, np.array([0]))[0])) + 2
    clearance = origin + (peak['elevation']-origin)*x/length - x*(length-x)/(2*R) - ground
    print(site['name'], round(origin), round(length), 'min clearance', round(min(clearance)), 'at', round(x[clearance.argmin()]))
    return dict(distance=round(length/1000, 1), bearing=round(np.degrees(az)%360), clearance=round(min(clearance)))


result = {}
for peak in json.loads((ROOT/'mountains.json').read_text()):
    distances = np.arange(50, 120001, 50)
    # Sunrise and sunset azimuth ranges for these latitudes, sampled at 1 degree.
    profile = {}
    for start in (50, 230):
        angles = np.arange(start, start+81)
        heights = samples(peak, np.radians(angles[:, None]), distances)
        slope = (heights - peak['elevation'] - distances**2/(2*R))/distances
        profile.update(zip(angles.tolist(), np.degrees(np.arctan(slope.max(axis=1))).round(3).tolist()))
    result[peak['id']] = dict(horizon=profile, sites={s['id']: sightline(s, peak) for s in peak['sites']})
(ROOT/'terrain.json').write_text(json.dumps(result, indent=2)+'\n')
