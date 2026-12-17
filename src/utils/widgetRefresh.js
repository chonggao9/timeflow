// App 内主动刷新和 Android headless 回调共用同一套 Widget 渲染选择。
import { requestWidgetUpdate } from 'react-native-android-widget';
import { ALL_WIDGETS, POMODORO_WIDGETS, TRAVEL_WIDGETS, widgetGroup } from '../../widget/widgetNames';
import { buildFocusData, buildTravelData, buildLegacyData } from '../../widget/widgetData';
import { PomodoroWidget4x2, PomodoroWidget2x2 } from '../../widget/widgets/PomodoroWidgets';
import { TravelWidget4x2, TravelWidget2x2, LegacyUpgradeCard } from '../../widget/widgets/TravelWidgets';

const CORE_COMPONENTS = {
  PomodoroWidget4x2,
  PomodoroWidget2x2,
  TravelWidget4x2,
  TravelWidget2x2,
};

export async function buildWidgetView(name, travelRecords) {
  const group = widgetGroup(name);
  if (!group) return null;
  if (group === 'legacy') {
    const bundle = await buildLegacyData();
    return <LegacyUpgradeCard {...bundle} />;
  }

  const Component = CORE_COMPONENTS[name];
  const bundle = await (group === 'pomodoro' ? buildFocusData() : buildTravelData(Date.now(), travelRecords));
  return bundle ? <Component {...bundle} /> : null;
}

// 刷新指定组件（顺序执行；桌面未添加的组件 widgetNotFound 静默跳过）。
export async function refreshWidgets(names) {
  let success = true;
  for (const name of names || []) {
    try {
      await requestWidgetUpdate({
        widgetName: name,
        renderWidget: () => buildWidgetView(name),
        widgetNotFound: () => {
          /* 桌面没加该 widget 时静默 */
        },
      });
    } catch (e) {
      success = false;
      /* 单个失败不阻塞其余组件与主流程 */
    }
  }
  return success;
}

export const refreshPomodoroWidgets = () => refreshWidgets(POMODORO_WIDGETS);
export const refreshTravelWidgets = () => refreshWidgets(TRAVEL_WIDGETS);
export const refreshAllWidgets = () => refreshWidgets(ALL_WIDGETS);
