import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import Constants from 'expo-constants';
import MapView, { PROVIDER_GOOGLE, Marker, Polyline } from 'react-native-maps';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';
import { formatLocalTime } from '../../utils/dateUtils';
import { isPlaceholderName } from '../../utils/travelRules';
import { Touch } from '../Surface';

export const mapsEnabled = Constants.expoConfig?.extra?.googleMapsEnabled === true;

export function validPoints(records) {
  return (records || []).map((p, stopIndex) => ({ ...p, stopIndex })).filter(p => Number.isFinite(p.lat) && Math.abs(p.lat) <= 90
    && Number.isFinite(p.lng) && Math.abs(p.lng) <= 180);
}

function regionOf(pts) {
  const lats = pts.map(p => p.lat);
  const lngs = pts.map(p => p.lng);
  const lat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const lng = (Math.min(...lngs) + Math.max(...lngs)) / 2;
  const latDelta = Math.max((Math.max(...lats) - Math.min(...lats)) * 1.4, 0.01);
  const lngDelta = Math.max((Math.max(...lngs) - Math.min(...lngs)) * 1.4, 0.01);
  return { latitude: lat, longitude: lng, latitudeDelta: latDelta, longitudeDelta: lngDelta };
}

// 缺少定位的站点会断开轨迹，保留原站序。
export function routeSegments(points, values) {
  const segments = [];
  points.forEach((point, i) => {
    if (!i || point.stopIndex !== points[i - 1].stopIndex + 1) segments.push([]);
    segments[segments.length - 1].push(values[i]);
  });
  return segments.filter(segment => segment.length > 1);
}

export default function TripMap({ offline = false, ...props }) {
  if (offline) return props.children;
  return <GoogleTripMap {...props} />;
}

export function GoogleTripMap({ points, preview = false, children, footer = null, onOpen }) {
  const { colors, isDark } = useTheme();
  const { t } = useI18n();
  const ref = useRef(null);
  const [state, setState] = useState(mapsEnabled ? 'loading' : 'missing');
  const coords = useMemo(() => points.map(p => ({ latitude: p.lat, longitude: p.lng })), [points]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (state !== 'loading') return;
    const timer = setTimeout(() => {
      setReady(false);
      setState('failed');
    }, 12000);
    return () => clearTimeout(timer);
  }, [state]);

  useEffect(() => {
    if (!ready || !ref.current) return;
    const padding = { top: 48, bottom: 24, left: 32, right: 32 };
    if (coords.length === 1 || coords.every(c => c.latitude === coords[0].latitude && c.longitude === coords[0].longitude)) {
      ref.current.animateToRegion(regionOf(points), 0);
    } else {
      ref.current.fitToCoordinates(coords, { edgePadding: padding, animated: false });
    }
  }, [ready, coords, points]);

  const fallback = state === 'failed' || state === 'missing';
  return (
    <View style={{ flex: 1 }}>
      {state !== 'loaded' && (
        <View style={{ zIndex: 1, ...(fallback ? {} : { position: 'absolute', top: 4 }), alignSelf: 'center', maxWidth: '94%', flexDirection: 'row',
          alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14, backgroundColor: colors.card }}>
          {state === 'loading' && <ActivityIndicator size="small" color={colors.primaryStrong} />}
          <Text accessibilityLiveRegion="polite" style={{ flexShrink: 1, fontSize: 13, color: colors.textPrimary }}>
            {t(state === 'loading' ? 'map.loading' : state === 'missing' ? 'map.missing' : 'map.gmsNotice')}
          </Text>
          {state === 'failed' && (
            <Touch accessibilityRole="button" onPress={() => setState('loading')}
              style={{ minHeight: 48, minWidth: 48, justifyContent: 'center' }}>
              <Text style={{ color: colors.primaryStrong, fontWeight: '600' }}>{t('dataBackup.btnRetry')}</Text>
            </Touch>
          )}
        </View>
      )}
      {fallback ? children : (
        <MapView ref={ref} style={{ flex: 1 }} provider={PROVIDER_GOOGLE}
          userInterfaceStyle={isDark ? 'dark' : 'light'} initialRegion={regionOf(points)}
          onPress={onOpen} onMarkerPress={onOpen}
          scrollEnabled={!preview} zoomEnabled={!preview} rotateEnabled={!preview}
          pitchEnabled={!preview} toolbarEnabled={false} zoomControlEnabled={false}
          onMapReady={() => setReady(true)}
          onMapLoaded={() => setState(current => current === 'loading' ? 'loaded' : current)}>
          {routeSegments(points, coords).map((line, i) => (
            <Polyline key={i} coordinates={line} strokeColor={colors.primary} strokeWidth={4} />
          ))}
          {points.map((p, i) => (
            <Marker key={p.id || i} coordinate={coords[i]}
              pinColor={p.stopIndex === 0 ? colors.success : colors.primaryStrong}
              title={isPlaceholderName(p.locationName) ? t('common.unnamed') : p.locationName}
              description={formatLocalTime(p.timestamp)} />
          ))}
        </MapView>
      )}
      {!fallback && footer}
    </View>
  );
}
