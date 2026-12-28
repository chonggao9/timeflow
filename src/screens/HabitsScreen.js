import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';
import Page, { usePage } from '../components/Page';
import { Touch } from '../components/Surface';
import { Btn, Dialog, Field } from '../components/Controls';
import { UndoNotice, useToast } from '../components/Feedback';
import Overview from '../components/habits/Overview';
import Detail from '../components/habits/Detail';
import { Editor, Templates } from '../components/habits/Editor';
import { IconButton, progressLabel, quantity, s, SymbolTile } from '../components/habits/Parts';
import { readPlanner, changePlans } from '../storage/store';
import { notifyDataChanged } from '../backup/schedule';
import { dayKey, dayTotals, validPlan } from '../utils/planner';
import { habitLogs, habitStats, habitTarget, milestones, reviseHabit } from '../utils/habits';
import { loadState } from '../pomodoro/stateStore';
import { habitSettings, habitPermission, syncHabitReminders } from '../services/habitReminders';

function LogForm({habit:h,day,entry,save,busy}) {
  const {t}=useI18n();
  const {colors}=useTheme();
  const minutes=h.unit==='minutes';
  const existing=entry?.check || 0;
  const [value,setValue]=useState(String(existing/(minutes?60:1)));
  const once=h.unit==='once';
  const amount=once?(existing?0:1):Number(value)*(minutes?60:1);
  const label=once?t(existing?'common.undo':'habit_log'):t('common.save');
  return <>
    <Text style={{color:colors.textPrimary}}>{day} · {progressLabel(h,entry?.amount || 0,habitTarget(h,day),t)}</Text>
    {!!entry?.focus && <Text style={{color:colors.textSecondary}}>{t('tab_focus')} · {quantity(h,entry.focus,t)}</Text>}
    {!!entry?.manual && <Text style={{color:colors.textSecondary}}>{t('today_manual')} · {quantity(h,entry.manual,t)}</Text>}
    {!once && <Field label={t(minutes?'habit_extra':'today_times')} value={value} keyboardType="number-pad" onChangeText={setValue}/>}
    <Btn label={label} disabled={!once && (!/^\d+$/.test(value) || amount===existing)}
      onPress={()=>save(h,day,amount)} loading={busy}/>
  </>;
}

export default function HabitsScreen({navigation,onClose,initialDay,habitId,create}) {
  const {t}=useI18n();
  const {colors}=useTheme();
  const insets=useSafeAreaInsets();
  const page=usePage(true,onClose);
  const toast=useToast();
  const [today,setToday]=useState(()=>dayKey(Date.now()));
  const [selected,select]=useState(initialDay<today?initialDay:null);
  const day=selected || today;
  const [id,setId]=useState(habitId);
  const [manage,setManage]=useState(false);
  const [sheet,show]=useState(create?{title:'habit_new'}:null);
  const [snapshot,setSnapshot]=useState({plans:[],sessions:[]});
  const [error,setError]=useState(false);
  const [busy,setBusy]=useState(false);
  const [undo,setUndo]=useState(null);
  const [warning,setWarning]=useState(false);
  const lock=useRef(null),request=useRef(0);
  const {plans,sessions,revision}=snapshot;
  const sheetVisible=!!sheet && !!revision && !error && !page.closing;
  const logs=useMemo(()=>habitLogs(plans,sessions),[plans,sessions]);
  const habits=plans.filter(r=>r.kind==='habit');
  const h=habits.find(r=>r.id===id);
  const stats=h && habitStats(h,logs.get(id),today);
  const entry=(habit,d)=>logs.get(habit.id)?.get(d);
  const text={color:colors.textPrimary};
  const cancelFocus=useCallback(()=>{
    if(lock.current?.kind==='focus') lock.current=null;
  },[]);
  const close=()=>{cancelFocus();show(null);};
  const edit=()=>show({title:'habit_edit',draft:h,revision});
  const open=habit=>{close();setId(habit.id);};
  const add=()=>show({title:'habit_new'});
  const fail=()=>Alert.alert(t('common.tip'),t('home.failBody'));
  function back() {
    if (lock.current?.kind==='write' || lock.current?.kind==='permission') return;
    cancelFocus();
    if (sheetVisible) close();
    else if (!revision || error) page.close();
    else if (h && (!habitId || manage)) setId(null);
    else if (manage) setManage(false);
    else page.close();
  }
  const refresh=useCallback(async()=>{
    const seq=++request.current;
    setToday(dayKey(Date.now()));
    try {
      const next=await readPlanner(0,Date.now()+1);
      if (seq!==request.current) return;
      setSnapshot(next);
      setError(false);
    } catch { if (seq===request.current) setError(true); }
  },[]);
  useEffect(()=>{
    function load() {
      refresh();
      syncHabitReminders(t).then(ok=>setWarning(!ok));
    }
    load();
    const listener=AppState.addEventListener('change',status=>{if(status==='active') load();});
    const timer=setInterval(()=>{if(dayKey(Date.now())!==today) refresh();},30000);
    return ()=>{request.current++;listener.remove();clearInterval(timer);};
  },[refresh,today,t]);
  useEffect(()=>cancelFocus,[cancelFocus]);
  useEffect(()=>{
    if(!undo) return;
    const timer=setTimeout(()=>setUndo(null),4500);
    return ()=>clearTimeout(timer);
  },[undo]);

  async function write(row,remove,expected,feedback) {
    if(lock.current || !expected) return;
    lock.current={kind:'write'};
    setBusy(true);
    try {
      const version=await changePlans(row?[row]:[],remove?[remove]:[],expected);
      notifyDataChanged();
      close();
      setUndo(feedback?{...feedback,version}:null);
      if(row?.kind==='habit') {
        if (!plans.some(r=>r.id===row.id)) {
          select(null);
          if(!habitTarget(row,today)) setManage(true);
        }
        toast.show(row.name+' · '+t(row.archived?'habit_archived':row.paused?'pomodoro.pausedLabel':'common.done'),'success');
        syncHabitReminders(t).then(ok=>setWarning(!ok));
      }
    } catch(e) {
      if (e.message==='CONFLICT') {
        close();
        setUndo(null);
        Alert.alert(t('backup_conflict'));
      } else fail();
    } finally {
      // 已完成写入。等新版本时仍防止重复提交，但允许关闭和返回。
      lock.current={kind:'refresh'};
      setBusy(false);
      try {await refresh();} finally {lock.current=null;}
    }
  }
  async function saveHabit(next) {
    if (lock.current) return;
    if(next.reminder && next.reminder!==h?.reminder) {
      lock.current={kind:'permission'};
      setBusy(true);
      try { await habitPermission(t,true); } catch { setWarning(true); }
      finally {lock.current=null;setBusy(false);}
    }
    const updated=h?reviseHabit(h,next,dayKey(Date.now())):next;
    return write(updated,null,sheet?.revision || revision);
  }
  function toggle(habit) {
    const next=habit.paused || habit.archived ? {...habit,paused:false,archived:false,until:undefined} : {...habit,paused:true};
    return write(reviseHabit(habit,next,today),null,sheet?.revision || revision);
  }
  function log(habit,d) {
    show({title:'habit_adjust',habit,day:d,revision});
  }
  function check(habit,d,amount) {
    const key='check:'+d+':'+habit.id;
    const previous=plans.find(r=>r.id===key);
    const row={kind:'check',id:key,habitId:habit.id,day:d,amount,minutesUnit:habit.unit==='minutes'};
    const goal=habitTarget(habit,d);
    if (d>today || !goal || !validPlan(row)) return Alert.alert(t('today_invalid'));
    const value=(entry(habit,d)?.amount || 0)-(previous?.amount || 0)+amount;
    if(row.minutesUnit && amount && value>86400) return Alert.alert(t('today_invalid'));
    let message=habit.name+' · '+progressLabel(habit,value,goal,t);
    if(value>=goal) {
      const copy=new Map(logs.get(habit.id));
      copy.set(d,{amount:value});
      const best=habitStats(habit,logs.get(habit.id),today).best;
      const next=habitStats(habit,copy,today).best;
      const earned=milestones.filter(n=>best<n && n<=next).pop();
      if(earned) message=t('habit_earned')+' · '+t('habit_days',{n:earned});
    }
    return write(amount?row:null,amount?null:key,sheet?.revision || revision,
      {message,previous,remove:previous?null:key});
  }
  async function focus(habit,task) {
    if(lock.current) return;
    const opening={kind:'focus'};
    lock.current=opening;
    try {
      const timer=await loadState();
      if(lock.current!==opening) return;
      const pending=timer?.pendingHarvests?.length;
      const resumeTimer=timer?.sessionId && (timer.mode!=='focus' || timer.habitId===habit.id);
      const used=task?dayTotals(plans,sessions,today).tasks.get(task.id)||0:entry(habit,today)?.amount||0;
      const minutes=task?task.minutes:habit.goal;
      const plan={habitId:habit.id,taskId:task?.id,category:task?.category,name:task?.name||habit.name,
        minutes,used,left:minutes-Math.floor(used/60)};
      onClose();
      if(pending) Alert.alert(t('today_busy'));
      if(pending || resumeTimer) navigation.navigate('Home');
      else navigation.navigate('Home',{plan});
    } catch {if(lock.current===opening) fail();}
    finally {if(lock.current===opening) lock.current=null;}
  }
  function act(habit,d) {
    if (lock.current) return;
    const amount=entry(habit,d)?.amount||0;
    if (d!==today || amount>=habitTarget(habit,d)) return log(habit,d);
    if (habit.unit!=='minutes') return check(habit,d,amount+1);
    return startFocus(habit);
  }
  function startFocus(habit) {
    const tasks=plans.filter(r=>r.kind==='task' && r.habitId===habit.id && r.day===today &&
      !r.cancelled && !r.done && !r.archived && !r.forward);
    if(tasks.length>1) return show({title:'today_pick',habit,tasks});
    return focus(habit,tasks[0]);
  }
  function actions() {
    if(h.paused || h.archived) return <Btn label={t('habit_resume')} onPress={()=>toggle(h)} loading={busy}/>;
    const goal=habitTarget(h,today);
    if(!goal) return <Btn label={t('habit_edit')} onPress={edit}/>;
    const complete=(entry(h,today)?.amount||0)>=goal;
    const minutes=h.unit==='minutes';
    if (complete && !minutes) return <Btn label={t('habit_adjust')} onPress={()=>log(h,today)}/>;
    const primary=minutes?'pomodoro.startFocus':h.unit==='times'?'habit_increase':'habit_log';
    return <>
      <Btn label={t(complete?'habit_adjust':'today_manual')} variant="secondary" onPress={()=>log(h,today)}/>
      <Btn label={t(primary)} onPress={()=>minutes?startFocus(h):act(h,today)} loading={busy}/>
    </>;
  }
  function body() {
    if (sheet.draft) return <Editor initial={sheet.draft} save={saveHabit} busy={busy}/>;
    switch(sheet.title) {
      case 'habit_new': return <Templates day={today} onPick={draft=>show({...sheet,draft,revision})}/>;
      case 'habit_adjust': return <LogForm habit={sheet.habit} day={sheet.day} entry={entry(sheet.habit,sheet.day)} save={check} busy={busy}/>;
      case 'today_pick': return <>
        {sheet.tasks.map(task=><Btn key={task.id} variant="secondary" label={task.name} onPress={()=>focus(sheet.habit,task)}/>)}
        <Btn label={sheet.habit.name} onPress={()=>focus(sheet.habit)}/>
      </>;
      case 'habit_summary': return <>
        <Text style={text}>{sheet.first} – {day}</Text>
        <Text style={{color:colors.textSecondary}}>{t('habit_rule')}</Text>
        {!sheet.rows.length && <Text style={text}>{t('habit_empty')}</Text>}
        {sheet.rows.map(row=><Touch key={row.h.id} onPress={()=>open(row.h)} style={[s.row,{minHeight:48}]}>
          <SymbolTile habit={row.h} small/><Text style={[s.flex,text]}>{row.h.name}</Text>
          <Text style={text}>{row.done} / {t('habit_days',{n:row.total})}  ›</Text>
        </Touch>)}
      </>;
      case 'home.editMore': return h && <>
        <Btn variant="secondary" label={t(h.paused||h.archived?'habit_resume':'habit_pause')}
          onPress={()=>toggle(h)}/>
        <Btn variant="secondary" label={t('habit_manage')} onPress={()=>{close();setId(null);setManage(true);}}/>
        {!h.archived && <Btn variant="danger" label={t('today_archive')} onPress={()=>Alert.alert(t('today_archive'),h.name,[
          {text:t('common.cancel'),style:'cancel'},
          {text:t('common.confirm'),onPress:()=>saveHabit({...h,archived:true,until:today})},
        ])}/>}
      </>;
    }
  }
  return <Page page={page} onRequestClose={back}>
    <View style={[s.flex,{paddingTop:insets.top,paddingHorizontal:16,paddingBottom:insets.bottom+6}]}>
      <View style={[s.row,{gap:0,marginHorizontal:-10,marginBottom:6}]}>
        <IconButton label={t('common_back')} name="chevron-back" onPress={back}/>
        <Text accessibilityRole="header" style={[s.title,s.flex,text]}>{t(h?'habit_detail':manage?'habit_manage':'today_habits')}</Text>
        {h?<><IconButton name="create-outline" label={t('habit_edit')} onPress={edit}/>
          <IconButton name="ellipsis-horizontal" label={t('home.editMore')} onPress={()=>show({title:'home.editMore',revision})}/></>:<>
          {!manage && <IconButton name="ellipsis-horizontal" label={t('habit_manage')} onPress={()=>setManage(true)}/>}
          <Touch style={s.hit} accessibilityLabel={t('habit_new')} onPress={add}>
            <View style={[s.center,{backgroundColor:colors.primary,width:36,height:36,borderRadius:18}]}>
              <Ionicons name="add" color={colors.onPrimary} size={23}/>
            </View>
          </Touch>
        </>}
      </View>
      {warning && <Touch style={s.hit} onPress={()=>habitSettings().catch(fail)}>
        <Text style={{color:colors.warn}}>{t('habit_unavailable')} · {t('pomodoro.permGoSetting')}</Text>
      </Touch>}
      <View style={s.flex}>
        {error?<View><Btn label={t('error_reload')} onPress={refresh}/></View>:!revision?<ActivityIndicator color={colors.primary}/>:
          h?<Detail habit={h} day={day} today={today} stats={stats} log={logs.get(id)} onEdit={edit} onLog={d=>log(h,d)}
            onAward={n=>Alert.alert(t('today_streak')+' '+t('habit_days',{n}),[stats.best>=n&&t('habit_earned'),
              t('habit_best')+' '+t('habit_days',{n:stats.best}),t('habit_rule')].filter(Boolean).join('\n'))}/>:
          <Overview key={String(manage)} {...{habits,logs,day,today,select,manage,open,act,toggle}} create={add} onManage={()=>setManage(true)}
            summary={(rows,first)=>show({title:'habit_summary',rows,first})}/>}
        {undo && revision===undo.version && <View style={{position:'absolute',bottom:6,left:0,right:0}}>
          <UndoNotice message={undo.message} onUndo={()=>write(undo.previous,undo.remove,undo.version)}/>
        </View>}
      </View>
      {h && !error && <View style={[s.row,{paddingVertical:10}]}>{actions()}</View>}
    </View>
    {toast.node}
    <Dialog visible={sheetVisible} sheet busy={busy} onClose={sheet?.title==='habit_new' && sheet.draft?add:close}>
      {sheet && <>
        <View style={s.row}>
          {sheet.title==='habit_new' && !!sheet.draft && <IconButton label={t('common_back')} name="chevron-back" onPress={add} disabled={busy}/>}
          <Text style={[s.title,s.flex,text]}>{sheet.habit?.name || t(sheet.title)}</Text>
          <IconButton label={t('common_close')} name="close" onPress={close} disabled={busy}/>
        </View>
        {body()}
      </>}
    </Dialog>
  </Page>;
}
