const test = require('node:test');
const assert = require('node:assert/strict');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const { openFixture } = require('./fixtures/sqlite.cjs');

test('今日页新增、专注关联、勾选、撤销、补记、切换时间轴及打卡',async t=>{
  const {store}=openFixture(t);
  const slots=[], calls=[];
  let index, focus, initial, timer=null;
  const jsx=(type,props)=>({type,props});
  const adapters={
    react:{
      useState(init) {
        const i=index++;
        if(!(i in slots)) slots[i]=typeof init==='function'?init():init;
        return [slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;}];
      },
      useMemo:fn=>fn(),useCallback:fn=>fn,useEffect:()=>{},useRef:current=>slots[index++]??={current},
    },
    'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},
    'react-native':{View:'view',Text:'text',ScrollView:'scroll',StyleSheet:{create:v=>v},useWindowDimensions:()=>({width:389,fontScale:1}),
      Alert:{alert:message=>assert.fail(message)},AppState:{addEventListener:()=>({remove(){}})},PanResponder:{create:()=>({})}},
    '@react-navigation/native':{useFocusEffect:fn=>{focus=fn;},useIsFocused:()=>true},
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0})},
    '@react-native-async-storage/async-storage':{setItem:async()=>{}},
    '@shopify/flash-list':{FlashList:'list'},'@expo/vector-icons':{},'react-native-svg':{},
    '../i18n/LanguageContext':{useI18n:()=>({t:k=>k,lang:'zh'})},
    '../theme/ThemeContext':{useTheme:()=>({colors:require('../src/theme.js').createThemeColors(false)})},
    '../components/Surface':{Touch:'touch'},'../components/Controls':{Field:'field',Btn:'btn',Dialog:'dialog'},
    '../components/Feedback':{UndoNotice:'undo'},'../storage/store':{...store,readPlanner:(...args)=>initial=store.readPlanner(...args)},'../storage/preferenceKeys':{},
    '../pomodoro/stateStore':{loadState:async()=>timer},'../pomodoro/engine':require('../src/pomodoro/engine.js'),
    '../backup/schedule':{notifyDataChanged(){}},'../utils/focusCategories':require('../src/utils/focusCategories.js'),
    '../utils/planner':require('../src/utils/planner.js'),
    '../utils/todayOverview':require('../src/utils/todayOverview.js'),
    '../utils/stats':require('../src/utils/stats.js'),
    '../utils/dateUtils':require('../src/utils/dateUtils.js'),
    '../utils/focusRules':require('../src/utils/focusRules.js'),
    './HabitsScreen':'habits',
    '../utils/habits':require('../src/utils/habits.js'),
    '../components/habits/appearance':require('../src/components/habits/appearance.js'),
    './InsightsScreen':{__esModule:true,default:'insights',TimeReviewScreen:'review'},
  };
  const {default:Overview}=loadWithAdapters('src/components/TodayOverview.js',{
    ...adapters,'./Surface':adapters['../components/Surface'],
    '../../assets/today/morning.jpg':'morning','../../assets/today/afternoon.jpg':'afternoon',
    '../../assets/today/dusk.jpg':'dusk','../../assets/today/night.jpg':'night',
  });
  const {default:Today}=loadWithAdapters('src/screens/TodayScreen.js',{
    ...adapters,'../components/TodayOverview':Overview,
  });
  function render() {
    index=0;
    const nodes=[];
    function visit(n) {
      if(Array.isArray(n)) return n.forEach(visit);
      if(!n?.props || n.props.visible===false) return;
      const p=n.props;
      nodes.push(n);
      if(typeof n.type==='function') return visit(n.type(p));
      if(n.type==='list') {
        visit(p.ListHeaderComponent);
        p.data.forEach(item=>visit(p.renderItem({item})));
        visit(p.ListFooterComponent);
      }
      visit(p.children);
    }
    visit(Today({route:{},navigation:{navigate:(...args)=>calls.push(args)}}));
    return nodes;
  }
  const get=key=>render().reverse().find(n=>n.props.accessibilityLabel===key || n.props.label===key || n.props.children?.props?.children?.[1]===key)?.props;
  const tap=key=>get(key).onPress();
  render();
  t.after(focus());
  await initial;
  await new Promise(r=>setImmediate(r));
  tap('pomodoro.startFocus');
  tap('home.btnStartTrip');
  assert.deepEqual(calls.splice(0),[['Home'],['Travel']]);
  const habits=()=>render().find(n=>n.type==='touch' && n.props.children?.[0]?.props.children==='today_habits').props.onPress;
  for(const target of ['review_day','today_manual','today_add','today_inbox']) {
    for(const firstHabit of [true,false]) {
      const actions=[habits(),get(target).onPress];
      if(!firstHabit) actions.reverse();
      actions.forEach(run=>run());
      const layers=render().filter(n=>['habits','dialog','review'].includes(n.type));
      assert.equal(layers.length,1,target);
      assert.equal(layers[0].type,firstHabit?'habits':target==='review_day'?'review':'dialog');
      const close=layers[0].props.onBack??layers[0].props.onClose;
      close();
      habits()();
      close();
      assert.equal(render().filter(n=>n.type==='habits').length,1);
      render().find(n=>n.type==='habits').props.onClose();
    }
  }
  const manual=get('today_manual').onPress;
  tap('today_add');
  get('today_plan').onChangeText('保留草稿');
  manual();
  assert.equal(get('today_plan').value,'保留草稿');
  tap('common_close');
  tap('today_inbox');
  tap('today_add');
  assert.ok(get('today_plan'));
  tap('common_close');
  tap('review_day');
  const review=render().find(n=>n.type==='review');
  assert.equal(review.props.reviewDate,undefined);
  assert.equal(render().some(n=>n.type==='insights'),false);
  assert.equal(render().some(n=>n.type==='dialog'),false);
  review.props.onBack();
  tap('today_add');
  get('today_plan').onChangeText('任务');
  await tap('common.save');
  tap('tab_focus 任务');
  assert.equal(calls[0][0],'Home');
  const id=calls[0][1].plan.taskId;
  assert.equal((await store.readPlanner()).plans[0].id,id);
  await tap('任务 common.done');
  assert.equal((await store.readPlanner()).plans[0].done,true);
  await render().find(n=>n.type==='undo').props.onUndo();
  assert.equal((await store.readPlanner()).plans[0].done,undefined);
  tap('today_manual');
  get('today_manual · common.minutes').onChangeText('15');
  await tap('common.save');
  assert.equal((await store.readPlanner()).plans.find(r=>r.kind==='manual').minutes,15);
  global.requestAnimationFrame=fn=>fn();
  t.after(()=>delete global.requestAnimationFrame);
  tap('today_line');
  assert.deepEqual(render().find(n=>n.type==='list').props.data,[]);
  for(let i=0;i<2;i++) {
    const title=render().find(n=>n.type==='touch' && n.props.children?.[0]?.props.children==='today_habits').props;
    assert.ok(Object.assign({},...[title.style].flat()).minHeight>=48,'每日习惯整行可点击高度至少 48 dp');
    title.onPress();
    title.onPress();
    const pages=render().filter(n=>n.type==='habits');
    assert.equal(pages.length,1);
    assert.equal(pages[0].props.initialDay,adapters['../utils/planner'].dayKey(Date.now()));
    assert.ok(!pages[0].props.create);
    pages[0].props.onClose();
    assert.equal(render().some(n=>n.type==='habits'),false);
  }
  tap('+ today_habits');
  const page=render().find(n=>n.type==='habits');
  assert.equal(page.props.create,true);
  await store.changePlans([{id:'h',name:'习惯',kind:'habit',unit:'once',goal:1,days:[0,1,2,3,4,5,6],
    day:adapters['../utils/planner'].dayKey(Date.now())}]);
  page.props.onClose();
  await initial;
  await new Promise(r=>setImmediate(r));
  const habit=render().find(n=>n.type==='touch' && n.props.onLongPress);
  await habit.props.onPress();
  assert.equal((await store.readPlanner()).plans.find(r=>r.kind==='check').amount,1);
  const now=Date.now();
  await store.saveFocusSession({id:'focus',timestamp:now,goalName:'阅读',duration:1800,taskId:id});
  await store.saveRecord({id:'checkin',timestamp:now,locationName:'车站'});
  t.after(focus());
  await initial;
  await new Promise(r=>setImmediate(r));
  const overview=render().find(n=>n.type===Overview).props;
  assert.equal(overview.spent,1800,'未关联任务的补记只显示在投入详情');
  assert.equal(overview.activity.focus,1800);
  assert.equal(overview.activity.activeTrip.id,overview.activity.trips[0].tripId);
  tap('tab_travel · review_only');
  assert.deepEqual(calls.at(-1),['Travel']);
  const events=render().find(n=>n.type==='list').props.data;
  assert.equal(events.length,1);
  assert.equal(events[0].events.length,2);
  const record=render().find(n=>n.props.accessibilityLabel?.includes('review_ended'));
  record.props.onPress();
  assert.ok(render().find(n=>n.type==='dialog'));
  tap('common_close');
  tap('today_actual');
  assert.deepEqual(render().find(n=>n.type==='list').props.data,[]);
  tap('today_actual');
  assert.equal(render().find(n=>n.type==='list').props.data.length,1);
  const {dayKey,shiftDay}=adapters['../utils/planner'];
  const today=dayKey(now);
  async function selectDay(day) {
    render().find(n=>n.props.accessibilityLabel?.startsWith('review_pick ')).props.onPress();
    get('today_date · YYYY-MM-DD').onChangeText(day);
    tap('common.confirm');
    render();
    t.after(focus());
    await initial;
    await new Promise(r=>setImmediate(r));
  }
  const yesterday=shiftDay(today,-1);
  await selectDay(yesterday);
  tap('review_day');
  const historical=render().find(n=>n.type==='review');
  assert.equal(dayKey(historical.props.reviewDate),yesterday);
  historical.props.onBack();
  await selectDay(shiftDay(today,1));
  assert.equal(get('review_day'),undefined);
  assert.equal(get('today_manual'),undefined);
  assert.equal(get('today_actual'),undefined);
  const engine=adapters['../pomodoro/engine'];
  timer=engine.pause(engine.start({...engine.createState(),countUp:true,goalName:'正计时'},now-61000),now);
  await selectDay(today);
  const activities=render().filter(n=>n.type==='touch' && n.props.children?.[1]?.props?.children?.includes?.(' · '));
  const paused=activities.find(n=>n.props.children[1].props.children==='pomodoro.pausedLabel · 正计时');
  assert.equal(paused.props.children[2].props.children,'01:01');
  paused.props.onPress();
  assert.deepEqual(calls.at(-1),['Home']);
  assert.ok(render().some(n=>n.type==='text' && n.props.children==='today_travelling'));

  tap('today_list');
  await t.test('无日期任务取消后重开收集箱，仍可直接恢复并安排日期',async sub=>{
    sub.after(()=>render().find(n=>n.type==='dialog')?.props.onClose());
    tap('today_inbox');
    tap('today_add');
    get('today_plan').onChangeText('待安排');
    await tap('common.save');
    tap('today_inbox');
    tap('待安排');
    await tap('today_cancel');
    const task=async()=>(await store.readPlanner()).plans.find(r=>r.name==='待安排');
    assert.equal((await task()).cancelled,true);
    tap('today_inbox');
    assert.ok(get('待安排 · common.undo'));
    await tap('待安排 · common.undo');
    assert.equal((await task()).cancelled,false);
    tap('today_inbox');
    tap('待安排');
    tap('today_title');
    await tap('common.save');
    assert.equal((await task()).day,today);
    assert.ok(get('待安排 common.done'));
  });

  await t.test('保存时间块时保留零预算和独立设置的非零预算',async()=>{
    for(const minutes of [0,15]) {
      tap('today_add');
      const name='排时'+minutes;
      get('today_plan').onChangeText(name);
      get('today_budget · common.minutes').onChangeText(String(minutes));
      get('today_clock').onChangeText('10:30');
      get('today_span').onChangeText('45');
      await tap('common.save');
      const task=(await store.readPlanner()).plans.find(r=>r.name===name);
      assert.equal(task.span,45);
      assert.equal(task.minutes,minutes);
      assert.equal(task.original,minutes);
    }
  });
});
