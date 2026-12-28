import React, { useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { DragHandle, StopCard, useStopDrag } from './StopDrag';
import { FlashList } from '@shopify/flash-list';
import { Btn, Field, FieldError, Dialog } from '../Controls';
import EmptyState from '../EmptyState';
import { SearchField, Highlight } from '../Search';
import FullPage, { usePage } from '../Page';
import { Touch } from '../Surface';
import SegmentModeSheet from './SegmentModeSheet';
import { useI18n } from '../../i18n/LanguageContext';
import { useTheme } from '../../theme/ThemeContext';
import { listRoutes, saveRoute, deleteRoute, readRouteSource } from '../../storage/store';
import { notifyDataChanged } from '../../backup/schedule';
import { isPlaceholderName } from '../../utils/travelRules';

const blank = () => ({ id: Math.random().toString(36).slice(2), label: '', arrivalMode: null });
const signature = route => JSON.stringify([route.name.trim(), route.stops.map(s => [s.label.trim(), s.arrivalMode])]);

function Page({ page, title, onClose, children }) {
  const { colors, layout } = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  return (
    <FullPage page={page} onRequestClose={onClose}>
      <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom, backgroundColor: colors.background }}>
        <View style={[s.row, { paddingHorizontal: layout.inset }]}>
          <Touch style={s.tap} onPress={onClose}>
            <Text style={{ color: colors.primaryStrong }}>‹ {t('common_back')}</Text>
          </Touch>
          <Text accessibilityRole="header" style={[s.title, { color: colors.textPrimary }]}>{title}</Text>
        </View>
        {children}
      </View>
    </FullPage>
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
  const [validate, setValidate] = useState(false);
  const added = useRef(null);
  const nameMissing = !draft.name.trim();
  const invalid = draft.stops.findIndex((stop, i) =>
    isPlaceholderName(stop.label.trim()) || (i > 0 && !stop.arrivalMode));
  const [modeIndex, setModeIndex] = useState(null);
  const [focused, setFocused] = useState(null);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const cancel = { text: t('common.cancel'), style: 'cancel' };
  const page = usePage(true, onClose);
  const back = () => {
    if (saving.current || drag.cancel()) return;
    if (signature(draft) === signature(original.current)) {
      page.close();
    } else Alert.alert(t('route_discard'), undefined, [cancel, { text: t('common.confirm'), onPress: page.close }]);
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
  const drag = useStopDrag(draft.stops, move);
  const save = async (allowDuplicate = false) => {
    if (saving.current) return;
    if (nameMissing || invalid >= 0) {
      setValidate(true);
      drag.reveal(nameMissing ? null : draft.stops[invalid].id);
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
    <Page page={page} title={t(initial.id ? 'route_edit' : 'route_new')} onClose={back}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.ScrollView {...drag.scrollProps} pointerEvents={busy ? "none" : "auto"} keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
          {fromHistory && <Text style={{ color: colors.textSecondary }}>
            {t('route_source', { n: initial.stops.length })}
          </Text>}
          <Field clearable editable={!busy} error={validate && nameMissing && t('route_missingName')}
            label={t('route_name')} placeholder={t('route_name')} value={draft.name}
            onChangeText={name => setDraft({ ...draft, name })} />
          {drag.placeholder}
          {draft.stops.map((stop, i) => {
            const label = t('route_stop', { n: i + 1 });
            const missingMode = validate && i > 0 && !stop.arrivalMode;
            const isAdded = added.current === stop.id;
            return <StopCard key={stop.id} index={i} position={drag.position} displacement={drag.displacement} added={isAdded} onLayout={e => {
              drag.measure(stop.id, e.nativeEvent.layout);
              if (added.current === stop.id) {
                added.current = null;
                drag.reveal(stop.id);
              }
            }}
              style={[s.card, { backgroundColor: colors.card }]}>
              <View style={[s.row, { gap: 0 }]}>
                <DragHandle gesture={drag.gesture(i)} label={label + ' ' + t('route_drag')} />
                <View style={{ flexGrow: 1, flexShrink: 1, minWidth: 76, maxWidth: '100%' }}>
                  <Text style={[s.title, { color: colors.textPrimary }]}>{label}</Text>
                  {i > 0 && <Touch style={[s.tap, { alignSelf: 'flex-start' }]} onPress={() => setModeIndex(i)}>
                    <Text style={[s.link, ink, missingMode && { color: colors.err }]}>{t(stop.arrivalMode ? 'mode.' + stop.arrivalMode : 'travel_mode')} ›</Text>
                  </Touch>}
                </View>
                <View style={{ flexDirection: 'row', marginLeft: 'auto' }}>
                  {[-1, 1, 0].map(by => (by ? draft.stops[i + by] : draft.stops.length > 2) ?
                    <Touch key={by} style={s.tap} accessibilityLabel={label + ' ' + t(by < 0 ? 'route_up' : by ? 'route_down' : 'route_remove')}
                      onPress={() => move(i, by)}>
                      <Text style={{ fontSize: 20, color: by ? colors.textPrimary : colors.err }}>{by < 0 ? '↑' : by ? '↓' : '×'}</Text>
                    </Touch> : null)}
                </View>
              </View>
              {missingMode && <FieldError message={t('route_missingMode')} />}
              <Field clearable editable={!busy} autoFocus={isAdded}
                error={validate && isPlaceholderName(stop.label.trim()) && t('route_missingStop')}
                label={label} placeholder={label} value={stop.label} onFocus={() => setFocused(i)}
                onChangeText={text => update(i, { label: text })} />
              {focused === i && places.length > 0 && <View style={s.row}>
                {places.map(place => <Touch key={place} style={s.tap} onPress={() => update(i, { label: place })}>
                  <Text style={ink}>{place}</Text>
                </Touch>)}
              </View>}
            </StopCard>;
          })}
          <View style={s.row}>
            <Btn variant="ghost" disabled={busy} label={t('route_add')} onPress={() => {
              const stop = blank();
              added.current = stop.id;
              setStops([...draft.stops, stop]);
            }} />
            <Btn label={t('common.save')} loading={busy} onPress={() => save()} />
          </View>
        </Animated.ScrollView>
      </GestureHandlerRootView>
      <SegmentModeSheet visible={modeIndex !== null} currentMode={draft.stops[modeIndex]?.arrivalMode}
        onClose={() => setModeIndex(null)} onSelectMode={arrivalMode => {
          update(modeIndex, { arrivalMode });
          setModeIndex(null);
        }} />
    </Page>
  );
}

function RouteProgress({ ratio }) {
  const { colors, reduced } = useTheme();
  const fill = useSharedValue(ratio);
  React.useEffect(() => {
    fill.value = reduced ? ratio : withTiming(ratio, { duration: 350 });
  }, [fill, ratio, reduced]);
  const bar = useAnimatedStyle(() => ({ width: (100 * fill.value) + '%' }));
  return (
    <View style={{ backgroundColor: colors.card, height: 4, borderRadius: 2 }}>
      <Animated.View style={[bar, { height: 4, backgroundColor: colors.travel, borderRadius: 2 }]} />
    </View>
  );
}

export function RouteRow({ onCover, guide, recent, disabled, places, refresh, onStart, onTemporary, onTarget, openOverlay, onRequestOpen, onRequestClose }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const controlled = typeof onRequestOpen === 'function';
  const [routes, setRoutes] = useState(null);
  const [query, setQuery] = useState('');
  const searchable = routes?.length >= 5;
  const term = searchable ? query.trim().toLowerCase() : '';
  const matches = term ? routes.filter(route => route.name.toLowerCase().includes(term)
    || route.stops.some(stop => stop.label.toLowerCase().includes(term))) : routes;
  const closeRoutes = () => {
    setQuery('');
    setRoutes(null);
    if (controlled) onRequestClose?.('routes');
  };
  const routesPage = usePage(!!routes && (!controlled || openOverlay === 'routes'), closeRoutes);
  const [editor, setEditor] = useState(null);
  const [localAdjusting, setLocalAdjusting] = useState(false);
  const adjusting = controlled ? openOverlay === 'adjusting' : localAdjusting;
  const setAdjusting = next => {
    if (controlled) {
      if (next) onRequestOpen('adjusting');
      else onRequestClose?.('adjusting');
    } else {
      setLocalAdjusting(next);
    }
  };
  const covered = !!routes || adjusting;
  React.useEffect(() => {
    onCover?.(covered);
    return () => onCover?.(false);
  }, [covered, onCover]);
  const ink = { color: colors.primaryStrong };
  const loadSeq = useRef(0);
  const load = async () => {
    const seq = ++loadSeq.current;
    try {
      const list = await listRoutes();
      if (seq !== loadSeq.current) return;
      if (list.length < 5) setQuery('');
      setRoutes(list);
    }
    catch {
      if (seq !== loadSeq.current) return;
      if (controlled) onRequestClose?.('routes');
      Alert.alert(t('trip.refreshHint'));
    }
  };
  React.useEffect(() => {
    if (!controlled) return undefined;
    if (openOverlay === 'routes') {
      load();
      return () => { loadSeq.current++; };
    }
    loadSeq.current++;
    setQuery('');
    setRoutes(null);
    setEditor(null);
    return undefined;
  }, [controlled, openOverlay]);
  const openRoutes = () => {
    if (controlled) onRequestOpen('routes');
    else load();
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
    const progress = guide.firstPending + ' / ' + guide.stops.length;
    const next = t('route_next', { place: target.label });
    const skip = guide.nextIndex > guide.firstPending ? t('route_skip', { n: guide.nextIndex - guide.firstPending }) : '';
    return <>
      <Touch disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }}
        accessibilityLabel={[guide.name, t('route_stop', { n: guide.firstPending }) + ' / ' + guide.stops.length, next, skip, t('route_adjust')].filter(Boolean).join(', ')}
        style={[s.next, { backgroundColor: colors.travelTint }]} onPress={() => setAdjusting(true)}>
        <View style={s.row}>
          <Text style={[s.grow, { fontSize: 18, fontWeight: '600', color: colors.textPrimary }]}>{guide.name}</Text>
          <Text style={{ fontSize: 16, fontVariant: ['tabular-nums'], color: colors.travel, fontWeight: '700' }}>{progress}</Text>
        </View>
        <RouteProgress ratio={guide.firstPending / guide.stops.length} />
        <View style={s.row}>
          <Text style={[s.grow, { fontSize: 22, fontWeight: '700', color: colors.travel }]}>{next}</Text>
          <Text style={[s.link, { color: colors.travel }]}>{t('route_adjust')} ›</Text>
        </View>
        {!!skip && <Text style={{ color: colors.travel }}>{skip}</Text>}
      </Touch>
      <Dialog visible={adjusting} sheet onClose={() => setAdjusting(false)}>
        <Text style={[s.title, { color: colors.textPrimary }]}>{t('route_adjust')}</Text>
        {adjusting && guide.stops.map((stop, i) => i >= guide.firstPending && <Btn key={stop.id}
          variant={i === guide.nextIndex ? 'primary' : 'ghost'}
          label={stop.label + (i > guide.firstPending ? ' · ' + t('route_skip', { n: i - guide.firstPending }) : '')}
          onPress={() => { setAdjusting(false); if (i !== guide.nextIndex) onTarget(i); }} />)}
        <Btn variant="ghost" label={t('route_temp')} onPress={() => { setAdjusting(false); onTemporary(); }} />
        <Btn variant="ghost" label={t('route_exit')} onPress={() => { setAdjusting(false); onTarget(null); }} />
      </Dialog>
    </>;
  }
  const create = () => setEditor({ name: '', stops: [blank(), blank()] });
  const start = item => t('route_start', { place: item.stops[0].label });
  return <>
    <View style={s.row}>
      <Touch style={[s.tap, s.grow]} disabled={disabled} accessibilityState={{ disabled }} onPress={openRoutes}>
        <Text style={[s.link, ink]}>{recent ? recent.name + ' · ' + t('route_all') + ' ›' : '＋ ' + t('route_title')}</Text>
      </Touch>
      {recent && <Touch style={s.tap} disabled={disabled} accessibilityState={{ disabled }} accessibilityLabel={start(recent)} onPress={() => onStart(recent)}>
        <Text style={[s.link, { color: colors.travel }]}>{start(recent)}</Text>
      </Touch>}
    </View>
    {routes && <Page page={routesPage} title={t('route_title')} onClose={routesPage.close}>
      {routes.length > 0 && <View style={s.content}>
        {searchable && <SearchField placeholder={t('route_search')} value={query} onChangeText={setQuery} />}
        <Btn variant={matches.length ? 'primary' : 'ghost'} label={t('route_new')} onPress={create} />
      </View>}
      <FlashList data={matches} extraData={term} keyboardShouldPersistTaps="handled"
        ListEmptyComponent={term
          ? <EmptyState icon="search-outline" title={t('history.noMatch')} hint={t('search_hint')}
              action={t('search_clear')} onPress={() => setQuery('')} />
          : <EmptyState primary icon="git-branch-outline" title={t('route_first')} hint={t('route_firstHint')}
              action={t('route_new')} onPress={create} />}
        keyExtractor={item => item.id} contentContainerStyle={{ paddingHorizontal: 16 }}
        renderItem={({ item }) => <View style={[s.card, { backgroundColor: colors.card, marginBottom: 12 }]}>
          <Text style={[s.title, { color: colors.textPrimary }]}><Highlight text={item.name} query={term} /></Text>
          <Text style={{ color: colors.textSecondary }}><Highlight text={item.stops.map(s => s.label).join(' → ')} query={term} /></Text>
          <View style={s.row}>
            <Touch style={[s.tap, s.grow]} onPress={() => { closeRoutes(); onStart(item); }}>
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
  next: { padding: 14, gap: 8, borderRadius: 18 },
  tap: { minHeight: 48, minWidth: 48, maxWidth: '100%', alignItems: 'center', justifyContent: 'center' },
  grow: { flexGrow: 1, flexShrink: 1, alignItems: 'flex-start' },
  link: { fontSize: 14, fontWeight: '600' },
  title: { fontSize: 17, fontWeight: '600', flexGrow: 1, flexShrink: 1 },
});
