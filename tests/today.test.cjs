const test = require('node:test');
const assert = require('node:assert/strict');
const { openFixture } = require('./fixtures/sqlite.cjs');
const { buildPackage, validatePackage } = require('../src/backup/format.js');
const { dayTotals, dayKey } = require('../src/utils/planner.js');
const engine = require('../src/pomodoro/engine.js');
const { dayActivity, scenePeriod, timelineRows } = require('../src/utils/todayOverview.js');
const { buildReview } = require('../src/utils/timeReview.js');

test('今日山景按本地时间切换，午夜继续夜景',()=>{
  const period=hour=>scenePeriod(new Date(2026,11,23,hour).getTime());
  assert.deepEqual([0,4,5,11,12,16,17,18,19,23].map(period),
    ['night','night','morning','morning','afternoon','afternoon','dusk','dusk','night','night']);
});

for (const enabled of [false,true]) test('今日概览与每日回顾同口径，计划和实录同分钟独立显示 '+enabled,async t=>{
  const {store}=openFixture(t,'',{flags:{snapshot:enabled,focus:enabled,travel:enabled}});
  const now=new Date(2026,11,23,12,0).getTime();
  const minute=60000;
  const session={id:'s',timestamp:now-30*minute,duration:1200,countUp:true};
  await store.saveFocusSession(session);
  await store.saveFocusSession({...session,id:'future',timestamp:now+1});
  await store.saveFocusSession({...session,id:'old',timestamp:now-86400000});
  const points=[
    {id:'a',timestamp:now-100*minute,tripId:'work'},
    {id:'b',timestamp:now-90*minute,tripId:'work'},
    {id:'c',timestamp:session.timestamp,tripId:'home'},
    {id:'d',timestamp:now-15*minute,tripId:'home'},
    {id:'e',timestamp:now+1,tripId:'home'},
  ];
  await store.importRecords({trips:[{id:'work',startTs:points[0].timestamp},
    {id:'home',name:'回家',startTs:points[2].timestamp}],records:points,focusSessions:[]});
  const home=await store.readHomeSnapshot((await store.readPlanner()).revision,now);
  assert.equal(home.history,null);
  home.trips.find(trip=>trip.id==='home').isActive=true;
  const report=buildReview({records:points,focusSessions:home.focus},now,'day',now);
  const data=dayActivity(home,now);
  assert.deepEqual(report.totals,{focus:1200,travel:1500});
  assert.equal(data.focus,report.totals.focus);
  assert.equal(data.travel,report.totals.travel);
  assert.equal(data.activeTrip.name,'回家');
  assert.equal(dayActivity(home,now+91*minute).activeTrip,undefined);
  const rows=timelineRows([{id:'t',start:690},{id:'t2',start:690},{id:'free'}],data);
  assert.deepEqual(rows.map(r=>r.minute),[620,690]);
  assert.deepEqual(rows[1].plans.map(p=>p.id),['t','t2']);
  assert.equal(rows[1].events[0].session.countUp,true);
  assert.equal(rows[1].events[1].trip.tripId,'home');
});

test('正计时暂停和重载不增加时长，不自动结算', () => {
  const start = Date.now();
  let s = engine.start({ ...engine.createState(), countUp: true }, start, 'a');
  s = engine.pause(s, start + 61000);
  assert.equal(engine.elapsedSeconds(s, start + 90000), 61);
  s = engine.start(JSON.parse(JSON.stringify(s)), start + 90000);
  assert.equal(engine.elapsedSeconds(s, start + 100000), 71);
  assert.equal(engine.isEnded(s, start + 9999999), false);
  assert.equal(s.endAt, null);
});

for (const on of [false, true]) test('V5 关联、补记、去重和 V3 往返 ' + on, async t => {
  const {store, db} = openFixture(t, '', {flags:{focus:on, backup:on, batchMerge:on, batchReplace:on}});
  const day = dayKey(Date.now());
  const habit = {kind:'habit',id:'h',name:'read',unit:'minutes',goal:60,day,days:[0,1,2,3,4,5,6]};
  const task = {kind:'task',id:'t',name:'book',day,habitId:'h',minutes:60};
  const manual = {kind:'manual',id:'m',day,minutes:15,taskId:'t',habitId:'h'};
  await store.changePlans([habit, task, manual]);
  for (const minutes of [25,20,20]) await store.saveFocusSession({id:String(minutes), timestamp:Date.now(),
    duration:minutes*60, taskId:'t', habitId:'h', countUp:minutes===20, complete:minutes===20});
  const tables = await store.readBackupTables();
  assert.equal(db.prepare('PRAGMA user_version').get().user_version,5);
  const pkg = buildPackage(tables,{});
  assert.equal(pkg.v,3);
  assert.ok(validatePackage(JSON.stringify(pkg)).ok);
  assert.ok(!validatePackage({...pkg,data:{...pkg.data,plans:pkg.data.plans.map(r=>r.id==='m'?{...r,taskId:'missing'}:r)}}).ok);
  await store.clearAll();
  await store.replaceAllData(pkg.data);
  await store.importRecords(pkg.data);
  const {plans, focusSessions} = await store.readBackupTables();
  assert.equal(focusSessions.length,2);
  assert.equal(plans.find(r=>r.id==='t').done,true);
  const total = dayTotals(plans,focusSessions,day);
  assert.equal(total.focus,2700);
  assert.equal(total.manual,900);
  assert.equal(total.tasks.get('t'),3600);
  assert.equal(total.habits.get('h'),3600);
  await store.changePlans([],['m']);
  await store.deleteFocusSession('20');
  const after = await store.readBackupTables();
  assert.equal(dayTotals(after.plans,after.focusSessions,day).tasks.get('t'),1500);
  assert.ok(validatePackage(buildPackage(after,{})).ok);
});

test('V4 升级保留设备、旧专注、版本，重启后不重复迁移',async t=>{
  const {db,store,reload,filename}=openFixture(t);
  await store.saveFocusSession({id:'old',timestamp:123,duration:42});
  const before=await store.readBackupTables();
  db.exec('DROP TABLE plans; PRAGMA user_version=4');
  const upgraded=reload({});
  assert.deepEqual(await upgraded.readBackupTables(),before);
  assert.deepEqual(await reload({}).readBackupTables(),before);
  const reader=new (require('node:sqlite').DatabaseSync)(filename,{readOnly:true});
  try {
    assert.equal(reader.prepare('PRAGMA user_version').get().user_version,5);
    assert.deepEqual(reader.prepare('PRAGMA foreign_key_check').all(),[]);
  } finally { reader.close(); }
});

test('正计时不计为完整番茄或提前结束，删除和重复提交不重复入账',async t=>{
  const {store}=openFixture(t);
  const {computeFocusMetrics}=require('../src/utils/analytics.js');
  const now=Date.now();
  await store.saveFocusSession({id:'down',timestamp:now,duration:1500});
  await store.saveFocusSession({id:'up',timestamp:now,duration:1200,countUp:true});
  await store.saveFocusSession({id:'up',timestamp:now,duration:1200,countUp:true});
  const m=computeFocusMetrics(await store.getFocusHistory(),1);
  assert.deepEqual([m.totalDurationSec,m.completedPomodoros,m.partialCount,m.countUpCount,m.avgPomodoroMin],[2700,1,0,1,25]);
});

test('旧包覆盖前明确预览移除量，V3 安全副本可撤销，旧版合并保留计划',async t=>{
  const {diskBackup}=require('./fixtures/disk-backup.cjs');
  const {store}=openFixture(t);
  const api=diskBackup(t,store);
  const row={id:'m',kind:'manual',day:'2026-01-01',minutes:90};
  await store.changePlans([row]);
  for (const v of [1,2]) {
    const pkg=buildPackage(v===2?{routes:[]}:{});
    assert.equal(pkg.v,v);
    const preview=await api.previewRestore(pkg);
    assert.equal(preview.tables.plans.removed,1);
    assert.equal(preview.replaceOverwritten,1);
    assert.equal((await api.restoreFromPackage(pkg,'merge',preview)).ok,true);
    assert.deepEqual((await store.readBackupTables()).plans,[row]);
    const result=await api.restoreFromPackage(pkg,'replace',await api.previewRestore(pkg));
    assert.equal(result.ok,true);
    assert.match(result.safeName,/-v3/);
    assert.deepEqual((await store.readBackupTables()).plans,[]);
    assert.equal((await api.undoRestore(result.safeName,result.safeFingerprint)).ok,true);
    assert.deepEqual((await store.readBackupTables()).plans,[row]);
  }
});

test('关联写入失败整体回滚，旧版快照不能覆盖后写入的数据',async t=>{
  const {store,db}=openFixture(t);
  const row={kind:'task',id:'x',name:'X',minutes:45,day:'2026-01-01'};
  const revision=await store.changePlans([row]);
  db.exec("CREATE TRIGGER inject BEFORE UPDATE ON plans BEGIN SELECT RAISE(ABORT,'FAIL'); END");
  await assert.rejects(store.saveFocusSession({id:'s',timestamp:500,duration:120,taskId:'x',complete:true}));
  assert.deepEqual(await store.getFocusHistory(),[]);
  assert.equal((await store.readPlanner()).revision,revision);
  db.exec('DROP TRIGGER inject');
  await store.changePlans([{...row,done:true}],[],revision);
  await assert.rejects(store.changePlans([row],[],revision),/CONFLICT/);
});
