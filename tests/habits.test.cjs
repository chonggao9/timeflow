const test=require('node:test');
const assert=require('node:assert/strict');
const {openFixture}=require('./fixtures/sqlite.cjs');
const {loadWithAdapters}=require('./fixtures/load-with-adapters.cjs');
const {habitLogs,habitStats,habitTarget,reviseHabit}=require('../src/utils/habits.js');
const {shiftDay,dayTotals,validPlan}=require('../src/utils/planner.js');
const {buildPackage,validatePackage}=require('../src/backup/format.js');

const h={kind:'habit',id:'h',day:'2026-01-01',name:'阅读',unit:'minutes',days:[0,1,2,3,4,5,6],goal:30};
const date=n=>shiftDay(h.day,n);
const logs=n=>new Map(Array.from({length:n},(_,i)=>[date(i),{amount:1800}]));

test('跨月跨年，今天尚未达标保留连续记录，漏掉计划日后重新计算',()=>{
  const log=logs(100);
  assert.deepEqual(habitStats(h,log,date(100)),{total:101,completed:100,streak:100,best:100,rate:99,sum:180000});
  assert.equal(habitStats(h,log,date(101)).streak,0);
  log.set(date(101),{amount:1800});
  assert.equal(habitStats(h,log,date(101)).streak,1);
  log.set(date(100),{amount:1800});
  assert.equal(habitStats(h,log,date(101)).best,102);
  assert.equal(habitStats(h,log,date(366)).total,367);
  assert.equal(habitStats(h,log,date(-1)).total,0);
});

test('编辑目标、暂停和恢复保留过去的规则，休息日跳过且重复编辑不追加历史',()=>{
  const a=reviseHabit(h,{...h,goal:40},date(3));
  const b=reviseHabit(a,{...a,goal:45,days:[0,1]},date(3));
  assert.equal(b.priorRules.length,1);
  assert.equal(habitTarget(b,date(2)),1800);
  assert.equal(habitTarget(b,date(3)),2700);
  const c=reviseHabit(b,{...b,paused:true},date(4));
  const d=reviseHabit(c,{...c,paused:false},date(8));
  const log=logs(3);
  log.set(date(3),{amount:2700});
  log.set(date(10),{amount:2700});
  for(let i=4;i<10;i++) assert.equal(habitTarget(d,date(i)),0);
  assert.equal(habitStats(c,log,date(7)).streak,4);
  assert.deepEqual(habitStats(d,log,date(10)),{total:5,completed:5,streak:5,best:5,rate:100,sum:10800});
  const archived={...h,archived:true,until:date(3)};
  const back=reviseHabit(archived,{...h},date(8));
  assert.equal(habitTarget(back,date(3)),0);
  assert.equal(habitStats(back,log,date(8)).streak,3);
  assert.equal(habitStats(archived,log,date(12)).total,3);
  assert.equal(habitStats(archived,log,date(12)).sum,10800);
});

test('旧习惯有效，非法提醒时间、图标、时段、历史规则拒绝写入',()=>{
  assert.ok(validPlan(h));
  for(const extra of [{habitIcon:'bad'},{habitColor:6},{paused:'yes'},{period:'bad'},{reminder:'24:01'},
    {priorRules:[{days:[1],goal:1,until:'2026-02-30'}]},
    {priorRules:[{days:[0],goal:1,until:date(5)},{days:[1],goal:1,until:date(1)}]}])
    assert.equal(validPlan({...h,...extra}),false);
});

for(const on of [false,true]) test('习惯在新旧仓储、回顾、备份、覆盖和合并中一致 '+on,async t=>{
  const {store}=openFixture(t,'',{flags:{focus:on,snapshot:on,backup:on,batchMerge:on,batchReplace:on}});
  const day=date(2);
  const habit=reviseHabit(h,{...h,goal:45,period:'evening',habitIcon:'book-outline',habitColor:2,reminder:'20:30'},day);
  const manual={kind:'manual',id:'m',habitId:h.id,minutes:5,day};
  const check={kind:'check',id:'check:'+day+':h',habitId:h.id,minutesUnit:true,amount:600,day};
  await store.changePlans([habit,manual,check]);
  await store.saveFocusSession({id:'s',timestamp:Date.parse(day+'T16:30:00'),duration:1800,habitId:h.id});
  const pkg=buildPackage(await store.readBackupTables(),{});
  assert.equal(pkg.v,3);
  assert.ok(validatePackage(JSON.stringify(pkg)).ok);
  await store.clearAll();
  assert.deepEqual(await store.readReminderHabits(),[]);
  await store.replaceAllData(pkg.data);
  await store.importRecords(pkg.data);
  assert.deepEqual(await store.readReminderHabits(),[habit]);
  const {plans,focusSessions,revision}=await store.readInsightsSnapshot(null,'review');
  assert.equal(await store.readInsightsSnapshot(revision,'review'),null);
  assert.equal((await store.readInsightsSnapshot(null)).plans,undefined);
  const log=habitLogs(plans,focusSessions).get(h.id);
  assert.deepEqual(log.get(day),{manual:300,check:600,focus:1800,amount:2700});
  assert.equal(habitStats(habit,log,day).completed,1);
  assert.equal(dayTotals(plans,focusSessions,day).habits.get(h.id),2700);
  await store.changePlans([],[check.id],revision);
  await assert.rejects(store.changePlans([check],[],revision),/CONFLICT/);
  const updated=await store.readPlanner();
  assert.equal(habitLogs(updated.plans,updated.sessions).get(h.id).get(day).amount,2100);
});

test('Android 7 只按通知权限排期，Android 8 起还需可用渠道',async()=>{
  for (const Version of [24,25,26]) {
    let granted=true,scheduled=0,channel=null;
    const {syncHabitReminders:sync}=loadWithAdapters('src/services/habitReminders.js',{
      'react-native':{Platform:{OS:'android',Version}},
      '../storage/store':{readReminderHabits:async()=>[{...h,reminder:'07:05'}]},
      '../pomodoro/reminderAccess':{},
      '../pomodoro/notifications':{ensureNotificationSetup:async()=>{}},
      'expo-notifications':{
        AndroidImportance:{DEFAULT:3,NONE:0},SchedulableTriggerInputTypes:{DAILY:'daily'},
        setNotificationChannelAsync:async()=>{},getNotificationChannelAsync:async()=>channel,
        getPermissionsAsync:async()=>({granted}),getAllScheduledNotificationsAsync:async()=>[],
        scheduleNotificationAsync:async()=>{scheduled++;},
      },
    });
    assert.equal(await sync(k=>k),Version<26);
    channel={importance:0};
    if(Version>=26) assert.equal(await sync(k=>k),false);
    granted=false;
    assert.equal(await sync(k=>k),false);
    assert.equal(scheduled,Version<26?1:0);
  }
});

test('独立日/周提醒按 ID 更新，暂停、归档和清空不会取消专注提醒，后台不申请权限',async()=>{
  let granted=false,asked=0,scheduled=0;
  let plans=[{...h,reminder:'07:05'}];
  const pending=new Map([['focus',{identifier:'focus'}]]);
  const settings=[];
  const {syncHabitReminders:sync,habitPermission,habitSettings}=loadWithAdapters('src/services/habitReminders.js',{
    'react-native':{Platform:{OS:'android',Version:33}},
    '../storage/store':{readReminderHabits:async()=>plans},
    '../pomodoro/reminderAccess':{openReminderSettings:async issue=>settings.push(issue.channelId)},
    '../pomodoro/notifications':{ensureNotificationSetup:async()=>{}},
    'expo-notifications':{
      AndroidImportance:{DEFAULT:3,NONE:0},SchedulableTriggerInputTypes:{DAILY:'daily',WEEKLY:'weekly'},
      setNotificationChannelAsync:async()=>{},getNotificationChannelAsync:async()=>({importance:3}),
      getPermissionsAsync:async()=>({granted,canAskAgain:true}),
      requestPermissionsAsync:async()=>{asked++;return {granted:granted=true};},
      getAllScheduledNotificationsAsync:async()=>[...pending.values()],
      scheduleNotificationAsync:async row=>{scheduled++;pending.set(row.identifier,row);},
      cancelScheduledNotificationAsync:async id=>pending.delete(id),
    },
  });
  const t=k=>k;
  assert.equal(await sync(t),false);
  assert.equal(asked,0);
  await habitSettings();
  assert.ok(await habitPermission(t,true));
  await habitSettings();
  assert.deepEqual(settings,[undefined,'daily-habits']);
  await Promise.all([sync(t),sync(t)]);
  assert.equal(asked,1);
  assert.equal(scheduled,1);
  assert.deepEqual(pending.get('habit:h:-1').trigger,{type:'daily',hour:7,minute:5,channelId:'daily-habits'});
  plans=[{...plans[0],days:[0,2],name:'写作',reminder:'08:35'}];
  await sync(t);
  assert.equal(pending.has('habit:h:-1'),false);
  assert.equal(pending.get('habit:h:0').trigger.weekday,1);
  assert.equal(pending.get('habit:h:2').trigger.weekday,3);
  assert.equal(pending.get('habit:h:2').content.body,'写作');
  const active=plans[0];
  for(const state of [{paused:true},{archived:true},null]){
    plans=[active];
    await sync(t);
    assert.equal(pending.size,3);
    plans=state?[{...active,...state}]:[];
    await sync(t);
    assert.deepEqual([...pending.keys()],['focus']);
  }
});
