import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';
import { Touch } from '../Surface';
import { habitIcon, habitTone } from './appearance';
import { habitTarget } from '../../utils/habits';

export const week = [1,2,3,4,5,6,0];
export const dateOf = day => new Date(day+'T12:00:00');
export const weekdayLabel = (n,lang,short=false) => new Date(2024,0,7+n)
  .toLocaleDateString(lang,{weekday:short?'narrow':'short'});

export function quantity(h,value,t) {
  return h.unit==='minutes' ? Math.floor(value/60)+' '+t('common.minutes') : value+' '+t('habit_count');
}

export function progressLabel(h,value,goal,t) {
  if (h.unit==='once') return t(value>=goal?'habit_done':'habit_pending');
  return (h.unit==='minutes'?Math.floor(value/60):value)+' / '+quantity(h,goal,t);
}

export function habitSources(h,row,t) {
  const sources=[row.focus&&t('tab_focus'),row.manual&&t('today_manual'),row.check&&t(h.unit==='minutes'?'today_manual':'habit_log')];
  return [...new Set(sources.filter(Boolean))].join(' + ');
}

export function SymbolTile({habit,small}) {
  const {colors}=useTheme();
  const [ink,bg]=habitTone(habit,colors);
  return <View importantForAccessibility="no-hide-descendants" style={[s.center,{width:small?38:46,height:small?38:46,borderRadius:14,backgroundColor:bg}]}>
    <Ionicons name={habitIcon(habit)} color={ink} size={small?21:25}/>
  </View>;
}

export function Progress({habit,amount,goal}) {
  const {colors}=useTheme();
  const [ink]=habitTone(habit,colors);
  const steps=habit.unit==='times' && goal<=12?goal:1;
  return <View style={[s.row,{gap:3,marginVertical:4}]}>
    {Array.from({length:steps},(_,i)=>{
      const fraction=Math.max(0,Math.min(1,amount/goal*steps-i));
      return <View key={i} style={{flex:1,backgroundColor:colors.surfaceSecondary,borderRadius:6}}>
        <View style={{height:5,width:fraction*100+'%',borderRadius:6,backgroundColor:ink}}/>
      </View>;
    })}
  </View>;
}

export function IconButton({label,name,onPress,disabled=false}) {
  const {colors}=useTheme();
  return <Touch accessibilityLabel={label} disabled={disabled} accessibilityState={{disabled}} onPress={onPress} style={s.hit}>
    <Ionicons name={name} size={22} color={disabled?colors.outline:colors.textPrimary}/>
  </Touch>;
}

export function HabitRow({habit,day,amount,streak,open,act,historical}) {
  const {colors}=useTheme();
  const {t}=useI18n();
  const goal=habitTarget(habit,day);
  const done=amount>=goal;
  const focus=habit.unit==='minutes';
  const label=progressLabel(habit,amount,goal,t);
  const [ink,bg]=habitTone(habit,colors);
  const action=done||historical?t('habit_adjust'):focus?t('pomodoro.startFocus'):t(habit.unit==='once'?'habit_log':'habit_increase');
  const filled=focus&&!historical&&!done;
  const name=done?'checkmark':historical?'create-outline':focus?'play':habit.unit==='once'?'checkmark':'add';
  const size=done?29:40;
  return <View style={[s.row,{backgroundColor:colors.card,paddingHorizontal:12,borderRadius:20,gap:4}]}>
    <Touch cardFeedback onPress={open} style={[s.row,s.flex,{paddingVertical:done?12:15}]}>
      <SymbolTile habit={habit} small={done}/>
      <View style={[s.flex,{gap:3}]}>
        <View style={s.wrap}>
          <Text style={[s.name,{color:colors.textPrimary}]}>{habit.name}</Text>
          {streak>0 && <Text style={{fontSize:12,color:ink}}>
            <Ionicons name="flame-outline" size={13}/> {t('today_streak')} {t('habit_days',{n:streak})}
          </Text>}
        </View>
        <Text style={{fontSize:13,color:colors.textSecondary}}>{label}</Text>
        {!done && habit.unit!=='once' && <Progress habit={habit} amount={amount} goal={goal}/>}
      </View>
    </Touch>
    <Touch onPress={act} accessibilityLabel={habit.name+' · '+action} style={s.hit}>
      <View style={[s.center,{width:size,height:size,borderRadius:size/2,backgroundColor:done?colors.travelTint:filled?ink:bg}]}>
        <Ionicons name={name} size={done?18:22} color={done?colors.travel:filled?colors.onPrimary:ink}/>
      </View>
    </Touch>
  </View>;
}

export const s=StyleSheet.create({
  flex:{flex:1,minWidth:0},
  row:{flexDirection:'row',alignItems:'center',gap:10},
  wrap:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:7},
  hit:{minHeight:48,minWidth:48,alignItems:'center',justifyContent:'center'},
  center:{alignItems:'center',justifyContent:'center'},
  card:{borderRadius:20,padding:16,gap:10},
  name:{fontWeight:'600',fontSize:16,flexShrink:1},
  title:{fontWeight:'600',fontSize:20,flexShrink:1},
  small:{fontSize:12,flexShrink:1},
  chip:{minHeight:48,minWidth:44,paddingHorizontal:10,paddingVertical:6,alignItems:'center',justifyContent:'center',borderRadius:14},
});
