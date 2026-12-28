const test = require('node:test');
const assert = require('node:assert/strict');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const { translate, translations } = require('../src/i18n/translations.js');
const ts = (day, hour = 0) => +new Date(2026, 11, day, hour);
const jsx = (type, props) => ({ type, props });

function reviewMotion(dark = false, reduced = true) {
  const times = [], delays = [];
  const seen = { current: { day: false, week: false } };
  const motion = loadWithAdapters('src/components/insights/ReviewMotion.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: { useRef: () => seen, useLayoutEffect: fn => fn() },
    '@expo/vector-icons': { Ionicons: 'icon' },
    'react-native': { View: 'view', Text: 'text', StyleSheet: { create: x => x } },
    'react-native-reanimated': {
      Text: 'text', View: 'view', Easing: { linear: x => x }, useSharedValue: value => ({ value }),
      useAnimatedStyle: fn => fn,
      withDelay(ms, animation) { delays.push(ms); return animation; },
      withTiming(value, { duration }) { times.push(duration); return value; },
    },
    '../../theme/ThemeContext': { useTheme: () => ({ colors: require('../src/theme.js').createThemeColors(dark), reduced }) },
    '../Surface': { Touch: 'touch', Gradient: 'gradient' }, './TrendBars': { barScale: () => 1 },
  });
  return { ...motion, times, delays };
}
const timeline = [reviewMotion().TimelineEvent, reviewMotion(true).TimelineEvent];

function fixture(lang = 'zh', width = 320, fontScale = 1.4, dark = false) {
  let cursor, tree;
  const slots = [];
  const calls = [];
  const props = {
    initialPeriod: 'week', now: ts(16, 16), status: 'ready',
    focusSessions: [{ timestamp: ts(16, 10), duration: 3600, goalName: '阅读', id: 'f', partial: true }],
    records: [8, 9].map(hour => ({ timestamp: ts(16, hour), tripId: 'trip', id: String(hour), locationName: '站' + hour })),
    refresh: () => calls.push('refresh'), onClose: () => calls.push('close'),
    onNavigate: target => calls.push(target), onTrip: trip => calls.push(trip.tripId),
  };
  const { default: Review } = loadWithAdapters('src/components/insights/TimeReview.js', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      useRef(value) { const i = cursor++; return slots[i] ||= { current: value }; }, useEffect(fn) {
        if (String(fn).includes('getCurrentTripId')) {
          const cleanup = fn();
          cleanup?.();
        }
      }, useMemo: fn => fn(),
      useState(initial) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = initial;
        return [slots[i], next => { slots[i] = next; }];
      },
    },
    '@expo/vector-icons': { Ionicons: 'icon' },
    'react-native': { View: 'view', Text: 'text', Modal: 'modal', ScrollView: 'scroll',
      StyleSheet: { create: x => x }, useWindowDimensions: () => ({ width, fontScale }) },
    '@shopify/flash-list': { FlashList: 'list' },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 24, bottom: 16 }) },
    'react-native-reanimated': { View: 'view' },
    '../Controls': { Dialog: 'dialog' }, './ReviewCalendar': 'calendar',
    './useReviewSwipe': (width, reduced, previous, next) => ({ handlers: { previous, next } }),
    './InsightsMotion': { useIndicator: () => ({}), useContentTransition: () => ({}) },
    './ReviewMotion': { useReviewEntrance: () => ({}), ReviewColumn: 'column', BasisBar: 'basis',
      TimelineEvent: timeline[Number(dark)] },
    './Bento': { metricArt: () => null }, './RollingValue': 'rolling',
    '../Page': { usePage: (visible, close) => ({ visible, close }) },
    '../Surface': { Touch: 'touch' }, './RangeChip': 'chip',
    '../../theme/ThemeContext': { useTheme: () => ({ colors: require('../src/theme.js').createThemeColors(dark), reduced: true }) },
    '../../i18n/LanguageContext': { useI18n: () => ({ lang, t: (k, p) => translate(lang, k, p), formatDate: d => String(d.getDate()) }) },
    '../../storage/store': {
      getCurrentTripId: () => ({ then(fn) { fn(props.activeId ?? null); return { catch() {} }; } }),
    },
    '../habits/Parts': {progressLabel:(h,n,goal)=>n+'/'+goal,habitSources:()=>'',quantity:(_,n)=>n},
    ...Object.fromEntries(['habits','planner','timeReview', 'dateUtils', 'stats', 'focusRules', 'focusCategories'].map(name =>
      ['../../utils/' + name, require('../src/utils/' + name + '.js')])),
  });
  const nodes = [];
  function visit(n) {
    if (Array.isArray(n)) return n.map(visit).join('');
    if (typeof n?.type === 'function') return visit(n.type(n.props));
    if (!n?.props) return typeof n === 'string' || typeof n === 'number' ? String(n) : '';
    const text = n.type === 'list'
      ? visit(n.props.ListHeaderComponent) + n.props.data.map((item, index) => visit(n.props.renderItem({ item, index }))).join('')
      : n.type === 'chip' ? n.props.label : visit(n.props.children);
    nodes.push({ ...n, text });
    return text;
  }
  function render() {
    cursor = nodes.length = 0;
    tree = Review(props);
    return visit(tree);
  }
  function press(label) {
    const hit = nodes.find(n => n.type === 'chip' ? n.props.label === label : n.type === 'touch' && (n.props.accessibilityLabel === label || n.text === label));
    assert.ok(hit && !hit.props.disabled, label);
    hit.props.onPress();
    return render();
  }
  return { props, calls, nodes, press, render, back() { tree.props.onRequestClose(); return render(); } };
}

test('回顾只为可进入明细的指标卡提供按压反馈', () => {
  const ui = fixture();
  ui.props.records = [];
  ui.render();
  const cards = ui.nodes.filter(n => n.type === 'touch' && n.props.cardFeedback != null);
  assert.equal(cards.length, 2);
  assert.deepEqual(cards.map(n => [n.props.disabled, n.props.cardFeedback]), [[false, true], [true, false]]);
});

test('周图切换出行、按日下钻、分项明细与系统返回逐级恢复', () => {
  const ui = fixture();
  assert.match(ui.render(), /每日分布/);
  ui.press('出行');
  assert.match(ui.press('16 · 出行 · 1小时'), /阅读/);
  const detail = ui.press('出行 ›1小时1 段行程');
  assert.doesNotMatch(detail, /阅读/);
  ui.press('08:00 – 09:00站8 → 站9 ›1小时');
  assert.deepEqual(ui.calls, ['trip']);
  assert.match(ui.back(), /阅读/);
  assert.match(ui.back(), /每日分布/);
  ui.press('16 · 出行 · 1小时');
  ui.back();
  ui.back();
  assert.deepEqual(ui.calls, ['trip', 'close']);
});

test('纯出行周报可核对同期比较，读取失败不展示旧数，重试保留所选周', () => {
  const ui = fixture();
  ui.props.focusSessions = [];
  ui.props.records.push(...[8, 10].map(hour => ({ timestamp: ts(9, hour), tripId: 'old', id: 'old' + hour })));
  assert.match(ui.render(), /出行 · 与上期同期相比 −1小时/);
  assert.match(ui.press('出行 · 与上期同期相比 −1小时 ⌄'), /2小时/);
  assert.doesNotMatch(ui.render(), /截至/);
  ui.press('上一期');
  ui.props.status = 'failed';
  assert.doesNotMatch(ui.render(), /2小时/);
  ui.press('重新加载');
  assert.deepEqual(ui.calls, ['refresh']);
  ui.props.status = 'ready';
  assert.match(ui.render(), /2小时/);
  ui.props.records = [];
  assert.match(ui.render(), /这段时间暂无记录/);
  ui.press('出行');
  assert.deepEqual(ui.calls, ['refresh', 'Travel']);
});

test('所有语言的窄屏周报均生成本地化时段和入口', () => {
  for (const lang of Object.keys(translations)) {
    const ui = fixture(lang);
    const body = ui.render();
    assert.ok(body.includes(translate(lang, 'review_week')));
    assert.doesNotMatch(body, /review_|\{time\}/);
  }
});

test('日明细中的相应记录被删除后自动退出该筛选，不显示虚假的零时长', () => {
  const ui = fixture();
  ui.props.initialPeriod = 'day';
  ui.render();
  ui.press('出行 ›1小时1 段行程');
  ui.props.records = [];
  assert.match(ui.render(), /阅读/);
});

test('跨日周明细标明首末两日，单点明细不显示零分钟', () => {
  const ui = fixture();
  ui.props.records[0].timestamp = ts(15, 23);
  ui.render();
  assert.match(ui.press('出行 ›10小时有记录天数 · 2'), /15 · 23:00 – 16 · 09:00/);
  ui.props.records.shift();
  assert.doesNotMatch(ui.render(), /0分钟/);
});

test('单点周图和读屏与日报一致，多点零时长和不足一分钟分开', () => {
  const ui = fixture();
  ui.props.focusSessions = [];
  const last = ui.props.records.pop();
  assert.match(ui.render(), /仅 1 个打卡点.*仅 1 个打卡点/);
  assert.ok(ui.nodes.some(n => n.props.accessibilityLabel === '16 · 出行 · 仅 1 个打卡点'));
  ui.props.records.push(last);
  ui.press('每日回顾');
  for (const [ms, label] of [[0, '0分钟'], [400, '不到1分钟'], [59600, '不到1分钟'], [60000, '1分钟']]) {
    ui.props.records = [ui.props.records[0], { ...last, timestamp: ts(16, 8) + ms }];
    const body = ui.render();
    assert.ok(body.includes('出行 ›' + label), body);
    assert.ok(body.includes('站8 → 站9 ›' + label), body);
  }
});

test('回顾胶囊选中状态、精简日期和跨年周范围', () => {
  const ui = fixture('en');
  const selected = () => ui.nodes.filter(n => n.type === 'chip' && n.props.selected).map(n => n.props.label);
  assert.match(ui.render(), /Dec 14\s*–\s*20This Week/);
  assert.deepEqual(selected(), ['Weekly report', 'Focus']);
  assert.match(ui.press('Daily review'), /Dec 16Today/);
  assert.deepEqual(selected(), ['Daily review']);
  ui.props.records.push({ timestamp: ts(15, 9), tripId: 'y', id: 'y' });
  ui.render();
  assert.match(ui.press('Previous period'), /Dec 15Yesterday/);
  const cross = fixture('en');
  cross.props.now = +new Date(2027, 0, 1, 10);
  assert.match(cross.render(), /Dec 28, 2026 – Jan 3, 2027/);
  assert.match(cross.press('Previous period'), /Dec 21 – 27, 2026/);
});

test('九语胶囊使用完整读屏名称、48 dp 热区和明暗选中底色', () => {
  for (const dark of [false, true]) {
    const colors = require('../src/theme.js').createThemeColors(dark);
    const { default: Chip } = loadWithAdapters('src/components/insights/RangeChip.js', {
      'react/jsx-runtime': { jsx, jsxs: jsx }, react: {},
      'react-native': { StyleSheet: { create: s => s }, View: 'view', Text: 'text' },
      './InsightsMotion': { ChoiceLabel: 'text' },
      './ReviewMotion': { useReviewEntrance: () => ({}), ReviewColumn: 'column', BasisBar: 'basis',
      TimelineEvent: timeline[Number(dark)] },
    './Bento': { metricArt: () => null }, './RollingValue': 'rolling',
    '../Surface': { Touch: 'touch' }, '../../theme/ThemeContext': { useTheme: () => ({ colors }) },
    });
    for (const lang of Object.keys(translations)) {
      for (const selected of [false, true]) {
        const label = translate(lang, 'insights.shortWeek');
        const accessibilityLabel = translate(lang, 'insights.rangeWeek');
        const button = Chip({ label, accessibilityLabel, selected, dense: true }).props;
        assert.equal(button.accessibilityLabel, accessibilityLabel);
        assert.equal(button.accessibilityState.selected, selected);
        assert.ok(button.style.minHeight >= 48 && button.style.minWidth >= 48);
        const pill = button.children.props;
        assert.equal(Object.assign({}, ...pill.style).backgroundColor, selected ? colors.primaryTint : undefined);
        assert.equal(pill.children.props.children, label);
      }
    }
  }
});

test('事件轴按首点及结束时刻排列，不倒推开始，保留分类、提前结束和原详情', () => {
  const ui = fixture();
  ui.props.initialPeriod = 'day';
  ui.props.focusSessions[0].category = '学习';
  const body = ui.render();
  assert.match(body, /每日时间轴.*08:00站8 → 站9 ›1小时.*09:00.*10:00阅读1小时.*学习.*提前结束/);
  assert.doesNotMatch(body, /09:00阅读/);
  assert.match(ui.press('时间说明'), /最后一次打卡/);
  const trip = ui.nodes.find(n => n.type === 'touch' && n.text.startsWith('08:00'));
  trip.props.onPressIn();
  assert.equal(trip.props.children[0].props.style.at(-1)().opacity, 1);
  trip.props.onPressOut();
  assert.equal(trip.props.children[0].props.style.at(-1)().opacity, 0);
  assert.match(trip.props.accessibilityLabel, /08:00.*出行.*站8.*09:00.*1小时/);
  ui.press(trip.props.accessibilityLabel);
  assert.deepEqual(ui.calls, ['trip']);
});

function learning(ui) {
  for (const day of [7, 8, 14, 15]) {
    ui.props.focusSessions.push({ id: String(day), goalName: '听力', category: 'study',
      duration: day < 14 ? 1800 : 3600, timestamp: ts(day, 9) });
  }
}

test('周报展开分类依据，过滤本周明细，返回保留阅读位置，切换指标同步变化', () => {
  const ui = fixture();
  learning(ui);
  const list = () => ui.nodes.find(n => n.type === 'list').props;
  assert.match(ui.render(), /本周洞察.*学习多了1小时/);
  const open = ui.nodes.find(n => n.type === 'touch' && n.text.startsWith('学习'));
  assert.doesNotMatch(ui.press(open.text), /截至/);
  list().onScroll({ nativeEvent: { contentOffset: { y: 210 } } });
  const detail = ui.press('查看相关记录 ›');
  assert.match(detail, /学习 · 2小时.*听力.*听力/);
  assert.doesNotMatch(detail, /阅读|站8/);
  assert.equal(list().data.length, 2);
  assert.match(ui.back(), /查看相关记录/);
  const restored = [];
  list().ref.current = { scrollToOffset: args => restored.push(args) };
  list().ListHeaderComponent.props.onLayout();
  assert.deepEqual(restored, [{ offset: 210, animated: false }]);
  ui.press('16 · 专注 · 1小时');
  assert.match(ui.back(), /查看相关记录/);
  assert.doesNotMatch(ui.press('出行'), /学习|本周洞察|时长最多的日期/);
  assert.match(ui.press('专注'), /学习/);
});

test('单一分类合并重复比较，分类占比支持九语与明暗模式，时间轴不漏翻译', () => {
  for (const lang of Object.keys(translations)) {
    for (const dark of [true, false]) {
      const ui = fixture(lang, dark ? 320 : 390, dark ? 1.5 : 1, dark);
      ui.props.focusSessions = [];
      learning(ui);
      const body = ui.render();
      assert.equal(body.split(translate(lang, 'review_same')).length, 2);
      ui.props.focusSessions = ui.props.focusSessions.slice(2);
      ui.props.focusSessions.push({ timestamp: ts(16, 9), duration: 3600, category: null, id: 'unknown' });
      const share = ui.render();
      assert.match(share, /67/);
      const day = ui.press(translate(lang, 'review_day'));
      assert.ok(day.includes(translate(lang, 'review_timeline')));
      assert.ok(day.includes(translate(lang, 'review_ended')));
      assert.doesNotMatch(body + share + day, /review_|undefined|\{\w+\}/);
    }
  }
});

test('出行日均展开核对两期样本，进行中不作比较，点相关记录仍可打开详情', () => {
  const ui = fixture();
  ui.props.records = [7,8,9,14,15,16].flatMap(d => [8, d < 14 ? 10 : 9].map(h =>
    ({ id: d + '-' + h, tripId: String(d), timestamp: ts(d, h), locationName: '站' + h })));
  ui.render();
  assert.match(ui.press('出行'), /日均出行少了1小时/);
  ui.press(ui.nodes.find(n => n.type === 'touch' && n.text.includes('日均出行')).text);
  assert.deepEqual(ui.nodes.filter(n => n.type === 'basis').map(n => n.props.ratio), [0.5, 1]);
  assert.match(ui.press('查看相关记录 ›'), /站8 → 站9/);
  ui.back();
  ui.props.activeId = '16';
  ui.render();
  assert.doesNotMatch(ui.render(), /日均出行/);
  assert.match(ui.press('每日回顾'), /进行中/);
});

test('日周日期与相对标签独立排版，不再展示截止时间，保留实际记录时刻', () => {
  for (const lang of Object.keys(translations)) {
    const ui = fixture(lang, 320, 1.5, true);
    assert.doesNotMatch(ui.render(), /16:00/);
    assert.ok(ui.nodes.some(n => n.type === 'text' && n.text === translate(lang, 'insights.rangeWeek')));
    assert.doesNotMatch(ui.press(translate(lang, 'review_day')), /16:00/);
    assert.ok(ui.nodes.some(n => n.type === 'text' && n.text === translate(lang, 'insights.rangeToday')));
  }
  const ui = fixture('zh', 390, 1);
  assert.match(ui.render(), /12月14日 – 20日本周/);
  assert.match(ui.press('每日回顾'), /12月16日今天.*08:00/);
  ui.props.records.push({ timestamp: ts(10), tripId: 'early', id: 'early' });
  ui.render();
  assert.match(ui.press('上一期'), /12月15日昨天/);
  assert.match(ui.press('上一期'), /12月14日周一/);
  const cross = fixture();
  cross.props.now = ts(1);
  assert.match(cross.render(), /11月30日 – 12月6日本周/);
  cross.props.now = ts(32);
  assert.match(cross.render(), /2026年12月28日 – 2027年1月3日本周/);
});

test('回顾滑动和箭头共用日周边界，周图不接管翻页，日历取消和选择', () => {
  const ui = fixture();
  ui.props.records.push({ timestamp: ts(4), tripId: 'old', id: 'old' });
  ui.render();
  ui.press('出行');
  const area = () => ui.nodes.find(n => n.props.previous || n.props.next).props;
  assert.equal(area().next, null);
  assert.ok(ui.nodes.some(n => n.type === 'scroll' && n.props.horizontal && !n.props.previous));
  area().previous();
  assert.match(ui.render(), /12月7日 – 13日/);
  area().previous();
  assert.match(ui.render(), /11月30日 – 12月6日/);
  assert.equal(area().previous, null);
  assert.ok(ui.nodes.some(n => n.type === 'chip' && n.props.selected && n.props.label === '出行'));
  ui.press('每日回顾');
  const pick = () => {
    ui.nodes.find(n => n.props.accessibilityLabel?.includes('选择日期')).props.onPress();
    ui.render();
    return ui.nodes.find(n => n.type === 'calendar').props;
  };
  const before = ui.render();
  pick().onClose();
  assert.equal(ui.render(), before);
  pick().onPick(ts(15));
  assert.match(ui.render(), /12月15日昨天/);
  area().next();
  assert.match(ui.render(), /12月16日今天/);
  assert.equal(area().next, null);
  ui.press('出行 ›1小时1 段行程');
  assert.ok(!ui.nodes.some(n => n.props.previous || n.props.next || n.props.accessibilityLabel?.includes('选择日期')));
});

test('轻量日历按本地日标记两类记录，周一开头，跨月整周、未来与无记录边界覆盖九语', () => {
  for (const lang of Object.keys(translations)) {
    let month;
    const chosen = [];
    const Calendar = loadWithAdapters('src/components/insights/ReviewCalendar.js', {
      'react/jsx-runtime': { jsx, jsxs: jsx },
      react: { useMemo: fn => fn(), useState: fn => [month ??= fn(), next => { month = next; }] },
      'react-native': { Text: 'text', View: 'view' }, '@expo/vector-icons': {},
      '../Controls': { Dialog: 'dialog', Btn: 'button' }, '../Surface': { Touch: 'touch' },
      '../../theme/ThemeContext': { useTheme: () => ({ colors: require('../src/theme.js').createThemeColors(true) }) },
      '../../i18n/LanguageContext': { useI18n: () => ({ lang, t: k => translate(lang, k) }) },
      '../../utils/dateUtils': require('../src/utils/dateUtils.js'),
    }).default;
    const props = { cache: { current: null }, date: ts(1), now: ts(3, 10), records: [{ timestamp: ts(0, 22) }],
      sessions: [{ timestamp: ts(2, 8) }, { timestamp: ts(3, 12) }], onPick: d => chosen.push(d) };
    const cells = () => {
      const items = [];
      function visit(n) {
        if (Array.isArray(n)) n.forEach(visit);
        if (n?.type === 'touch') items.push(n.props);
        if (n?.props) visit(n.props.children);
      }
      visit(Calendar(props));
      return items;
    };
    let [close, prev, next, ...days] = cells();
    const marked = d => d.accessibilityLabel.includes(translate(lang, 'review_hasData'));
    assert.deepEqual(days.slice(0, 4).map(marked), [true, false, true, false]);
    const cached = props.cache.current.marked;
    props.now += 60000;
    cells();
    assert.equal(props.cache.current.marked, cached);
    props.now = ts(3, 12);
    assert.equal(marked(cells()[6]), true);
    assert.notEqual(props.cache.current.marked, cached);
    assert.equal(days[1].disabled, false);
    assert.equal(days[4].disabled, true);
    assert.equal(next.disabled, true);
    days[1].onPress();
    assert.deepEqual(chosen, [ts(1)]);
    props.week = true;
    assert.equal(cells().filter(c => c.accessibilityState.selected).length, 7);
    prev.onPress();
    assert.equal(cells()[1].disabled, true);
    assert.equal(cells()[3].disabled, true);
    month = null;
    props.records = props.sessions = [];
    props.week = false;
    assert.equal(cells().slice(3).filter(c => !c.disabled).length, 1);
    props.plans=[{kind:'habit',day:'2026-12-01'},{kind:'check',amount:1,day:'2026-12-01'}];
    assert.equal(cells().slice(3).filter(c => !c.disabled).length, 3);
    assert.ok(marked(cells()[4]));
  }
});

test('从周图下钻再翻日，系统返回仍回到原周报', () => {
  const ui = fixture();
  ui.props.records.push({ timestamp: ts(8), tripId: 'early', id: 'early' });
  ui.render();
  ui.press('出行');
  ui.press('16 · 出行 · 1小时');
  ui.nodes.find(n => n.props.previous).props.previous();
  assert.match(ui.render(), /12月15日/);
  assert.match(ui.back(), /12月14日 – 20日本周.*每日分布/);
  assert.deepEqual(ui.calls, []);
});

test('一体总览分区读屏，手动翻日传递上期秒数，返回明细不重滚，单点不伪造时长', () => {
  const ui = fixture('zh', 390, 1);
  ui.props.initialPeriod = 'day';
  ui.props.focusSessions.push({ timestamp: ts(15, 10), duration: 900, id: 'old' });
  ui.props.records.pop();
  ui.render();
  const values = () => ui.nodes.filter(n => n.type === 'rolling').map(n => n.props);
  assert.equal(values().length, 1);
  assert.equal(values()[0].amount, 3600);
  assert.ok(ui.nodes.some(n => n.props.accessibilityLabel?.includes('出行 · 仅 1 个打卡点 ·')));
  ui.nodes.find(n => n.props.previous).props.previous();
  ui.render();
  assert.equal(values()[0].history.current.from.focus.amount, 3600);
  assert.equal(values()[0].amount, 900);
  ui.nodes.find(n => n.props.cardFeedback).props.onPress();
  ui.render();
  ui.back();
  assert.equal(values()[0].history.current.from, null);
});

test('周图保留并列峰值、今天和未来，展开洞察的比例使用两期分类时长', () => {
  const ui = fixture();
  learning(ui);
  ui.render();
  const columns = () => ui.nodes.filter(n => n.type === 'column').map(n => n.props);
  assert.equal(columns().length, 7);
  assert.equal(columns().filter(n => n.peak).length, 3);
  assert.equal(columns().filter(n => n.today).length, 1);
  assert.equal(columns().filter(n => n.height === 0).length, 4);
  ui.press(ui.nodes.find(n => n.type === 'touch' && n.text.startsWith('学习')).text);
  assert.deepEqual(ui.nodes.filter(n => n.type === 'basis').map(n => n.props.ratio), [1, 0.5]);
  ui.press('出行');
  assert.ok(columns().every(n => n.travel && !n.peak));
  assert.ok(!ui.nodes.some(n => n.type === 'basis'));
});

test('日报前六项按序呈现，翻页、返回和减少动态效果跳过重播，周报独立入场', () => {
  const { eventProgress, useReviewEntrance, times, delays } = reviewMotion(false, false);
  assert.equal(eventProgress(60, 1, false), 0);
  assert.ok(eventProgress(60, 0, false) > 0);
  assert.equal(eventProgress(560, 5, false), 1);
  assert.equal(eventProgress(0, 6, false), 1);
  assert.equal(eventProgress(0, 0, true), 1);
  useReviewEntrance('day', 1, false, false);
  assert.deepEqual(times, []);
  useReviewEntrance('day', 1, true, false);
  useReviewEntrance('day', 2, true, false);
  useReviewEntrance('week', 1, true, false);
  useReviewEntrance('day', 1, true, false);
  useReviewEntrance('week', 1, true, false);
  assert.deepEqual(times, [560, 544]);
  assert.deepEqual(delays, [120]);
  const quiet = reviewMotion();
  quiet.useReviewEntrance('week', 1, true, true);
  const bar = quiet.BasisBar({ ratio: 0.5, animate: true });
  assert.equal(bar.props.children.props.style.at(-1)().transform[0].scaleX, 0.5);
  const column = quiet.ReviewColumn({ elapsed: { value: 0 }, height: 47, travel: true });
  assert.equal(column.props.children[0].props.style.at(-1)().transform[0].scaleY, 0.5);
  assert.deepEqual(quiet.times, []);
});

test('仅有习惯记录的日回顾显示进度，仍能返回上一天',()=>{
  const ui=fixture();
  const day='2026-12-16';
  Object.assign(ui.props,{initialPeriod:'day',records:[],focusSessions:[],plans:[
    {id:'h',kind:'habit',name:'散步',day:'2026-12-15',unit:'once',goal:1,days:[2,3]},
    {kind:'check',habitId:'h',day,amount:1},
  ]});
  assert.match(ui.render(),/每日习惯.*✓.*散步.*1\/1/);
  assert.match(ui.press(translate('zh','review_prev')),/散步.*0\/1/);
});
