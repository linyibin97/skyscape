'use client';

import { DEFAULT_LOCATIONS } from '@/lib/presets';
import {
  exportSubscriptionsJson,
  isSameCoordinate,
  loadPreferredModel,
  loadSubscriptions,
  makeLocationId,
  parseImportedSubscriptions,
  savePreferredModel,
  saveSubscriptions,
} from '@/lib/storage/subscriptions';
import type { SubscribedLocation, WeatherModel } from '@/types/weather';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

interface AddSubscriptionInput {
  name: string;
  region?: string;
  lat: number;
  lon: number;
  elevation?: number;
  customElevation?: number;
}

interface SkyScapeContextValue {
  hydrated: boolean;
  subscriptions: SubscribedLocation[];
  model: WeatherModel;
  setModel: (model: WeatherModel) => void;
  addSubscription: (input: AddSubscriptionInput) => SubscribedLocation;
  removeSubscription: (id: string) => void;
  updateSubscription: (
    id: string,
    patch: Partial<Pick<SubscribedLocation, 'name' | 'region' | 'customElevation' | 'elevation'>>
  ) => void;
  restoreDefaults: () => void;
  findByCoord: (lat: number, lon: number) => SubscribedLocation | undefined;
  exportJson: () => string;
  importJson: (raw: string, mode?: 'merge' | 'replace') => number;
}

const SkyScapeContext = createContext<SkyScapeContextValue | null>(null);

export function SkyScapeProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [subscriptions, setSubscriptions] = useState<SubscribedLocation[]>([]);
  const [model, setModelState] = useState<WeatherModel>('best_match');

  useEffect(() => {
    setSubscriptions(loadSubscriptions());
    setModelState(loadPreferredModel());
    setHydrated(true);
  }, []);

  const setModel = useCallback((nextModel: WeatherModel) => {
    setModelState(nextModel);
    savePreferredModel(nextModel);
  }, []);

  const addSubscription = useCallback((input: AddSubscriptionInput): SubscribedLocation => {
    const newLoc: SubscribedLocation = {
      id: makeLocationId(input.lat, input.lon),
      name: input.name.trim() || `观景点 (${input.lat.toFixed(2)}, ${input.lon.toFixed(2)})`,
      region: input.region?.trim() || undefined,
      lat: Number(input.lat.toFixed(4)),
      lon: Number(input.lon.toFixed(4)),
      elevation: input.elevation,
      customElevation: input.customElevation,
      createdAt: new Date().toISOString(),
    };
    setSubscriptions((prev) => {
      const existing = prev.find(
        (p) => p.id === newLoc.id || isSameCoordinate(p, newLoc, 0.005)
      );
      const next = existing
        ? prev.map((p) => (p.id === existing.id ? { ...p, ...newLoc, id: existing.id } : p))
        : [newLoc, ...prev];
      saveSubscriptions(next);
      return next;
    });
    return newLoc;
  }, []);

  const removeSubscription = useCallback((id: string) => {
    setSubscriptions((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveSubscriptions(next);
      return next;
    });
  }, []);

  const updateSubscription = useCallback(
    (
      id: string,
      patch: Partial<Pick<SubscribedLocation, 'name' | 'region' | 'customElevation' | 'elevation'>>
    ) => {
      setSubscriptions((prev) => {
        const next = prev.map((item) =>
          item.id === id ? { ...item, ...patch } : item
        );
        saveSubscriptions(next);
        return next;
      });
    },
    []
  );

  const restoreDefaults = useCallback(() => {
    setSubscriptions(DEFAULT_LOCATIONS);
    saveSubscriptions(DEFAULT_LOCATIONS);
  }, []);

  const findByCoord = useCallback(
    (lat: number, lon: number) =>
      subscriptions.find((s) => isSameCoordinate(s, { lat, lon }, 0.008)),
    [subscriptions]
  );

  const exportJson = useCallback(
    () => exportSubscriptionsJson(subscriptions),
    [subscriptions]
  );

  const importJson = useCallback((raw: string, mode: 'merge' | 'replace' = 'merge') => {
    const incoming = parseImportedSubscriptions(raw);
    let count = incoming.length;
    setSubscriptions((prev) => {
      let next: SubscribedLocation[];
      if (mode === 'replace') {
        next = incoming;
      } else {
        const map = new Map<string, SubscribedLocation>();
        for (const p of prev) map.set(p.id, p);
        for (const inc of incoming) map.set(inc.id, inc);
        next = Array.from(map.values());
        count = next.length;
      }
      saveSubscriptions(next);
      return next;
    });
    return count;
  }, []);

  const value = useMemo<SkyScapeContextValue>(
    () => ({
      hydrated,
      subscriptions,
      model,
      setModel,
      addSubscription,
      removeSubscription,
      updateSubscription,
      restoreDefaults,
      findByCoord,
      exportJson,
      importJson,
    }),
    [
      hydrated,
      subscriptions,
      model,
      setModel,
      addSubscription,
      removeSubscription,
      updateSubscription,
      restoreDefaults,
      findByCoord,
      exportJson,
      importJson,
    ]
  );

  return <SkyScapeContext.Provider value={value}>{children}</SkyScapeContext.Provider>;
}

export function useSubscriptions() {
  const ctx = useContext(SkyScapeContext);
  if (!ctx) {
    throw new Error('useSubscriptions must be used inside SkyScapeProvider');
  }
  return ctx;
}
