import { useLayoutEffect, useRef, useState } from 'react';
import { runOnJS, useSharedValue, withTiming } from 'react-native-reanimated';

// 保留退出中的画面，不延迟业务回调。快速重开时忽略上一次的完成通知。
export default function usePresence(visible, reduced, enter, exit) {
  const [mounted, setMounted] = useState(visible);
  const generation = useRef(0);
  const progress = useSharedValue(visible && reduced ? 1 : 0);
  useLayoutEffect(() => {
    const id = ++generation.current;
    function finish() {
      if (generation.current === id) setMounted(false);
    }
    if (reduced) {
      progress.value = visible ? 1 : 0;
      setMounted(visible);
    } else if (visible) {
      setMounted(true);
      progress.value = withTiming(1, { duration: enter });
    } else if (mounted) {
      progress.value = withTiming(0, { duration: exit }, done => {
        if (done) runOnJS(finish)();
      });
    }
    return () => { generation.current++; };
  }, [visible, reduced, enter, exit, progress]);
  return { present: visible || (!reduced && mounted), progress };
}
