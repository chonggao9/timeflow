import React, { useState } from 'react';
import { Text, View, ScrollView, useWindowDimensions } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { Touch } from '../Surface';
import { useI18n } from '../../i18n/LanguageContext';
import { useTheme } from '../../theme/ThemeContext';
import { shiftDay } from '../../utils/planner';
import { habitTarget, milestones } from '../../utils/habits';
import { habitTone } from './appearance';
import { dateOf, week, weekdayLabel, IconButton, Progress, s, SymbolTile, quantity, progressLabel, habitSources } from './Parts';

function Medal({color,n}) {
  const branch=<G>
    <Path d="M28 48C13 44 6 34 11 20" fill="none" stroke={color} strokeWidth={1.3}/>
    <Path fill={color} d="M13 24Q7 18 16 12Q16 20 13 24M11 30Q4 27 5 20Q11 24 11 30M14 37Q6 36 4 30Q12 31 14 37M19 43Q11 44 8 39Q15 37 19 43M26 47Q21 52 14 46Q21 44 26 47M12 33Q11 26 17 24Q17 30 12 33M17 40Q13 35 18 31Q21 37 17 40M23 45Q18 41 22 37Q26 41 23 45"/>
  </G>;
  return <View style={s.center}>
    <Svg width={62} height={58} viewBox="0 0 62 58">
      {branch}<G transform="translate(62 0) scale(-1 1)">{branch}</G>
      <Path fill={color} d="M31 4l2 4 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1z"/>
    </Svg>
    <Text maxFontSizeMultiplier={1.1} style={{position:'absolute',fontWeight:'700',fontSize:14,color}}>{n}</Text>
  </View>;
}

function Calendar({habit,log,today,initialDay,onLog}) {
  const {t,lang,formatDate}=useI18n();
  const {colors}=useTheme();
  const [month,select]=useState(()=>initialDay.slice(0,7)+'-01');
  const [ink,wash]=habitTone(habit,colors);
  const start=dateOf(month);
  const first=week.indexOf(start.getDay());
  const next=shiftDay(month,32).slice(0,7)+'-01';
  const end=dateOf(shiftDay(next,-1)).getDate();
  const size={width:'14.2857%',alignItems:'center',justifyContent:'center'};
  return <View style={[s.card,{backgroundColor:colors.card,paddingHorizontal:8,paddingTop:4,gap:3}]}>
    <View style={s.row}>
      <Text style={[s.flex,s.name,{paddingLeft:8,color:colors.textPrimary}]}>{start.toLocaleDateString(lang,{month:'long',year:'numeric'})}</Text>
      <IconButton label={t('review_prev')} name="chevron-back" disabled={month<=habit.day}
        onPress={()=>select(shiftDay(month,-1).slice(0,7)+'-01')}/>
      <IconButton label={t('review_next')} name="chevron-forward" disabled={next>today} onPress={()=>select(next)}/>
    </View>
    <View style={{flexDirection:'row',flexWrap:'wrap'}}>
      {week.map(n=><View style={size} key={n}><Text style={[s.small,{color:colors.textSecondary}]}>{weekdayLabel(n,lang,true)}</Text></View>)}
      {Array.from({length:first+end},(_,i)=>{
        if(i<first) return <View key={'blank'+i} style={size}/>;
        const d=shiftDay(month,i-first);
        const goal=habitTarget(habit,d);
        const n=log?.get(d)?.amount || 0;
        const disabled=d>today || !goal;
        const complete=goal>0 && n>=goal;
        const partial=!complete && n>0;
        const selected=d===today;
        const label=[formatDate(dateOf(d)),selected&&t('today_title'),goal>0&&progressLabel(habit,n,goal,t)].filter(Boolean).join(' · ');
        return <Touch key={d} style={[size,{minHeight:48}]} disabled={disabled} onPress={()=>onLog(d)}
          accessibilityLabel={label} accessibilityState={{selected,disabled}}>
          <View style={[s.center,{minWidth:'82%',minHeight:34,maxWidth:'100%',borderRadius:11,
            backgroundColor:complete?wash:'transparent',borderWidth:selected?2:partial?1:0,borderColor:ink,borderStyle:partial?'dashed':'solid'}]}>
            <Text style={{color:disabled?colors.outline:complete?ink:colors.textPrimary,fontSize:13,fontWeight:complete?'700':'400'}}>{i-first+1}</Text>
          </View>
        </Touch>;
      })}
    </View>
    <View style={[s.wrap,{justifyContent:'center',marginTop:7}]}>
      {['habit_done','habit_partial','today_title'].map((key,i)=><View style={[s.row,{gap:4}]} key={key}>
        <View style={{width:13,height:13,borderRadius:4,backgroundColor:i===0?wash:'transparent',
          borderColor:ink,borderStyle:i===1?'dashed':'solid',borderWidth:i}}/>
        <Text style={{fontSize:12,color:colors.textSecondary}}>{t(key)}</Text>
      </View>)}
    </View>
  </View>;
}

export default function Detail({habit:h,log,today,day,stats,onLog,onAward,onEdit}) {
  const {colors}=useTheme();
  const {t,lang,formatDate}=useI18n();
  const {width,fontScale}=useWindowDimensions();
  const compact=width<360 || fontScale>1.15;
  const [ink,wash]=habitTone(h,colors);
  const goal=habitTarget(h,today);
  const amount=log?.get(today)?.amount || 0;
  const text={color:colors.textPrimary};
  const sub=[s.small,{color:colors.textSecondary}];
  const frequency=h.days.length===7?t('habit_daily'):week.filter(d=>h.days.includes(d)).map(d=>weekdayLabel(d,lang)).join(' ');
  const recent=[...(log?.keys() || [])].filter(d=>d<=today).sort().reverse().slice(0,7);
  const status=h.archived?'habit_archived':h.paused?'pomodoro.pausedLabel':goal?'habit_progress':'habit_rest';
  return <ScrollView contentContainerStyle={{gap:16,paddingBottom:76}}>
    <View style={[s.card,{backgroundColor:wash}]}>
      <View style={s.row}>
        <View style={{backgroundColor:colors.card,borderRadius:16,padding:3}}><SymbolTile habit={h}/></View>
        <View style={s.flex}>
          <Text style={[s.title,text]}>{h.name}</Text>
          <Text style={{color:ink,fontSize:13}}>{[frequency,h.unit==='once'?t('today_once'):quantity(h,h.goal*(h.unit==='minutes'?60:1),t),t(`habit_${(h.period||'any')}`)].join(' · ')}</Text>
        </View>
        {!!h.reminder && !compact && <Touch style={s.hit} onPress={onEdit} accessibilityLabel={t('habit_remind')+' '+h.reminder}>
          <Ionicons name="notifications-outline" color={ink} size={16}/><Text style={{color:ink}}>{h.reminder}</Text>
        </Touch>}
      </View>
      {compact && !!h.reminder && <Text style={text}>{t('habit_remind')} · {h.reminder}</Text>}
      {!!goal && <Progress habit={h} goal={goal} amount={amount}/>}
      <View style={s.wrap}><Text style={[s.flex,text]}>{t(status)}</Text>
        {!!goal && <Text style={[s.name,{color:ink}]}>{progressLabel(h,amount,goal,t)}</Text>}</View>
    </View>
    <View style={s.row}>
      {[[stats.streak,'today_streak'],[stats.completed,'habit_total'],[stats.total?stats.rate+'%':'—','habit_rate']].map(([value,key])=>
        <View key={key} style={[s.flex,s.center]}>
          <Text style={[s.title,text]}>{value}</Text>
          <Text style={[sub,{textAlign:'center'}]}>{t(key)}</Text>
        </View>)}
    </View>
    <Calendar habit={h} log={log} initialDay={day} today={today} onLog={onLog}/>
    <View style={s.wrap}>
      <Text style={[s.name,s.flex,text]}>{t('habit_milestones')}</Text>
      <Text style={sub}>{t('habit_best')} · {t('habit_days',{n:stats.best})}</Text>
    </View>
    <View style={[s.row,s.card,{backgroundColor:colors.card}]}>
      {milestones.map(n=>{
        const earned=stats.best>=n;
        const color=earned?colors.warn:colors.textSecondary;
        return <Touch key={n} onPress={()=>onAward(n)} style={[s.center,s.flex,{gap:5}]}
          accessibilityLabel={t('today_streak')+' '+t('habit_days',{n})+(earned?' · '+t('habit_earned'):'')}>
          <Medal color={color} n={n}/>
          <Text style={{fontSize:12,textAlign:'center',color}}>{earned?t('habit_earned'):t('habit_days',{n})}</Text>
        </Touch>;
      })}
    </View>
    <Text style={sub}>{t('habit_rule')}</Text>
    <View style={s.wrap}>
      <Text style={[s.name,s.flex,text]}>{t('habit_recent')}</Text>
      <Text style={sub}>{t(h.unit==='minutes'?'today_minutes':'today_times')} · {quantity(h,stats.sum,t)}</Text>
    </View>
    <View style={[s.card,{backgroundColor:colors.card,gap:0}]}>
      {!recent.length && <Text style={sub}>{t('review_empty')}</Text>}
      {recent.map(d=>{
        const row=log.get(d);
        return <Touch key={d} style={[s.row,{minHeight:48}]} disabled={!habitTarget(h,d)} onPress={()=>onLog(d)}>
          <Text style={[s.flex,text]}>{formatDate(dateOf(d))}</Text>
          <Text style={sub}>{habitSources(h,row,t)} · {quantity(h,row.amount,t)}</Text>
        </Touch>;
      })}
    </View>
  </ScrollView>;
}
