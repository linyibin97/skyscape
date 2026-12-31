'use client';

import { BASEMAP_OPTIONS } from '@/lib/presets';
import type { BasemapId, SubscribedLocation } from '@/types/weather';
import L from 'leaflet';
import React, { useEffect, useRef } from 'react';

export interface LeafletMapClientProps {
  center: { lat: number; lon: number };
  zoom: number;
  basemap: BasemapId;
  subscriptions: SubscribedLocation[];
  probeCoord: { lat: number; lon: number } | null;
  onSelectCoord: (lat: number, lon: number) => void;
  onSelectSubscription: (loc: SubscribedLocation) => void;
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export default function LeafletMapClient({
  center,
  zoom,
  basemap,
  subscriptions,
  probeCoord,
  onSelectCoord,
  onSelectSubscription,
}: LeafletMapClientProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const labelLayerRef = useRef<L.TileLayer | null>(null);
  const subLayerRef = useRef<L.LayerGroup | null>(null);
  const probeMarkerRef = useRef<L.Marker | null>(null);
  const onSelectCoordRef = useRef(onSelectCoord);
  const onSelectSubRef = useRef(onSelectSubscription);

  useEffect(() => {
    onSelectCoordRef.current = onSelectCoord;
  }, [onSelectCoord]);

  useEffect(() => {
    onSelectSubRef.current = onSelectSubscription;
  }, [onSelectSubscription]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lon],
      zoom,
      zoomControl: false,
      worldCopyJump: true,
    });

    L.control.zoom({ position: 'bottomleft' }).addTo(map);

    const subGroup = L.layerGroup().addTo(map);
    subLayerRef.current = subGroup;

    map.on('click', (e: L.LeafletMouseEvent) => {
      onSelectCoordRef.current(e.latlng.lat, e.latlng.lng);
    });

    mapRef.current = map;

    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
    }, 120);

    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      labelLayerRef.current = null;
      subLayerRef.current = null;
      probeMarkerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const option = BASEMAP_OPTIONS.find((b) => b.id === basemap) ?? BASEMAP_OPTIONS[0];
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    if (labelLayerRef.current) {
      map.removeLayer(labelLayerRef.current);
      labelLayerRef.current = null;
    }
    tileLayerRef.current = L.tileLayer(option.url, {
      attribution: option.attribution,
      maxZoom: option.maxZoom,
    }).addTo(map);
    tileLayerRef.current.bringToBack();
    if (option.overlayUrl) {
      labelLayerRef.current = L.tileLayer(option.overlayUrl, {
        maxZoom: option.maxZoom,
        opacity: 0.9,
      }).addTo(map);
    }
  }, [basemap]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const cur = map.getCenter();
    const dist = Math.hypot(cur.lat - center.lat, cur.lng - center.lon);
    if (dist > 0.005) {
      map.flyTo([center.lat, center.lon], Math.max(map.getZoom(), zoom), {
        duration: 0.75,
      });
    }
  }, [center.lat, center.lon, zoom]);

  // Organic warm-paper markers (Bark + Terracotta/Cream, NO pure black)
  useEffect(() => {
    const group = subLayerRef.current;
    if (!group) return;
    group.clearLayers();

    for (const loc of subscriptions) {
      const icon = L.divIcon({
        className: 'skyscape-sub-marker',
        html: `<div style="display:flex;align-items:center;gap:5px;width:max-content;transform:translate(-7px,-7px);white-space:nowrap;pointer-events:auto;">
          <span style="display:inline-flex;flex-shrink:0;width:14px;height:14px;border-radius:60% 40% 55% 45% / 45% 55% 45% 55%;background:#d4a373;border:2px solid #5c4033;"></span>
          <span style="background:rgba(250,246,241,0.94);color:#5c4033;border:1px solid rgba(92,64,51,0.22);padding:2px 9px;border-radius:999px;font-size:12px;font-weight:500;box-shadow:0 4px 14px rgba(92,64,51,0.12);">${escapeHtml(loc.name)}</span>
        </div>`,
        iconSize: [18, 18],
        iconAnchor: [0, 0],
      });

      const marker = L.marker([loc.lat, loc.lon], { icon });
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        onSelectSubRef.current(loc);
      });
      marker.addTo(group);
    }
  }, [subscriptions]);

  // Organic pulsing sage probe marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!probeCoord) {
      if (probeMarkerRef.current) {
        map.removeLayer(probeMarkerRef.current);
        probeMarkerRef.current = null;
      }
      return;
    }

    const icon = L.divIcon({
      className: 'skyscape-probe-marker',
      html: `<div style="position:relative;width:26px;height:26px;">
        <div class="probe-pulse-ring"></div>
        <div style="position:absolute;inset:5px;border-radius:58% 42% 54% 46% / 46% 56% 44% 54%;background:#5c4033;border:2.5px solid #faf6f1;"></div>
      </div>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
    });

    if (probeMarkerRef.current) {
      probeMarkerRef.current.setLatLng([probeCoord.lat, probeCoord.lon]);
    } else {
      probeMarkerRef.current = L.marker([probeCoord.lat, probeCoord.lon], {
        icon,
        zIndexOffset: 1000,
      }).addTo(map);
    }
  }, [probeCoord]);

  return <div ref={containerRef} className="h-full w-full" />;
}
