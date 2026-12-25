import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import Svg from 'react-native-svg';
import { Station, TrailLine } from './TrailMotion';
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

export function splitTrail(points, coords, growingId) {
  const last = points.length - 1;
  const grow = growingId && last > 0 && points[last].id === growingId &&
    points[last].stopIndex === points[last - 1].stopIndex + 1;
  return {
    fixed: routeSegments(grow ? points.slice(0, last) : points, coords),
    growing: grow ? coords.slice(-2) : null,
  };
}

// 预览禁止平移缩放，原生地图只需在视口变化时投影末段，动画在 UI 线程绘制。
function PreviewTrail({ map, coords, colors, growingId, connected, breathe, viewport, onTrailStart, onTrailFailure }) {
  const [position, setPosition] = useState(null);
  const last = coords[coords.length - 1];
  const previous = connected ? coords[coords.length - 2] : null;
  useEffect(() => {
    let live = true;
    const view = map.current;
    if (!view) return;
    Promise.all([view.pointForCoordinate(last), previous && view.pointForCoordinate(previous)])
      .then(([to, from]) => {
        if (!live) return;
        setPosition({ to, from, last, previous });
        if (growingId && (!to || (previous && !from))) onTrailFailure(growingId);
      }).catch(() => {
        if (!live) return;
        setPosition(null);
        if (growingId) onTrailFailure(growingId);
      });
    return () => { live = false; };
  }, [last, previous, viewport, map, growingId, onTrailFailure]);
  if (!position?.to || position.last.latitude !== last.latitude || position.last.longitude !== last.longitude) return null;
  if (previous && (position.previous?.latitude !== previous.latitude ||
    position.previous?.longitude !== previous.longitude)) return null;
  const { to, from } = position;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <Svg width="100%" height="100%">
        {!!growingId && connected && from && <TrailLine key={growingId} from={from} to={to} colors={colors} />}
        <Station x={to.x} y={to.y} colors={colors} breathe={breathe} arriving={growingId} onTrailStart={onTrailStart} />
      </Svg>
    </View>
  );
}

export default function TripMap({ offline = false, ...props }) {
  if (offline) return props.children;
  return <GoogleTripMap {...props} />;
}

export function GoogleTripMap({ points, preview = false, growingId = null, current = false, breathe = false, onTrailStart, onTrailFailure, children, footer = null, onOpen }) {
  const { colors, isDark } = useTheme();
  const { t } = useI18n();
  const ref = useRef(null);
  const [state, setState] = useState(mapsEnabled ? 'loading' : 'missing');
  const coords = useMemo(() => points.map(p => ({ latitude: p.lat, longitude: p.lng })), [points]);
  const [viewport, setViewport] = useState(0);
  const shownOnBackdrop = useRef(null);
  const arrival = preview && state === 'loaded' && growingId !== shownOnBackdrop.current ? growingId : null;
  const { fixed, growing } = splitTrail(points, coords, arrival);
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
          onRegionChangeComplete={preview ? () => setViewport(value => value + 1) : undefined}
          onMapReady={() => setReady(true)}
          onMapLoaded={() => {
            if (state === 'loading') shownOnBackdrop.current = growingId;
            setState(current => current === 'loading' ? 'loaded' : current);
          }}>
          {fixed.map((line, i) => <Polyline key={'rim' + i} coordinates={line} strokeColor={colors.card} strokeWidth={8} />)}
          {fixed.map((line, i) => <Polyline key={'path' + i} coordinates={line} strokeColor={colors.travel} strokeWidth={4} zIndex={1} />)}
          {points.map((p, i) => (
            <Marker key={preview ? (p.id || i) + ':' + isDark : p.id || i} coordinate={coords[i]}
              anchor={preview ? { x: 0.5, y: 0.5 } : undefined}
              tracksViewChanges={!preview}
              pinColor={p.stopIndex === 0 ? colors.success : colors.travel}
              title={isPlaceholderName(p.locationName) ? t('common.unnamed') : p.locationName}
              description={formatLocalTime(p.timestamp)}>
              {preview && <View style={{ width: 12, height: 12, borderRadius: 6, borderWidth: 3,
                borderColor: colors.travel, backgroundColor: p.stopIndex === 0 ? colors.travel : colors.card }} />}
            </Marker>
          ))}
        </MapView>
      )}
      {preview && state === 'loading' && (
        <View pointerEvents="none" importantForAccessibility="no-hide-descendants"
          style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: colors.land }}>
          {children}
        </View>
      )}
      {preview && state === 'loaded' && (current || growingId) && (
        <PreviewTrail map={ref} coords={coords} viewport={viewport} colors={colors} breathe={breathe && current}
          onTrailStart={onTrailStart} onTrailFailure={onTrailFailure} growingId={arrival} connected={!!growing} />
      )}
      {!fallback && footer}
    </View>
  );
}
