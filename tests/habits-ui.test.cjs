const test=require('node:test');
const assert=require('node:assert/strict');
const {openFixture}=require('./fixtures/sqlite.cjs');
const {loadWithAdapters}=require('./fixtures/load-with-adapters.cjs');
const planner=require('../src/utils/planner.js');
const {translate,translations}=require('../src/i18n/translations.js');
const {createThemeColors}=require('../src/theme.js');
const appearance=require('../src/components/habits/appearance.js');

function fixture(t,store,props={},reminders={},loadState=async()=>null) {
  const slots=new Map(),effects=[],calls=[],alerts=[];
  let current,index,read,dark=false,lang='zh';
  const jsx=(type,props)=>({type,props});
  const theme={useTheme:()=>({colors:createThemeColors(dark),isDark:dark,reduced:true})};
  const locale={useI18n:()=>({t:(key,p)=>translate(lang,key,p),lang,formatDate:d=>planner.dayKey(d)})};
  const adapters={
    react:{
      useState(initial) {
        const state=current,i=index++;
        if(!(i in state)) state[i]=typeof initial==='function'?initial():initial;
        return [state[i],v=>{state[i]=typeof v==='function'?v(state[i]):v;}];
      },
      useRef:value=>current[index++]??={current:value},
      useMemo:fn=>fn(),useCallback:fn=>fn,useEffect(fn){effects.push(fn);},
    },
    'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'fragment'},
    'react-native':{View:'view',Text:'text',ScrollView:'scroll',Switch:'switch',StyleSheet:{create:x=>x},
      Alert:{alert:(...args)=>alerts.push(args)},AppState:{addEventListener:()=>({remove(){}})},
      useWindowDimensions:()=>dark?{width:320,fontScale:1.5}:{width:390,fontScale:1}},
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:20,bottom:8})},
    '@shopify/flash-list':{FlashList:'list'},'@expo/vector-icons':{Ionicons:'icon'},'react-native-svg':{},
    '../../theme/ThemeContext':theme,'../theme/ThemeContext':theme,
    '../../i18n/LanguageContext':locale,'../i18n/LanguageContext':locale,
    '../components/Page':{__esModule:true,default:'page',usePage:(_,close)=>({close})},
    '../components/Surface':{Touch:'touch'},'../Surface':{Touch:'touch'},
    '../components/Controls':{Field:'field',Btn:'btn',Dialog:'dialog'},'../Controls':{Field:'field',Btn:'btn'},
    '../components/Feedback':{UndoNotice:'undo',useToast:()=>({show(){}})},
    '../storage/store':{...store,readPlanner:(...args)=>read=store.readPlanner(...args)},
    '../backup/schedule':{notifyDataChanged(){}},'../pomodoro/stateStore':{loadState},
    '../pomodoro/reminderAccess':{},'../services/habitReminders':{habitPermission:async()=>true,syncHabitReminders:async()=>true,...reminders},
    '../utils/planner':planner,'../../utils/planner':planner,'./appearance':appearance,'../TodayOverview':{Landscape:'scene'},
    '../utils/habits':require('../src/utils/habits.js'),'../../utils/habits':require('../src/utils/habits.js'),
  };
  for(const name of ['Parts','Editor','Detail','Overview']) {
    const mod=loadWithAdapters('src/components/habits/'+name+'.js',adapters);
    adapters['./'+name]=adapters['../components/habits/'+name]=mod;
  }
  const Screen=loadWithAdapters('src/screens/HabitsScreen.js',adapters).default;
  function render() {
    const nodes=[],mounted=new Set();
    function visit(n) {
      if(Array.isArray(n)) return n.map(visit).join('');
      if(!n?.props) return typeof n==='string'||typeof n==='number'?String(n):'';
      const p=n.props;
      if(p.visible===false) return '';
      if(typeof n.type==='function') {
        if(!slots.has(n.type)) slots.set(n.type,[]);
        mounted.add(n.type);
        current=slots.get(n.type);
        index=0;
        return visit(n.type(p));
      }
      if(n.type==='list' && p.maintainVisibleContentPosition != null) {
        assert.ok(Number.isInteger(p.maintainVisibleContentPosition.minIndexForVisible),
          'Android ScrollView requires minIndexForVisible when maintaining the scroll position');
      }
      const text=n.type==='list'?visit(p.ListHeaderComponent)+p.data.map(item=>visit(p.renderItem({item}))).join('')+visit(p.ListFooterComponent):visit(p.children);
      nodes.push({...n,text});
      return text;
    }
    visit(jsx(Screen,{...props,onClose:()=>calls.push('close'),navigation:{navigate:(...a)=>calls.push(a)}}));
    for(const key of slots.keys()) if(!mounted.has(key)) slots.delete(key);
    return nodes;
  }
  const get=label=>{
    const node=render().find(n=>n.props.label===label||n.props.accessibilityLabel===label||n.type==='touch'&&n.text.includes(label));
    assert.ok(node,label);
    return node.props;
  };
  const tap=label=>{const p=get(label);assert.ok(!p.disabled,label);return p.onPress();};
  return {render,calls,alerts,tap,get,back:()=>render().find(n=>n.type==='page').props.onRequestClose(),
    async load(){render(); t.after(effects[0]()); await read;await new Promise(r=>setImmediate(r));},
    appearance(language,isDark){lang=language;dark=isDark;},
  };
}

test('加载中的新建面板不可见时一次返回关闭页面，旧读取不能阻塞返回',async t=>{
  const {store}=openFixture(t);
  let resolve;
  const ui=fixture(t,{...store,readPlanner:()=>new Promise(r=>{resolve=r;})},{create:true});
  const pending=ui.load();
  assert.equal(ui.render().some(n=>n.type==='dialog'),false);
  ui.back();
  resolve(await store.readPlanner());
  await pending;
  assert.deepEqual(ui.calls,['close']);
});

test('写入期间防重，提交后等待读取时可返回',async t=>{
  const {store}=openFixture(t);
  const day=planner.dayKey(Date.now());
  await store.changePlans([{id:'h',kind:'habit',name:'阅读',unit:'times',day,goal:2,days:[0,1,2,3,4,5,6]}]);
  const refresh=Promise.withResolvers(),commit=Promise.withResolvers();
  let reads=0,writes=0;
  const ui=fixture(t,{
    readPlanner:()=>++reads===1?store.readPlanner():refresh.promise,
    changePlans:()=>{writes++;return commit.promise;},
  });
  await ui.load();
  const add=ui.get('阅读 · 增加一次').onPress;
  const saving=add();
  await add();
  ui.back();
  assert.deepEqual(ui.calls,[]);
  commit.resolve('2');
  await new Promise(r=>setImmediate(r));
  await add();
  assert.equal(writes,1);
  ui.back();
  assert.deepEqual(ui.calls,['close']);
  refresh.resolve(await store.readPlanner());
  await saving;
});

test('等待读取计时状态时可以返回，迟到的结果不能带走当前页面',async t=>{
  const {store}=openFixture(t);
  const timer=Promise.withResolvers();
  await store.changePlans([{id:'h',kind:'habit',name:'阅读',unit:'minutes',day:planner.dayKey(Date.now()),goal:30,days:[0,1,2,3,4,5,6]}]);
  const ui=fixture(t,store,{habitId:'h'},{},()=>timer.promise);
  await ui.load();
  const opening=ui.tap(translate('zh','pomodoro.startFocus'));
  ui.back();
  assert.deepEqual(ui.calls,['close']);
  timer.resolve(null);
  await opening;
  assert.deepEqual(ui.calls,['close']);
});

test('提醒权限拒绝且写入失败时保留草稿，重试只写入一次',async t=>{
  const {store}=openFixture(t);
  let attempts=0;
  const ui=fixture(t,{...store,changePlans:async(...args)=>{
    if(++attempts===1) throw Error('write failed');
    return store.changePlans(...args);
  }},{create:true},{habitPermission:async()=>false,syncHabitReminders:async()=>false});
  await ui.load();
  ui.tap('喝水');
  ui.get('习惯名称').onChangeText('温水');
  ui.get('提醒我').onValueChange(true);
  await ui.tap('保存');
  assert.equal(ui.alerts.length,1);
  assert.equal(ui.get('习惯名称').value,'温水');
  assert.equal(ui.render().find(n=>n.type==='dialog').props.busy,false);
  await ui.tap('保存');
  assert.equal((await store.readPlanner()).plans.length,1);
  ui.back();
  assert.deepEqual(ui.calls,['close']);
});

test('无习惯时列表可打开、进入管理和返回',async t=>{
  const {store}=openFixture(t);
  const ui=fixture(t,store);
  await ui.load();
  const assertEmpty=()=>assert.ok(ui.render().some(n=>n.text===translate('zh','habit_empty')));
  assertEmpty();
  ui.tap(translate('zh','habit_manage'));
  assertEmpty();
  ui.back();
  assertEmpty();
  ui.back();
  assert.deepEqual(ui.calls,['close']);
});

test('模板新建、数量打卡、防连点、撤销、编辑、暂停恢复与逐级返回',async t=>{
  const {store}=openFixture(t);
  const ui=fixture(t,store,{create:true});
  await ui.load();
  ui.tap('自定义');
  ui.render().find(n=>n.type==='dialog').props.onClose();
  ui.tap('喝水');
  ui.get('习惯名称').onChangeText('温水');
  ui.get('提醒我').onValueChange(true);
  ui.get('提醒我 · HH:mm').onChangeText('09:30');
  await ui.tap('保存');
  const [habit]=(await store.readPlanner()).plans;
  assert.equal(habit.name,'温水');
  assert.equal(habit.reminder,'09:30');
  const add=ui.get('温水 · 增加一次').onPress;
  await Promise.all([add(),add()]);
  assert.equal((await store.readPlanner()).plans.find(r=>r.kind==='check').amount,1);
  await ui.render().find(n=>n.type==='undo').props.onUndo();
  assert.equal((await store.readPlanner()).plans.length,1);
  ui.tap('温水');
  ui.tap('编辑习惯');
  ui.get(translate('zh','today_goal')).onChangeText('1');
  await ui.tap('保存');
  await ui.tap('增加一次');
  assert.ok(ui.get('调整记录'));
  ui.back();
  ui.tap('管理习惯');
  await ui.tap('暂停习惯');
  assert.equal((await store.readPlanner()).plans.find(r=>r.kind==='habit').paused,true);
  await ui.tap('恢复习惯');
  ui.tap('温水');
  ui.tap('更多选项');
  ui.tap('归档习惯');
  await ui.alerts.pop()[2][1].onPress();
  await ui.tap('恢复习惯');
  ui.back();
  ui.back();
  assert.ok(ui.get('温水 · 调整记录'));
  assert.deepEqual(ui.calls,[]);
  ui.back();
  assert.deepEqual(ui.calls,['close']);
  assert.deepEqual(ui.alerts,[]);
});

test('时长习惯从日历补记，保留专注，九语明暗渲染，启动时传递关联任务',async t=>{
  const {store}=openFixture(t);
  const day=planner.dayKey(Date.now()),past=planner.shiftDay(day,-1);
  const h={id:'h',kind:'habit',day:past,days:[0,1,2,3,4,5,6],name:'阅读',goal:30,unit:'minutes'};
  await store.changePlans([h,{kind:'task',day,id:'task',name:'书',minutes:40,habitId:h.id}]);
  await store.saveFocusSession({id:'s',duration:600,timestamp:Date.parse(past+'T10:00:00'),habitId:h.id});
  const ui=fixture(t,store);
  await ui.load();
  ui.tap('本周达标率');
  ui.tap('阅读');
  if(past.slice(0,7)!==day.slice(0,7)) ui.tap(translate('zh','review_prev'));
  ui.render().find(n=>n.props.accessibilityLabel?.startsWith(past)).props.onPress();
  ui.get('只填写额外补记的分钟数').onChangeText('1440');
  await ui.tap('保存');
  assert.equal(ui.alerts.pop()[0],translate('zh','today_invalid'));
  ui.get('只填写额外补记的分钟数').onChangeText('20');
  await ui.tap('保存');
  const {plans,sessions}=await store.readPlanner();
  assert.equal(planner.dayTotals(plans,sessions,past).habits.get('h'),1800);
  for(const lang of Object.keys(translations)) for(const dark of [false,true]) {
    ui.appearance(lang,dark);
    const nodes=ui.render();
    assert.ok(nodes.some(n=>n.text===translate(lang,'habit_milestones')));
    assert.ok(nodes.some(n=>n.props.label===translate(lang,'pomodoro.startFocus')));
    assert.ok(!nodes.some(n=>/habit_\w+/.test(n.text)));
  }
  ui.appearance('zh',false);
  await ui.tap(translate('zh','pomodoro.startFocus'));
  assert.equal(ui.calls[0],'close');
  assert.equal(ui.calls[1][0],'Home');
  assert.equal(ui.calls[1][1].plan.taskId,'task');
  assert.equal(ui.calls[1][1].plan.habitId,'h');
  assert.deepEqual(ui.alerts,[]);
});
