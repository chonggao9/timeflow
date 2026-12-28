import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, PanResponder, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FlashList } from '@shopify/flash-list';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Circle } from 'react-native-svg';
import { useI18n } from '../i18n/LanguageContext';
import { useTheme } from '../theme/ThemeContext';
import { Scene, Touch, Gradient } from '../components/Surface';
import { Btn, Field, Dialog } from '../components/Controls';
import { UndoNotice } from '../components/Feedback';
import { changePlans, readHomeSnapshot, readPlanner } from '../storage/store';
import { TODAY_VIEW_KEY } from '../storage/preferenceKeys';
import { loadState } from '../pomodoro/stateStore';
import { notifyDataChanged } from '../backup/schedule';
import { FOCUS_CATEGORIES, getCategoryMeta } from '../utils/focusCategories';
import { dayKey, shiftDay, dayTotals, validPlan, taskTotal } from '../utils/planner';
import { dayActivity, timelineRows } from '../utils/todayOverview';
import { formatTripDuration, isPlaceholderName } from '../utils/stats';
import { formatLocalTime } from '../utils/dateUtils';
import { isUnnamedFocus } from '../utils/focusRules';
import HabitsScreen from './HabitsScreen';
import { habitTarget } from '../utils/habits';
import { habitTone, habitIcon } from '../components/habits/appearance';
import TodayOverview from '../components/TodayOverview';
import { TimeReviewScreen } from './InsightsScreen';

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2);
const pad = n => String(n).padStart(2,'0');
const clock = n => pad(Math.floor(n / 60)) + ':' + pad(n % 60);
const week = [1,2,3,4,5,6,0];
const weekday = d => new Date(d + 'T12:00:00').getDay();
const active = (h,d) => habitTarget(h,d)>0;
const labelDay = (d,lang) => new Date(d+'T12:00:00').toLocaleDateString(lang,{weekday:lang.startsWith('zh')?'narrow':'short'});
const byOrder = (a,b) => Number(!!b.star)-Number(!!a.star) || (a.order || 0)-(b.order || 0);

function Block({ task, move, edit, left, width, compact = false }) {
  const {colors} = useTheme();
  const [offset,setOffset] = useState(0);
  const drag = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderMove: (_,g) => setOffset(Math.round(g.dy/24)*24),
    onPanResponderTerminate: () => setOffset(0),
    onPanResponderRelease: (_,g) => {
      setOffset(0);
      const start = Math.max(0,Math.min(1440-task.span,task.start + Math.round(g.dy/24)*15));
      if (start !== task.start) move([{...task,start}]);
    },
  }),[task,move]);
  const start = Math.max(0, Math.min(1440-task.span, task.start + offset/24*15));
  const layout = compact ? { minHeight:48, backgroundColor:colors.surfaceSecondary, paddingRight:5 } :
    { position:'absolute', top:task.start*1.6+offset, left, width, zIndex:offset?2:1,
      height:Math.max(48,task.span*1.6-2), backgroundColor:colors.primaryTint };
  return <View style={[s.row,layout,{borderRadius:12,overflow:'hidden'}]}>
    <View {...drag.panHandlers} style={{padding:5}}><Ionicons name="reorder-two" size={18} color={colors.primary}/></View>
    <Touch style={[s.flex,s.hit]} onPress={()=>edit(task)}>
      <Text numberOfLines={2} style={{color:compact?colors.textPrimary:colors.primaryStrong}}>
        {task.done?'✓ ':''}{task.name}{!compact && ' · '+clock(start)+'–'+clock(start+task.span)}
      </Text>
      {compact && <Text style={{fontSize:12,color:colors.textSecondary}}>{clock(start)}–{clock(start+task.span)}</Text>}
    </Touch>
  </View>;
}

function Timeline({ tasks, edit, create, save, scroll, compare }) {
  const {colors} = useTheme();
  const {t} = useI18n();
  const [width,setWidth] = useState(0);
  const slots = compare ? [] : tasks.filter(r=>r.start!=null).sort((a,b)=>a.start-b.start);
  const groups = [];
  for (const item of slots) {
    let group = groups[groups.length-1];
    if (!group || group.end<=item.start) {
      group={end:0,items:[]};
      groups.push(group);
    }
    group.end=Math.max(group.end,item.start+Math.max(30,item.span));
    group.items.push(item);
  }
  const list = useRef(null);
  return <View>
    {tasks.some(r=>r.start==null) && <View style={s.wrap}>
      <Text style={{color:colors.textSecondary}}>{t('today_free')}</Text>
      {tasks.filter(r=>r.start==null).map(r=><Touch key={r.id} style={[s.chip,{backgroundColor:colors.card}]} onPress={()=>edit(r)}>
        <Text style={{color:colors.primary}}>{r.name}</Text></Touch>)}
    </View>}
    {!compare && <ScrollView ref={list} nestedScrollEnabled style={{height:510}} onScroll={e=>{scroll.current=e.nativeEvent.contentOffset.y;}}
      onLayout={()=>list.current?.scrollTo({y:scroll.current,animated:false})}>
      {Array.from({length:24},(_,i)=><Touch key={i} style={{height:96,borderTopWidth:1,borderColor:colors.divider}}
        onPress={e=>create(i*60+Math.min(3,Math.floor((e.nativeEvent.locationY || 0)/24))*15)}>
        <Text style={{fontSize:12,color:colors.textSecondary}}>{clock(i*60)}</Text>
      </Touch>)}
      <View pointerEvents="box-none" style={[StyleSheet.absoluteFill,{left:45}]} onLayout={e=>setWidth(e.nativeEvent.layout.width)}>
        {groups.map(g=>g.items.map((task,i)=><Block key={task.id} task={task} edit={edit} move={save}
          width={Math.max(0,width/g.items.length-1)} left={i*width/g.items.length}/>))}
      </View>
    </ScrollView>}
  </View>;
}

export default function TodayScreen({navigation,route}) {
  const {t,lang} = useI18n();
  const {colors} = useTheme();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const [now,setNow] = useState(Date.now);
  const today = dayKey(now);
  const [selected,select] = useState(null);
  const day = selected || today;
  const [snapshot,setSnapshot] = useState({plans:[],sessions:[]});
  const [timer,setTimer] = useState(null);
  const [panel,setPanel] = useState(null);
  const {sheet='',draft,owner}=panel || {};
  // 入口和草稿一起选定。同一面板内可以切换表单，其他入口不能覆盖它。
  function open(sheet,draft,from=null) {
    const next={sheet,draft,owner:{}};
    setPanel(current=>current===from?next:current);
  }
  function setDraft(draft) {
    setPanel(current=>current && current.owner===owner?{...current,draft}:current);
  }
  function close() {
    setPanel(current=>current?.owner===owner?null:current);
  }
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState(false);
  const [undo,setUndo] = useState(null);
  const [timeline,setTimeline] = useState(false);
  const [actual,setActual] = useState(true);
  const {width,fontScale} = useWindowDimensions();
  const compact = width < 360 || fontScale > 1.15;
  const [expanded,setExpanded] = useState(false);
  const [picking,setPicking] = useState(false);
  const list = useRef(null);
  const offsets = useRef([0,0]);
  const timeScroll = useRef(7*96);
  const lock = useRef(false);
  const request = useRef(0);
  const activeDay = useRef(null);
  const {plans,sessions,home} = snapshot;
  const activity = useMemo(()=>home && dayActivity(home,now),[home,now]);
  const totals = useMemo(()=>dayTotals(plans,activity?.sessions || [],day),[plans,activity,day]);
  const all = plans.filter(r=>r.kind==='task' && !r.archived);
  const tasks = all.filter(r=>r.day===day && !r.cancelled).sort(byOrder);
  const pending = tasks.filter(r=>!r.done && !r.forward);
  const finished = tasks.filter(r=>r.done || r.forward);
  const habits = plans.filter(r=>r.kind==='habit' && active(r,day));
  const manual = plans.filter(r=>r.kind==='manual' && r.day===day);
  const yesterday = shiftDay(day,-1);
  const previous = all.filter(r=>r.day===yesterday && !r.done && !r.forward && !r.cancelled);
  const due = tasks.filter(r=>r.done).length;
  const goal = tasks.reduce((n,r)=>n+r.minutes,0);
  const spent = r=>totals.tasks.get(r.id)||0;
  const invested = tasks.reduce((sum,task)=>sum+spent(task),0);
  const hasActual = day<=today && !!(activity?.sessions.length || activity?.trips.length);
  const compare = timeline && actual && hasActual;
  const rows = compare ? timelineRows(tasks,activity) : [];
  const minutes = sec=>Math.floor(sec/60)+' '+t('common.minutes');
  const text = {color:colors.textPrimary};
  const sub = {color:colors.textSecondary,fontSize:13};
  const card = [s.card,{backgroundColor:colors.card}];
  const title = [text,s.title];
  const units = {minutes:t('today_minutes'),times:t('today_times'),once:t('today_once')};
  const fail = ()=>Alert.alert(t('common.tip'),t('home.failBody'));
  const refresh = useCallback(async()=>{
    if(activeDay.current!==day) return;
    const seq=++request.current;
    setNow(Date.now());
    try {
      const start = new Date(shiftDay(day,-30)+'T00:00:00').getTime();
      const end = new Date(shiftDay(day,1)+'T00:00:00').getTime();
      const [data,state]=await Promise.all([readPlanner(start,end),loadState()]);
      if(seq!==request.current) return;
      // 相同版本只读所选日，跳过首页推荐用的 90 天历史。
      const home = await readHomeSnapshot(data.revision, new Date(day+'T12:00:00').getTime());
      const current = home.revision === data.revision ? data : await readPlanner(start,end);
      if(seq!==request.current) return;
      if(current.revision!==home.revision) throw new Error('STALE_SNAPSHOT');
      setSnapshot({...current,day,home});
      setTimer(state);
      setNow(Date.now());
      setError(false);
    } catch { if(seq===request.current) setError(true); }
  },[day]);
  useFocusEffect(useCallback(()=>{
    activeDay.current=day;
    refresh();
    const listener=AppState.addEventListener('change',status=>{if(status==='active') refresh();});
    const id=setInterval(()=>setNow(Date.now()),30000);
    return ()=>{
      request.current++;
      activeDay.current=null;
      listener.remove();
      clearInterval(id);
      setUndo(null);
      setPanel(current=>['daily','habits'].includes(current?.sheet)?null:current);
    };
  },[day,refresh]));
  useEffect(()=>{AsyncStorage.getItem(TODAY_VIEW_KEY).then(v=>setTimeline(v==='time')).catch(()=>{});},[]);
  useEffect(()=>{
    if(route.params?.manage) setPanel({sheet:'habits',draft:{},owner:{}});
    if(route.params?.picking) {select(null);setPicking(true);switchView(false);}
    if(route.params?.manage || route.params?.picking) navigation.setParams({manage:false,picking:false});
  },[navigation,route.params]);
  useEffect(()=>{
    if (!undo) return;
    const id=setTimeout(()=>setUndo(null),4500);
    return ()=>clearTimeout(id);
  },[undo]);
  function navigate(target) {
    close();
    setPicking(false);
    navigation.navigate(target);
  }
  async function save(changes,remove=[],reverting=false) {
    if(lock.current || !snapshot.revision) return;
    lock.current=true;
    setBusy(true);
    try {
      const ids=new Set([...changes.map(r=>r.id),...remove]);
      const before=plans.filter(r=>ids.has(r.id));
      const revision=await changePlans(changes,remove,snapshot.revision);
      setUndo(reverting ? null : {revision,before,remove:changes.filter(r=>!before.some(x=>x.id===r.id)).map(r=>r.id)});
      notifyDataChanged();
      close();
      await refresh();
    } catch {fail();await refresh();}
    finally {lock.current=false;setBusy(false);}
  }
  function edit(row,from=null) {
    open(row.kind,{...row,clock:row.start==null?'':clock(row.start)},from);
  }
  function create(start,from=null) {
    const minutes=start==null?0:Math.min(60,1440-start);
    edit({kind:'task',id:uid(),day:sheet==='inbox'?'':day,name:'',start,span:minutes,minutes,order:Date.now()},from);
  }
  function submit() {
    const {clock:time,...r}=draft;
    if (r.name!=null) r.name=r.name.trim();
    if (r.kind==='task') {
      if (r.star && r.day && all.filter(x=>x.day===r.day && x.id!==r.id && x.star && !x.cancelled).length>=3)
        return Alert.alert(t('today_priority'));
      r.minutes=Number(r.minutes);
      if (time && r.day) {
        if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return Alert.alert(t('today_clock'));
        r.start=Number(time.slice(0,2))*60+Number(time.slice(3));
        r.span=Number(r.span||r.minutes||30);
      } else {delete r.start;delete r.span;}
      r.original ??= r.minutes;
    }
    if (r.kind==='manual') {
      r.minutes=Number(r.minutes);
      if (r.taskId && plans.find(x=>x.id===r.taskId)?.day!==r.day) return Alert.alert(t('today_invalid'));
    }
    if (!validPlan(r) || (r.kind==='manual' && r.day>today)) return Alert.alert(t('today_invalid'));
    return save([r]);
  }
  function start(r) {
    if(timer?.sessionId && (timer.mode!=='focus' || (r.kind==='task' && timer.taskId===r.id) || (r.kind==='habit' && timer.habitId===r.id))) {
      navigate('Home');
      return;
    }
    if(timer?.pendingHarvests?.length) {
      Alert.alert(t('today_busy'));
      navigate('Home');
      return;
    }
    const minutes=r.kind==='habit'?r.goal:r.minutes;
    const used=r.kind==='habit'?totals.habits.get(r.id)||0:spent(r);
    const plan={name:r.name,minutes,used,category:r.category,taskId:r.kind==='task'?r.id:undefined,
      habitId:r.kind==='habit'?r.id:habits.find(h=>h.id===r.habitId)?.id,left:(minutes||0)-Math.floor(used/60)};
    close();setPicking(false);navigation.navigate('Home',{plan});
  }
  function log(task,from=null) {
    edit({kind:'manual',id:uid(),day,minutes:15,taskId:task?.id,habitId:task?.habitId,note:''},from);
  }
  function carry(row) {
    const id=uid();
    if (timer?.taskId===row.id && timer.sessionId) return Alert.alert(t('today_busy'));
    const used=dayTotals(plans,sessions,row.day).tasks.get(row.id)||0;
    save([{...row,forward:id},{...row,id,previous:row.id,day:shiftDay(row.day,1),star:false,
      minutes:Math.max(0,row.minutes-Math.floor(used/60)),start:undefined,span:undefined}]);
  }
  function reorder(delta) {
    const group=tasks.filter(r=>!!r.star===!!draft.star && !!r.done===!!draft.done);
    const i=group.findIndex(r=>r.id===draft.id);
    if(i<0 || !group[i+delta]) return;
    const [item]=group.splice(i,1);
    group.splice(i+delta,0,item);
    save(group.map((r,order)=>({...r,order})));
  }
  function check(h,detail=false) {
    const id='check:'+day+':'+h.id;
    const row=plans.find(r=>r.id===id)||{kind:'check',id,habitId:h.id,day,amount:0};
    if(detail || day!==today || (totals.habits.get(h.id)||0)>=habitTarget(h,day)) {
      open('habits',{habitId:h.id,initialDay:day});
    } else if(h.unit==='minutes') {
      const linked=pending.filter(r=>r.habitId===h.id);
      if(linked.length===1) start(linked[0]);
      else if(linked.length) open('pick',h);
      else start(h);
    } else return save([{...row,amount:row.amount+1}]);
  }
  function switchView(next) {
    setTimeline(next);
    AsyncStorage.setItem(TODAY_VIEW_KEY,next?'time':'list').catch(fail);
    const offset=offsets.current[Number(next)];
    requestAnimationFrame(()=>list.current?.scrollToOffset({offset,animated:false}));
  }
  const icon=(name,label,fn,color=colors.primary)=>(
    <Touch accessibilityLabel={label} onPress={fn} style={s.icon}>
      <Ionicons name={name} size={23} color={color}/>
    </Touch>);
  const choice=(label,fn,on=false,key=label)=>(
    <Touch key={key} onPress={fn} accessibilityState={{selected:on}} style={[s.chip,{backgroundColor:on?colors.primaryTint:colors.surfaceSecondary}]}>
      <Text style={{color:on?colors.primaryStrong:colors.textPrimary,fontWeight:on?'700':'400'}}>{on?'✓ ':''}{label}</Text>
    </Touch>);
  const button=(label,fn,key=label)=><Btn key={key} label={label} disabled={busy} variant="ghost" onPress={fn}/>;
  const restoreTask=r=>button(r.name+' · '+t('common.undo'),()=>save([{...r,cancelled:false}]),r.id);
  function taskRow(r) {
    const running=timer?.sessionId && timer.taskId===r.id;
    const progress=r.minutes ? spent(r)/(r.minutes*60) : 0;
    return <View style={[card,s.row,{marginBottom:4,padding:5}]}>
      {icon(r.done?'checkmark-circle':r.forward?'arrow-forward-circle-outline':'ellipse-outline',r.name+' '+t(r.done?'common.undo':'common.done'),
        ()=>r.forward?open('review'):running?navigation.navigate('Home'):save([{...r,done:!r.done}]),r.done?colors.accent:colors.textSecondary)}
      <Touch onPress={()=>edit(r)} style={[s.flex,{paddingVertical:8,gap:4}]}>
        <Text style={[text,{fontSize:16,fontWeight:'600',textDecorationLine:r.done?'line-through':'none'}]}>
          {r.name}{r.star && <Text style={{color:colors.warn}}> ★</Text>}
        </Text>
        <Text style={sub}>{[r.start!=null?clock(r.start):'',r.category?getCategoryMeta(r.category,t).name:'',
          r.forward?t('today_carry'):r.minutes?Math.floor(spent(r)/60)+' / '+r.minutes+' '+t('common.minutes'):minutes(spent(r))].filter(Boolean).join(' · ')}</Text>
        {progress>0 && !r.done && <View style={{backgroundColor:colors.surfaceSecondary,borderRadius:4}}>
          <View style={{height:4,borderRadius:4,width:Math.min(100,100*progress)+'%',backgroundColor:progress>1?colors.warn:colors.primary}}/>
        </View>}
      </Touch>
      {day===today && !r.done && !r.forward && <Touch style={s.icon} accessibilityLabel={t('tab_focus')+' '+r.name} onPress={()=>start(r)}>
        <View style={[s.round,{backgroundColor:colors.primaryTint}]}>
          <Ionicons name={running?'timer-outline':'play'} color={colors.primary} size={16}/>
        </View>
      </Touch>}
    </View>;
  }
  function eventInfo({session,trip}) {
    const duration = seconds=>formatTripDuration(seconds,lang);
    if (session) return {
      title:isUnnamedFocus(session.goalName)?t('home.unnamedFocus'):session.goalName,
      value:duration(session.duration),
      color:colors.primaryStrong,
    };
    const place = point=>isPlaceholderName(point.locationName)?t('common.unnamed'):point.locationName;
    return {
      title:trip.count===1?place(trip.records[0]):place(trip.records[0])+' → '+place(trip.records[trip.count-1]),
      value:trip.count===1?t('review_only'):duration(trip.durationMs/1000),
      color:colors.travel,
    };
  }
  function comparisonRow({minute,plans:scheduled,events}) {
    const time=clock(minute);
    return <View style={[s.compareRow,{backgroundColor:colors.card}]}>
      <Touch style={s.hit} accessibilityLabel={t('today_add')+' '+time} onPress={()=>create(minute)}>
        <Text style={sub}>{time}</Text>
      </Touch>
      <View style={[s.flex,{gap:6},!compact && s.row]}>
        <View style={[!compact && s.flex,{gap:5}]}>
          {scheduled.map(task=><Block key={task.id} task={task} move={save} edit={edit} compact />)}
          {!scheduled.length && !compact && <Touch style={s.hit} accessibilityLabel={t('today_add')+' '+time}
            onPress={()=>create(minute)}><Ionicons name="add" size={18} color={colors.textSecondary}/></Touch>}
        </View>
        <View style={[!compact && s.flex,{gap:5}]}>
          {events.map(event=>{
            const {session,trip}=event;
            const {title,value,color}=eventInfo(event);
            const kind=trip?t('tab_travel'):t('review_ended');
            return <Touch key={trip?'t:'+trip.tripId:'f:'+session.id}
              style={[s.event,{backgroundColor:trip?colors.travelTint:colors.primaryTint}]}
              accessibilityLabel={[time,kind,title,value].join(' · ')}
              onPress={()=>open('record',event)}>
              <Text numberOfLines={2} style={{color,fontWeight:'600'}}>{title}</Text>
              <Text style={{color,fontSize:12}}>{kind} · {value}</Text>
            </Touch>;
          })}
        </View>
      </View>
    </View>;
  }
  const first=shiftDay(day,-week.indexOf(weekday(day)));
  const days=week.map((_,i)=>shiftDay(first,i));
  const swipe=useMemo(()=>PanResponder.create({
    onMoveShouldSetPanResponder:(_,g)=>Math.abs(g.dx)>25 && Math.abs(g.dy)<15,
    onPanResponderRelease:(_,g)=>{if(Math.abs(g.dx)>56)select(shiftDay(day,g.dx>0?-7:7));},
  }),[day]);
  const header=<View style={{gap:10,paddingBottom:6}}>
    <View style={s.row}>
      <Touch accessibilityLabel={t('review_pick')+' '+day} onPress={()=>open('date',{day})} style={[s.wrap,s.flex,{minHeight:48}]}>
        <Text style={[title,{fontSize:26}]}>{t(day===today?'today_title':'today_plan')}</Text>
        <Text style={[sub,{flexShrink:1}]}>{new Date(day+'T12:00:00').toLocaleDateString(lang,
          {month:'short',day:'numeric',year:day.slice(0,4)===today.slice(0,4)?undefined:'numeric'})} ﹀</Text>
      </Touch>
      {icon('file-tray-outline',t('today_inbox'),()=>open('inbox'))}
      {day<=today && icon('create-outline',t('today_manual'),()=>log())}
    </View>
    <View {...swipe.panHandlers} style={s.row}>
      {days.map(d=><Touch key={d} onPress={()=>select(d===today?null:d)} accessibilityLabel={d} accessibilityState={{selected:d===day}}
        style={[s.flex,s.hit,{alignItems:'center',backgroundColor:d===day?colors.primary:undefined,borderRadius:16,paddingVertical:7},
          d===today && d!==day && {borderWidth:1,borderColor:colors.primary}]}>
        <Text style={{fontSize:12,color:d===day?colors.onPrimary:colors.textSecondary}}>{labelDay(d,lang)}</Text>
        <Text style={{fontSize:16,fontWeight:'600',color:d===day?colors.onPrimary:colors.textPrimary}}>{Number(d.slice(-2))}</Text>
        <View style={{width:4,height:4,borderRadius:2,backgroundColor:all.some(r=>r.day===d)?d===day?colors.onPrimary:colors.primary:undefined}}/>
      </Touch>)}
    </View>
    {activity && <TodayOverview now={now} day={day} today={today} done={due} count={tasks.length}
      budget={goal} spent={invested} activity={activity} timer={timer}
      onBudget={()=>open('review')} onAdd={()=>create()} onReview={()=>open('daily')}
      onFocus={()=>navigate('Home')} onTravel={()=>navigate('Travel')} />}
    <Touch style={[s.row,s.hit]} onPress={()=>open('habits',{initialDay:day})}>
      <Text style={[title,s.flex]}>{t('today_habits')}</Text>
      <Text style={sub}>{habits.filter(h=>totals.habits.get(h.id)>=habitTarget(h,day)).length} / {habits.length}  ›</Text>
    </Touch>
    {habits.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{backgroundColor:colors.card,borderRadius:20}}
      contentContainerStyle={{flexGrow:1,padding:8}}>
      {habits.map(h=>{
        const n=totals.habits.get(h.id)||0;
        const ratio=Math.min(1,n/habitTarget(h,day));
        const [color]=habitTone(h,colors);
        const amount=Math.floor(n/(h.unit==='minutes'?60:1));
        const goal=habitTarget(h,day)/(h.unit==='minutes'?60:1);
        return <Touch key={h.id} onPress={()=>check(h)} onLongPress={()=>check(h,true)}
          accessibilityLabel={[h.name,amount+' / '+goal,units[h.unit],ratio===1?t('common.done'):''].join(' ')}
          style={{minWidth:compact?78:64,flex:1,alignItems:'center',gap:4}}>
          <View style={s.icon}>
            <Svg width={48} height={48} style={StyleSheet.absoluteFill}>
              <Circle cx={24} cy={24} r={21} stroke={color} opacity={0.15} strokeWidth={3} fill="none"/>
              <Circle cx={24} cy={24} r={21} stroke={color} strokeWidth={3} fill="none" rotation={-90} origin="24,24"
                strokeDasharray={[132*ratio,132]} strokeLinecap="round"/>
            </Svg>
            <Ionicons name={habitIcon(h)} size={22} color={color}/>
            {ratio===1 && <View style={[s.check,{backgroundColor:colors.card}]}>
              <Ionicons name="checkmark-circle" size={18} color={color}/>
            </View>}
          </View>
          <Text style={[text,{fontSize:13,textAlign:'center'}]}>{h.name}</Text>
          {h.unit!=='once' && <Text style={sub}>{amount}/{goal}</Text>}
        </Touch>;
      })}
    </ScrollView>:button('+ '+t('today_habits'),()=>open('habits',{create:true}))}
    {picking && <>
      <Text style={text}>{t('today_pick')} · ▶</Text>
      {habits.filter(h=>h.unit==='minutes').map(h=>button(h.name,()=>start(h),h.id))}
    </>}
    <View style={s.wrap}>
      <Text style={[title,{flexGrow:1}]}>{t('today_plan')}</Text>
      <View style={[s.row,{backgroundColor:colors.surfaceSecondary,borderRadius:13,padding:3,maxWidth:'100%'}]}>
        {[false,true].map(next=>{
          const selected=timeline===next;
          const label=t(next?'today_line':'today_list');
          return <Touch key={label} onPress={()=>switchView(next)} accessibilityLabel={label}
            accessibilityState={{selected}} hitSlop={{top:7,bottom:7}}
            style={[s.tab,selected && {backgroundColor:colors.card}]}>
            <Text style={{fontSize:13,color:selected?colors.primary:colors.textSecondary,fontWeight:selected?'700':'400'}}>{label}</Text>
          </Touch>;
        })}
      </View>
      <Touch accessibilityLabel={t('today_add')} style={s.icon} onPress={()=>create()}>
        <View style={s.round}>
          <Gradient stops={colors.gradient} rounded={12} diagonal/>
          <Ionicons name="add" size={24} color={colors.white}/>
        </View>
      </Touch>
    </View>
    {timeline && hasActual && <View style={[s.row,{backgroundColor:colors.card,borderRadius:14,paddingHorizontal:12}]}>
      <Text style={[sub,s.flex,{textAlign:'center'}]}>{t('today_planned')}</Text>
      <Touch onPress={()=>setActual(!actual)} accessibilityRole="checkbox" accessibilityState={{checked:actual}}
        accessibilityLabel={t('today_actual')} style={[s.row,s.hit,s.flex]}>
        <Ionicons name={actual?'checkmark-circle-outline':'ellipse-outline'} size={17} color={colors.primary}/>
        <Text style={[sub,{color:colors.primary,flexShrink:1}]}>{t('today_actual')}</Text>
      </Touch>
    </View>}
    {timeline && <Timeline scroll={timeScroll} tasks={tasks} edit={edit} create={create} save={save} compare={compare}/>}
    {!tasks.length && !compare && button('+ '+t('today_add'),()=>create())}
  </View>;

  function field(key,label,numeric=false) {
    return <Field label={label} keyboardType={numeric?'number-pad':'default'} value={String(draft[key]??'')}
      onChangeText={value=>setDraft({...draft,[key]:value})} maxLength={numeric?4:120}/>;
  }
  function dateField() {
    return <>
      {field('day',t('today_date')+' · YYYY-MM-DD')}
      <View style={s.wrap}>
        {choice('− 1',()=>setDraft({...draft,day:shiftDay(draft.day||day,-1)}))}
        {choice(t('today_title'),()=>setDraft({...draft,day:today}))}
        {choice('+ 1',()=>setDraft({...draft,day:shiftDay(draft.day||day,1)}))}
        {sheet==='task' && choice(t('today_inbox'),()=>setDraft({...draft,day:''}),!draft.day)}
      </View>
    </>;
  }
  function form() {
    const r=draft;
    const exists=plans.find(x=>x.id===r.id);
    const linked=r.kind==='manual' && all.find(x=>x.id===r.taskId);
    const blocked=timer?.sessionId && timer.taskId===r.id;
    return <>
      {sheet==='task' && <>
        {field('name',t('today_plan'))}
        {exists && <Text style={sub}>{t('today_spent')} {minutes(taskTotal(plans,snapshot.linked,r))} / {minutes(60*r.original)}</Text>}
        {!r.previous && !r.forward && !spent(r) && dateField()}
        <View style={s.wrap}>
          {choice('★ '+t('today_priority'),()=>setDraft({...r,star:!r.star}),r.star)}
          {FOCUS_CATEGORIES.map(c=>choice(t(c.i18nKey),()=>setDraft({...r,category:r.category===c.key?undefined:c.key}),r.category===c.key,c.key))}
        </View>
        {field('minutes',t('today_budget')+' · '+t('common.minutes'),true)}
        {field('clock',t('today_clock'))}
        {!!r.clock && field('span',t('today_span'),true)}
        <Text style={sub}>{t('today_habits')}</Text>
        <View style={s.wrap}>{habits.filter(x=>x.unit==='minutes').map(x=>choice(x.name,
          ()=>setDraft({...r,habitId:r.habitId===x.id?undefined:x.id}),r.habitId===x.id,x.id))}</View>
        {field('note',t('today_note'))}
      </>}
      {sheet==='manual' && <>
        {dateField()}
        {field('minutes',t('today_manual')+' · '+t('common.minutes'),true)}
        {field('note',t('today_note'))}
        <Text style={sub}>{t('today_pick')}</Text>
        {r.taskId && button(t('today_unlink'),()=>setDraft({...r,taskId:undefined,habitId:undefined}))}
        <View style={s.wrap}>{all.filter(x=>x.day===r.day).map(x=>choice(x.name,()=>setDraft({...r,
          taskId:r.taskId===x.id?undefined:x.id,habitId:r.taskId===x.id?undefined:x.habitId}),r.taskId===x.id,x.id))}</View>
        {!!linked?.habitId && choice(t('today_sync'),()=>setDraft({...r,habitId:r.habitId?undefined:linked.habitId}),!!r.habitId)}
      </>}
      <Btn loading={busy} onPress={submit} label={t('common.save')}/>
      {exists && sheet==='task' && <>
        {exists.day===today && !exists.done && !exists.forward && button(t('tab_focus'),()=>start(exists))}
        {exists.day===day && day<=today && button(t('today_manual'),()=>log(exists,panel))}
        {button(t('route_up'),()=>reorder(-1))}
        {button(t('route_down'),()=>reorder(1))}
        {!blocked && !r.done && !r.forward && !!r.day && button(t('today_carry'),()=>carry(exists))}
        {!blocked && !r.done && !r.forward && button(t('today_cancel'),()=>save([{...exists,cancelled:true}]))}
      </>}
      {exists && !blocked && (sheet==='task'||sheet==='manual') && <Btn variant="danger" label={t('common.delete')} onPress={()=>
        Alert.alert(t('common.delete'),t('today_delete'),[{text:t('common.cancel')},{text:t('common.confirm'),
          onPress:()=>sheet==='task'?save([{...exists,archived:true}]):save([],[r.id])}])}/>}
    </>;
  }
  function content() {
    if(sheet==='record') {
      const {session,trip}=draft;
      const {title:name,value,color}=eventInfo(draft);
      return <>
        <Text style={[title,{color}]}>{name} · {value}</Text>
        {session ? <>
          <Text style={text}>{t('review_ended')} · {formatLocalTime(session.timestamp)}</Text>
          <Text style={sub}>{[getCategoryMeta(session.category,t).name,session.countUp && t('today_up'),
            session.partial && t('insights_partial')].filter(Boolean).join(' · ')}</Text>
          {!!session.note && <Text style={text}>{session.note}</Text>}
        </> : <>
          {activity.activeTrip?.id===trip.tripId && <Text style={{color}}>{t('today_travelling')}</Text>}
          {trip.records.map(point=><Text key={point.id} style={text}>
            {formatLocalTime(point.timestamp)}　{isPlaceholderName(point.locationName)?t('common.unnamed'):point.locationName}
          </Text>)}
        </>}
      </>;
    }
    if(sheet==='date') return <>{dateField()}<Btn label={t('common.confirm')} onPress={()=>{
      if(!draft.day || shiftDay(draft.day,0)!==draft.day) return Alert.alert(t('today_invalid'));
      select(draft.day===today?null:draft.day);close();
    }}/></>;
    if(sheet==='pick') return <>{pending.filter(x=>x.habitId===draft.id).map(r=>button(r.name,()=>start(r),r.id))}
      {button(draft.name,()=>start(draft))}</>;
    if(sheet==='inbox') return <>
      {all.filter(r=>!r.day).map(r=>r.cancelled?restoreTask(r):button(r.name,()=>edit(r,panel),r.id))}
      <Btn label={t('today_add')} onPress={()=>create(undefined,panel)}/>
    </>;
    if(sheet==='review') return <>
      <Text style={text}>{t('today_invested')} {formatTripDuration(invested,lang)} · {t('today_budget')} {formatTripDuration(goal*60,lang)}</Text>
      {all.filter(x=>x.cancelled && x.day===day).map(restoreTask)}
      <Text style={text}>{t('tab_focus')} {minutes(totals.focus)} · {t('today_up')} × {totals.countUp}</Text>
      <Text style={text}>{t('today_plan')} · {t('tab_focus')} {minutes(totals.planned)} / {minutes(totals.focus)}</Text>
      <Text style={text}>{t('today_manual')} {minutes(totals.manual)} · {t('today_spent')} {minutes(totals.focus+totals.manual)}</Text>
      <Text style={sub}>{t('today_spent')} / {t('today_budget')}</Text>
      {tasks.map(r=><Text key={r.id} style={text}>{r.name}　{Math.floor(spent(r)/60)} / {r.minutes||'–'} {t('common.minutes')}</Text>)}
      {tasks.filter(r=>r.done && r.original && taskTotal(plans,snapshot.linked,r)>0).map(r=>{
        const delta=Math.round(taskTotal(plans,snapshot.linked,r)/60)-r.original;
        return <Text style={sub} key={'delta'+r.id}>{r.name}　Δ {delta>0?'+':''}{delta} {t('common.minutes')}</Text>;
      })}
      {manual.map(r=>button((r.note||plans.find(x=>x.id===r.taskId)?.name||t('today_manual'))+' · '+minutes(r.minutes*60),()=>edit(r,panel),r.id))}
      {day<=today && button('+ '+t('today_manual'),()=>log(undefined,panel))}
    </>;
    if(sheet==='task' || sheet==='manual') return form();
  }
  return <Scene style={{flex:1,backgroundColor:colors.background,paddingTop:insets.top}}>
    {error ? button(t('home.failBody'),refresh) : snapshot.day!==day ? <ActivityIndicator color={colors.primary}/> : <FlashList ref={list} data={compare?rows:timeline?[]:pending}
      keyExtractor={r=>r.id??'time:'+r.minute} renderItem={({item})=>item.events?comparisonRow(item):taskRow(item)}
      onScroll={e=>{offsets.current[Number(timeline)]=e.nativeEvent.contentOffset.y;}}
      contentContainerStyle={{paddingHorizontal:width<360?12:16,paddingVertical:8}}
      ListHeaderComponent={header} ListFooterComponent={<View style={{gap:8,paddingBottom:72}}>
        {!timeline && !!finished.length && button(t('common.done')+' · '+finished.length+(expanded?' −':' +'),()=>setExpanded(!expanded))}
        {!timeline && expanded && finished.map(r=><View key={r.id}>{taskRow(r)}</View>)}
        {previous.map(r=>button(r.name+' · '+t('today_carry'),()=>carry(r),r.id))}
        {button(t('today_invested'),()=>open('review'))}
      </View>}/>}
    {undo && undo.revision===snapshot.revision && <View style={{position:'absolute',bottom:8,left:16,right:16}}>
      <UndoNotice message={t('common.done')} onUndo={()=>save(undo.before,undo.remove,true)}/>
    </View>}
    {focused && sheet==='habits' && <HabitsScreen {...draft} navigation={navigation}
      onClose={()=>{close();refresh();}} />}
    {focused && sheet==='daily' && <TimeReviewScreen reviewDate={day===today?undefined:new Date(day+'T12:00:00').getTime()}
      navigation={{navigate}} onBack={close}/>}
    <Dialog sheet visible={focused && !!sheet && sheet!=='daily' && sheet!=='habits'} busy={busy} onClose={close}>
      <View style={s.row}><Text style={[title,s.flex]}>{sheet==='review'?t('today_invested'):day}</Text>
        {icon('close',t('common_close'),close)}</View>
      {content()}
    </Dialog>
  </Scene>;
}

const s=StyleSheet.create({
  flex:{flex:1},hit:{minHeight:48,justifyContent:'center'},
  icon:{width:48,height:48,alignItems:'center',justifyContent:'center'},
  row:{flexDirection:'row',alignItems:'center',gap:4},
  wrap:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:6},
  chip:{minHeight:48,paddingHorizontal:10,borderRadius:14,justifyContent:'center'},
  tab:{minHeight:33,minWidth:48,flexShrink:1,alignItems:'center',justifyContent:'center',borderRadius:10,paddingHorizontal:10},
  round:{width:34,height:34,borderRadius:17,alignItems:'center',justifyContent:'center'},
  check:{position:'absolute',bottom:0,right:-2,borderRadius:12},
  compareRow:{flexDirection:'row',alignItems:'flex-start',gap:8,paddingHorizontal:10,paddingVertical:4},
  event:{minHeight:48,borderRadius:12,paddingHorizontal:9,paddingVertical:8,gap:3},
  card:{borderRadius:20,padding:16,gap:4},
  title:{fontWeight:'700',fontSize:18},
});
