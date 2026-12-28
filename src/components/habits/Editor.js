import React, { useState } from 'react';
import { Alert, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useI18n } from '../../i18n/LanguageContext';
import { useTheme } from '../../theme/ThemeContext';
import { Touch } from '../Surface';
import { Btn, Field } from '../Controls';
import { habitIcons, periods, reminderTime } from '../../utils/habits';
import { validPlan } from '../../utils/planner';
import { habitTone } from './appearance';
import { s, SymbolTile, week, weekdayLabel } from './Parts';

const templates=[
  ['read','minutes',30,'evening'],['water','times',8,'any'],['wake','once',1,'morning'],
  ['exercise','minutes',20,'daytime'],['write','once',1,'evening'],['meditate','minutes',10,'morning'],
  ['sleep','once',1,'evening'],['study','minutes',45,'daytime'],['custom','once',1,'any'],
];

export function Templates({onPick,day}) {
  const {t}=useI18n();
  const {colors}=useTheme();
  return <View style={s.wrap}>
    {templates.map(([key,unit,goal,period],index)=>{
      const label=t(`habit_${key}`);
      const habit={kind:'habit',name:key==='custom'?'':label,day,days:week,unit,goal,period,
        habitColor:index%6,habitIcon:habitIcons[index]};
      return <Touch key={key} cardFeedback style={[s.center,{width:'31%',padding:7,gap:7,minHeight:92,
        borderRadius:16,backgroundColor:colors.background}]} onPress={()=>onPick(habit)}>
        <SymbolTile habit={habit}/>
        <Text style={{textAlign:'center',color:colors.textPrimary}}>{label}</Text>
      </Touch>;
    })}
  </View>;
}

export function Editor({initial,save,busy}) {
  const {colors}=useTheme();
  const {t,lang}=useI18n();
  const [draft,setDraft]=useState(initial);
  const update=patch=>setDraft(old=>({...old,...patch}));
  const title=key=><Text style={[s.name,{color:colors.textPrimary}]}>{t(`habit_${key}`)}</Text>;
  function choice(label,selected,onPress,key=label) {
    return <Touch key={key} onPress={onPress} accessibilityState={{selected}}
      style={[s.chip,{backgroundColor:selected?colors.primaryTint:colors.surfaceSecondary}]}>
      <Text style={{color:selected?colors.primaryStrong:colors.textPrimary}}>{selected?'✓ ':''}{label}</Text>
    </Touch>;
  }
  function submit() {
    const row={...draft,id:initial.id || Date.now().toString(36)+Math.random().toString(36).slice(2),
      name:draft.name.trim(),goal:draft.unit==='once'?1:Number(draft.goal)};
    if (!validPlan(row) || (draft.reminder!=null && !reminderTime.test(draft.reminder))) {
      return Alert.alert(t('today_invalid'));
    }
    return save(row);
  }
  return <>
    <View style={s.row}>
      <SymbolTile habit={draft}/>
      <View style={s.flex}><Field label={t('habit_name')} value={draft.name} onChangeText={name=>update({name})}/></View>
    </View>
    {title('icon')}
    <View style={s.wrap}>
      {habitIcons.map((name,index)=>{
        const selected=name===draft.habitIcon;
        return <Touch key={name} style={[s.hit,{backgroundColor:selected?colors.primaryTint:colors.background,
          borderRadius:14,borderWidth:1,borderColor:selected?colors.primary:'transparent'}]}
          accessibilityLabel={t(`habit_${templates[index][0]}`)} accessibilityState={{selected}}
          onPress={()=>update({habitIcon:name})}>
          <Ionicons name={name} color={selected?colors.primaryStrong:colors.textPrimary} size={23}/>
        </Touch>;
      })}
    </View>
    {title('color')}
    <View style={s.wrap}>{[0,1,2,3,4,5].map(habitColor=>{
      const [ink]=habitTone({habitColor},colors);
      const selected=habitTone(draft,colors)[0]===ink;
      return <Touch key={habitColor} style={s.hit} accessibilityLabel={t('habit_color')+' '+(habitColor+1)}
        accessibilityState={{selected}} onPress={()=>update({habitColor})}>
        <View style={[s.center,{width:36,height:36,borderRadius:18,backgroundColor:ink}]}>
          {selected && <Ionicons name="checkmark" color={colors.onPrimary} size={21}/>}
        </View>
      </Touch>;
    })}</View>
    {title('record')}
    <View style={s.wrap}>{(initial.id?[initial.unit]:['once','times','minutes']).map(unit=>
      choice(t(`today_${unit}`),unit===draft.unit,()=>{if(unit!==draft.unit) update({unit,goal:unit==='minutes'?30:unit==='times'?8:1});},unit))}</View>
    {draft.unit!=='once' && <Field label={t('today_goal')} value={String(draft.goal)}
      keyboardType="number-pad" onChangeText={goal=>update({goal})}/>}
    {title('repeat')}
    <View style={s.wrap}>
      {choice(t('habit_daily'),draft.days.length===7,()=>update({days:week}))}
      {week.map(n=>choice(weekdayLabel(n,lang),draft.days.includes(n),
        ()=>update({days:week.filter(d=>d===n?!draft.days.includes(d):draft.days.includes(d))}),n))}
    </View>
    {title('period')}
    <View style={s.wrap}>{periods.map(period=>choice(t(`habit_${period}`),period===(draft.period||'any'),()=>update({period})))}</View>
    <View style={s.row}><View style={s.flex}>{title('remind')}</View>
      <Switch accessibilityLabel={t('habit_remind')} value={draft.reminder!=null}
        onValueChange={on=>update({reminder:on?'08:00':undefined})}/>
    </View>
    {draft.reminder!=null && <Field label={t('habit_remind')+' · HH:mm'} value={draft.reminder}
      autoCapitalize="none" maxLength={5} onChangeText={reminder=>update({reminder})}/>}
    <Btn label={t('common.save')} onPress={submit} loading={busy}/>
  </>;
}
