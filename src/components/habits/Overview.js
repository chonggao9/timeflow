import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle } from 'react-native-svg';
import { useI18n } from '../../i18n/LanguageContext';
import { useTheme } from '../../theme/ThemeContext';
import { habitStats, habitTarget, periods } from '../../utils/habits';
import { shiftDay } from '../../utils/planner';
import { Landscape } from '../TodayOverview';
import { Touch } from '../Surface';
import { dateOf, HabitRow, s, SymbolTile, week, weekdayLabel } from './Parts';

function WeekCard({habits,logs,day,today,select,summary}) {
  const {t,lang,formatDate}=useI18n();
  const {colors,isDark}=useTheme();
  const index=week.indexOf(dateOf(day).getDay());
  const rows=habits.map(h=>({h,done:0,total:0}));
  let completed=0,planned=0;
  const days=week.map((n,i)=>{
    const d=shiftDay(day,i-index);
    let done=0,total=0;
    for(const row of rows) {
      const goal=habitTarget(row.h,d);
      if (!goal) continue;
      const met=Number((logs.get(row.h.id)?.get(d)?.amount || 0)>=goal);
      total++;
      done+=met;
      if(d<=day) {
        row.total++;
        row.done+=met;
        planned++;
        completed+=met;
      }
    }
    return {d,n,done,total};
  });
  const rate=planned?Math.round(completed*100/planned)+'%':'—';
  const current=days[index];
  const text={color:colors.textPrimary};
  return <View style={{backgroundColor:colors.card,borderRadius:22,overflow:'hidden'}}>
    <View style={{paddingTop:16,paddingHorizontal:16,minHeight:128,justifyContent:'center'}}>
      <Landscape period={isDark?'night':'morning'}/>
      <View style={{width:'54%',gap:4}}>
        <Text style={[text,{fontWeight:'600'}]}>{day===today?t('habit_progress'):formatDate(dateOf(day))}</Text>
        <Text style={[text,{fontSize:17}]}><Text style={{fontWeight:'700',fontSize:36}}>{current.done}</Text> / {current.total}</Text>
        <Touch style={[s.row,{minHeight:48,gap:4}]} onPress={()=>summary(rows.filter(r=>r.total),days[0].d)}>
          <Text style={[s.small,text]}>{t('habit_week')}  <Text style={{fontWeight:'700'}}>{rate}</Text></Text>
          <Ionicons name="chevron-forward" size={15} color={colors.textSecondary}/>
        </Touch>
      </View>
    </View>
    {day!==today && <Touch onPress={()=>select(null)} style={s.hit}>
      <Text style={{color:colors.primaryStrong}}>{t('insights.rangeToday')}</Text>
    </Touch>}
    <View style={[s.row,{gap:0,padding:7}]}>
      {days.map(({d,n,total,done})=>{
        const selected=day===d,disabled=d>today;
        const color=disabled?colors.outline:selected?colors.primaryStrong:colors.textSecondary;
        return <Touch key={d} onPress={()=>select(d===today?null:d)} disabled={disabled}
          accessibilityState={{selected,disabled}} accessibilityLabel={formatDate(dateOf(d))+' · '+done+' / '+total}
          style={[s.flex,s.center,{borderRadius:15,paddingVertical:6,backgroundColor:selected?colors.primaryTint:'transparent'}]}>
          <Text style={[s.small,{color}]}>{weekdayLabel(n,lang,true)}</Text>
          <View style={[s.center,{marginTop:5,width:34,minHeight:34}]}>
            {!disabled && <Svg width={34} height={34} style={StyleSheet.absoluteFill}>
              <Circle cx={17} cy={17} r={15} fill={selected?colors.primary:'none'} stroke={selected?colors.primary:colors.divider} strokeWidth={2}/>
              {!!done && !selected && <Circle cx={17} cy={17} r={15} fill="none" stroke={colors.travel}
                strokeWidth={2.5} strokeDasharray={[94.25*done/total,95]} rotation={-90} origin="17,17"/>}
            </Svg>}
            <Text maxFontSizeMultiplier={1.4} style={{fontSize:13,fontWeight:'600',color:selected?colors.onPrimary:disabled?color:colors.textPrimary}}>{Number(d.slice(-2))}</Text>
          </View>
        </Touch>;
      })}
    </View>
  </View>;
}

export default function Overview({habits,logs,day,today,select,summary,manage,onManage,open,act,create,toggle}) {
  const {colors}=useTheme();
  const {t}=useI18n();
  const text={color:colors.textPrimary};
  const pending=[],done=[];
  for(const h of habits) {
    const goal=habitTarget(h,day);
    if (!goal) continue;
    const amount=logs.get(h.id)?.get(day)?.amount || 0;
    (amount>=goal?done:pending).push({h,amount,id:h.id});
  }
  pending.sort((a,b)=>periods.indexOf(a.h.period||'any')-periods.indexOf(b.h.period||'any'));
  const data=manage?habits.map(h=>({h,id:h.id})):[
    {title:'habit_pending',count:pending.length},...pending,
    ...(done.length?[{title:'habit_done',count:done.length},...done]:[]),
  ];
  function render({item}) {
    if (item.title) return <View style={[s.row,{minHeight:52}]}>
      <Text accessibilityRole="header" style={[s.name,s.flex,text]}>{t(item.title)}  {item.count}</Text>
      {item.title==='habit_pending' && <Touch style={s.hit} onPress={onManage}>
        <Text style={{color:colors.primaryStrong}}>{t('habit_manage')}  ›</Text>
      </Touch>}
    </View>;
    const {h,amount}=item;
    const status=h.archived?'habit_archived':h.paused?'pomodoro.pausedLabel':'habit_'+(h.period||'any');
    if (manage) return <View style={[s.row,{backgroundColor:colors.card,marginBottom:9,paddingHorizontal:12,borderRadius:18}]}>
      <Touch cardFeedback style={[s.row,s.flex,{paddingVertical:12}]} onPress={()=>open(h)}>
        <SymbolTile habit={h} small/>
        <View style={s.flex}>
          <Text style={[s.name,text]}>{h.name}</Text>
          <Text style={{color:colors.textSecondary}}>{t(status)}</Text>
        </View>
      </Touch>
      <Touch style={[s.hit,{maxWidth:'42%'}]} accessibilityLabel={h.name+' · '+t(h.paused||h.archived?'habit_resume':'habit_pause')} onPress={()=>toggle(h)}>
        <Text style={{color:colors.primaryStrong}}>{t(h.paused||h.archived?'habit_resume':'habit_pause')}</Text>
      </Touch>
    </View>;
    return <View style={{marginBottom:item.amount>=habitTarget(h,day)?3:10}}>
      <HabitRow habit={h} day={day} amount={amount} streak={habitStats(h,logs.get(h.id),day).streak}
        historical={day!==today} open={()=>open(h)} act={()=>act(h,day)}/>
    </View>;
  }
  return <FlashList data={data} renderItem={render} keyExtractor={item=>item.title?'header:'+item.title:'habit:'+item.id}
    contentContainerStyle={{paddingBottom:76}}
    ListHeaderComponent={!manage?<WeekCard {...{habits,logs,day,today,select,summary}}/>:null}
    ListFooterComponent={<View style={s.center}>
      {!(manage?habits.length:pending.length+done.length) && <Text style={{color:colors.textSecondary,padding:15}}>{t('habit_empty')}</Text>}
      <Touch style={[s.hit,s.row]} onPress={create}><Ionicons name="add" size={18} color={colors.primary}/>
        <Text style={{color:colors.primaryStrong}}>{t('habit_new')}</Text></Touch>
    </View>}/>;
}
