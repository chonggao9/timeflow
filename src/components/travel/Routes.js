import React, { useRef, useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { Btn, Field, Dialog } from '../Controls';
import { Touch } from '../Surface';
import SegmentModeSheet from './SegmentModeSheet';
import { useI18n } from '../../i18n/LanguageContext';
import { useTheme } from '../../theme/ThemeContext';
import { listRoutes, saveRoute, deleteRoute, readRouteSource } from '../../storage/store';
import { notifyDataChanged } from '../../backup/schedule';
import { isPlaceholderName } from '../../utils/travelRules';

const blank = () => ({ id: Math.random().toString(36).slice(2), label: '', arrivalMode: null });
const signature = route => JSON.stringify([route.name.trim(), route.stops.map(s => [s.label.trim(), s.arrivalMode])]);

function Page({ title, onClose, children }) {
  const { colors, layout } = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible statusBarTranslucent onRequestClose={onClose} animationType="none">
      <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom, backgroundColor: colors.background }}>
        <View style={[s.row, { paddingHorizontal: layout.inset }]}>
          <Touch style={s.tap} onPress={onClose}>
            <Text style={{ color: colors.primaryStrong }}>‹ {t('common_back')}</Text>
          </Touch>
          <Text accessibilityRole="header" style={[s.title, { color: colors.textPrimary }]}>{title}</Text>
        </View>
        {children}
      </View>
    </Modal>
  );
}

export function SaveRoute({ tripId, onEditRoute }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [source, setSource] = useState(null);
  const reading = useRef(false);
  const open = async () => {
    if (reading.current) return;
    reading.current = true;
    try {
      const draft = await readRouteSource(tripId);
      if (onEditRoute) onEditRoute(draft);
      else setSource(draft);
    } catch (e) {
      Alert.alert(t(e.message === 'ROUTE_INACTIVE_REQUIRED' ? 'route_endFirst' : 'trip.refreshHint'));
    } finally {
      reading.current = false;
    }
  };
  return <>
    <Touch style={s.tap} onPress={open}>
      <Text style={[s.link, { color: colors.primaryStrong }]}>{t('route_save')}</Text>
    </Touch>
    {source && <RouteEditor initial={source} sourceTripId={tripId} fromHistory onClose={() => setSource(null)} />}
  </>;
}

export function RouteEditor({ initial, places = [], fromHistory, sourceTripId, onClose }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [draft, setDraft] = useState(() => initial.stops.length === 1
    ? { ...initial, stops: [...initial.stops, blank()] } : initial);
  const original = useRef(draft);
  const [modeIndex, setModeIndex] = useState(null);
  const [focused, setFocused] = useState(null);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const cancel = { text: t('common.cancel'), style: 'cancel' };
  const back = () => {
    if (saving.current) return;
    if (signature(draft) === signature(original.current)) {
      onClose();
    } else Alert.alert(t('route_discard'), undefined, [cancel, { text: t('common.confirm'), onPress: () => onClose() }]);
  };
  const setStops = stops => setDraft({ ...draft, stops });
  const update = (idx, data) => setStops(draft.stops.map((stop, i) => i === idx ? { ...stop, ...data } : stop));
  const move = (idx, by) => {
    const stops = draft.stops.slice();
    const [stop] = stops.splice(idx, 1);
    if (by) stops.splice(idx + by, 0, stop);
    stops[0] = { ...stops[0], arrivalMode: null };
    setFocused(null);
    setStops(stops);
  };
  const save = async (allowDuplicate = false) => {
    if (saving.current) return;
    if (!draft.name.trim() || draft.stops.some((stop, i) =>
      isPlaceholderName(stop.label.trim()) || (i && !stop.arrivalMode))) {
      Alert.alert(t('route_required'));
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      if (!allowDuplicate) {
        const key = signature(draft);
        const same = (await listRoutes()).find(r => r.id !== draft.id && signature(r) === key);
        if (same) {
          Alert.alert(t('route_duplicate'), same.name + '\n' + same.stops.map(s => s.label).join(' → '),
            [cancel, { text: t('route_copy'), onPress: () => save(true) }]);
          return;
        }
      }
      await saveRoute(draft, sourceTripId);
      notifyDataChanged();
      onClose(true);
    } catch {
      Alert.alert(t('home.failBody'), t('trip.refreshHint'));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const ink = { color: colors.primaryStrong };
  return (
    <Page title={t(initial.id ? 'route_edit' : 'route_new')} onClose={back}>
      <ScrollView pointerEvents={busy ? "none" : "auto"} keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
        {fromHistory && <Text style={{ color: colors.textSecondary }}>
          {t('route_source', { n: initial.stops.length })}
        </Text>}
        <Field editable={!busy} label={t('route_name')} placeholder={t('route_name')} value={draft.name}
          onChangeText={name => setDraft({ ...draft, name })} />
        {draft.stops.map((stop, i) => {
          const label = t('route_stop', { n: i + 1 });
          return <View key={stop.id} style={[s.card, { backgroundColor: colors.card }]}>
            <View style={s.row}>
              <Text style={[s.title, { color: colors.textPrimary }]}>{label}</Text>
              {i > 0 && <Touch style={s.tap} onPress={() => setModeIndex(i)}>
                <Text style={[s.link, ink]}>{t(stop.arrivalMode ? 'mode.' + stop.arrivalMode : 'travel_mode')} ›</Text>
              </Touch>}
              {[-1, 1, 0].map(by => (by ? draft.stops[i + by] : draft.stops.length > 2) ?
                <Touch key={by} style={s.tap} accessibilityLabel={label + ' ' + t(by < 0 ? 'route_up' : by ? 'route_down' : 'route_remove')}
                  onPress={() => move(i, by)}>
                  <Text style={{ fontSize: 20, color: by ? colors.textPrimary : colors.err }}>{by < 0 ? '↑' : by ? '↓' : '×'}</Text>
                </Touch> : null)}
            </View>
            <Field editable={!busy} label={label} placeholder={label} value={stop.label} onFocus={() => setFocused(i)}
              onChangeText={text => update(i, { label: text })} />
            {focused === i && places.length > 0 && <View style={s.row}>
              {places.map(place => <Touch key={place} style={s.tap} onPress={() => update(i, { label: place })}>
                <Text style={ink}>{place}</Text>
              </Touch>)}
            </View>}
          </View>;
        })}
        <View style={s.row}>
          <Btn variant="ghost" disabled={busy} label={t('route_add')} onPress={() => setStops([...draft.stops, blank()])} />
          <Btn label={t('common.save')} loading={busy} onPress={() => save()} />
        </View>
      </ScrollView>
      {modeIndex !== null && <SegmentModeSheet visible currentMode={draft.stops[modeIndex].arrivalMode}
        onClose={() => setModeIndex(null)} onSelectMode={arrivalMode => {
          update(modeIndex, { arrivalMode });
          setModeIndex(null);
        }} />}
    </Page>
  );
}

export function RouteRow({ guide, recent, disabled, places, refresh, onStart, onTemporary, onTarget }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [routes, setRoutes] = useState(null);
  const [editor, setEditor] = useState(null);
  const [adjusting, setAdjusting] = useState(false);
  const ink = { color: colors.primaryStrong };
  const load = async () => {
    try { setRoutes(await listRoutes()); }
    catch { Alert.alert(t('trip.refreshHint')); }
  };
  const changed = () => { load(); refresh(true); };
  const remove = route => Alert.alert(route.name, t('route_delete'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('common.delete'), style: 'destructive', onPress: async () => {
      try {
        await deleteRoute(route);
        notifyDataChanged();
        changed();
      } catch { Alert.alert(t('trip.refreshHint')); }
    } },
  ]);
  if (guide) {
    const target = guide.stops[guide.nextIndex];
    return <>
      <Touch disabled={disabled} accessibilityState={{ disabled }} style={[s.row, s.tap, s.next, { backgroundColor: colors.travelTint }]} onPress={() => setAdjusting(true)}>
        <Text style={[s.grow, { color: colors.travel }]}>{guide.name} · <Text style={s.link}>{t('route_next', { place: target.label })}</Text></Text>
        <Text style={[s.link, { color: colors.travel }]}>{t('route_adjust')} ›</Text>
      </Touch>
      {adjusting && <Dialog visible sheet onClose={() => setAdjusting(false)}>
        <Text style={[s.title, { color: colors.textPrimary }]}>{t('route_adjust')}</Text>
        {guide.stops.map((stop, i) => i >= guide.firstPending && <Btn key={stop.id}
          variant={i === guide.nextIndex ? 'primary' : 'ghost'}
          label={stop.label + (i > guide.firstPending ? ' · ' + t('route_skip', { n: i - guide.firstPending }) : '')}
          onPress={() => { setAdjusting(false); if (i !== guide.nextIndex) onTarget(i); }} />)}
        <Btn variant="ghost" label={t('route_temp')} onPress={() => { setAdjusting(false); onTemporary(); }} />
        <Btn variant="ghost" label={t('route_exit')} onPress={() => { setAdjusting(false); onTarget(null); }} />
      </Dialog>}
    </>;
  }
  const start = item => t('route_start', { place: item.stops[0].label });
  return <>
    <View style={s.row}>
      <Touch style={[s.tap, s.grow]} disabled={disabled} accessibilityState={{ disabled }} onPress={load}>
        <Text style={[s.link, ink]}>{recent ? recent.name + ' · ' + t('route_all') + ' ›' : '＋ ' + t('route_title')}</Text>
      </Touch>
      {recent && <Touch style={s.tap} disabled={disabled} accessibilityState={{ disabled }} accessibilityLabel={start(recent)} onPress={() => onStart(recent)}>
        <Text style={[s.link, { color: colors.travel }]}>{start(recent)}</Text>
      </Touch>}
    </View>
    {routes && <Page title={t('route_title')} onClose={() => setRoutes(null)}>
      <View style={s.content}><Btn label={t('route_new')} onPress={() => setEditor({ name: '', stops: [blank(), blank()] })} /></View>
      <FlashList data={routes} keyExtractor={item => item.id} contentContainerStyle={{ paddingHorizontal: 16 }}
        renderItem={({ item }) => <View style={[s.card, { backgroundColor: colors.card, marginBottom: 12 }]}>
          <Text style={[s.title, { color: colors.textPrimary }]}>{item.name}</Text>
          <Text style={{ color: colors.textSecondary }}>{item.stops.map(s => s.label).join(' → ')}</Text>
          <View style={s.row}>
            <Touch style={[s.tap, s.grow]} onPress={() => { setRoutes(null); onStart(item); }}>
              <Text style={[s.link, ink]}>{start(item)}</Text>
            </Touch>
            <Touch style={s.tap} onPress={() => setEditor(item)}><Text style={ink}>{t('route_edit')}</Text></Touch>
            <Touch style={s.tap} onPress={() => remove(item)}><Text style={{ color: colors.err }}>{t('route_remove')}</Text></Touch>
          </View>
        </View>} />
      {editor && <RouteEditor initial={editor} places={places} onClose={saved => {
        setEditor(null);
        if (saved) changed();
      }} />}
    </Page>}
  </>;
}

const s = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  card: { borderRadius: 16, padding: 14, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  next: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 },
  tap: { minHeight: 48, minWidth: 48, maxWidth: '100%', alignItems: 'center', justifyContent: 'center' },
  grow: { flexGrow: 1, flexShrink: 1, alignItems: 'flex-start' },
  link: { fontSize: 14, fontWeight: '600' },
  title: { fontSize: 17, fontWeight: '600', flexGrow: 1, flexShrink: 1 },
});
