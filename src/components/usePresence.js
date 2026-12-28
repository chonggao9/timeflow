import { useLayoutEffect, useRef, useState } from 'react';
import { runOnJS, useSharedValue, withTiming } from 'react-native-reanimated';

const exitGraceMs = 100;

// 退出中若让 Modal 接管新手势，Android 可能在松手前销毁窗口，留下未释放的响应者。
export const exitTouchProps = {
  collapsable: false,
  accessible: false,
  onStartShouldSetResponderCapture(event) {
    event.stopPropagation();
    return false;
  },
};

// 保留退出中的画面，不延迟业务回调。快速重开时忽略上一次的完成通知。
export default function usePresence(visible, reduced, enter, exit) {
  const [mounted, setMounted] = useState(visible);
  const generation = useRef(0);
  const progress = useSharedValue(visible && reduced ? 1 : 0);
  useLayoutEffect(() => {
    const id = ++generation.current;
    let exitTimer;
    function finish() {
      if (generation.current !== id) return;
      clearTimeout(exitTimer);
      setMounted(false);
    }
    if (reduced) {
      progress.value = visible ? 1 : 0;
      setMounted(visible);
    } else if (visible) {
      setMounted(true);
      progress.value = withTiming(1, { duration: enter });
    } else if (mounted) {
      // 退出动效中断或回调丢失时，也要让原生弹层释放触摸。
      exitTimer = setTimeout(finish, exit + exitGraceMs);
      progress.value = withTiming(0, { duration: exit }, done => {
        if (done) runOnJS(finish)();
      });
    }
    return () => {
      generation.current++;
      clearTimeout(exitTimer);
    };
  }, [visible, reduced, enter, exit, progress]);
  return { present: visible || (!reduced && mounted), progress };
}
