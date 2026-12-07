import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { DEFAULT_CITY_COORDS, type IndianLocationSelection } from '@/domain/location';

const STORAGE_KEY = 'workdo_selected_location_v1';

const FALLBACK_LOCATION: IndianLocationSelection = {
  label: 'Indiranagar, Bengaluru',
  locality: 'Indiranagar',
  city: 'Bengaluru',
  state: 'Karnataka',
  pinCode: '560038',
  coordinates: DEFAULT_CITY_COORDS.Bengaluru.coords,
};

interface LocationContextValue {
  selectedLocation: IndianLocationSelection;
  gpsLoading: boolean;
  setSelectedLocation: (loc: IndianLocationSelection) => Promise<void>;
  detectCurrentLocation: () => Promise<IndianLocationSelection | null>;
}

const LocationContext = createContext<LocationContextValue>({
  selectedLocation: FALLBACK_LOCATION,
  gpsLoading: false,
  setSelectedLocation: async () => {},
  detectCurrentLocation: async () => null,
});

export function LocationProvider({ children }: { children: React.ReactNode }) {
  const [selectedLocation, setLocState] = useState<IndianLocationSelection>(FALLBACK_LOCATION);
  const [gpsLoading, setGpsLoading] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as IndianLocationSelection;
        if (parsed?.city && parsed?.pinCode) {
          setLocState(parsed);
        }
      })
      .catch(() => {});
  }, []);

  const setSelectedLocation = useCallback(async (loc: IndianLocationSelection) => {
    setLocState(loc);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(loc)).catch(() => {});
  }, []);

  const detectCurrentLocation = useCallback(async () => {
    setGpsLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        return null;
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const coords = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      };

      const geocoded = await Location.reverseGeocodeAsync(coords).catch(() => []);
      const place = geocoded[0];

      const city = place?.city || place?.subregion || 'Bengaluru';
      const locality = place?.district || place?.street || place?.name || city;
      const state = place?.region || 'Karnataka';
      const pinCode =
        place?.postalCode && /^[1-9]\d{5}$/.test(place.postalCode)
          ? place.postalCode
          : '560001';

      const detected: IndianLocationSelection = {
        label: `${locality}, ${city}`,
        locality,
        city,
        state,
        pinCode,
        coordinates: coords,
      };
      await setSelectedLocation(detected);
      return detected;
    } finally {
      setGpsLoading(false);
    }
  }, [setSelectedLocation]);

  return (
    <LocationContext.Provider
      value={{
        selectedLocation,
        gpsLoading,
        setSelectedLocation,
        detectCurrentLocation,
      }}
    >
      {children}
    </LocationContext.Provider>
  );
}

export function useUserLocation() {
  return useContext(LocationContext);
}

