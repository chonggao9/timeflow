import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { Modal, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { runOnJS, runOnUI, setGestureState, useSharedValue } from 'react-native-reanimated';

// Android 的 Modal 有独立的触摸根。正常点击只观察，系统返回时才接管未结束的
// 手势，让原按钮在窗口销毁前收到取消，避免下一次按下仍被旧响应者占用。
export default function TouchModal({ visible, onRequestClose, children, ...props }) {
  const active = useSharedValue(0);
  const gesture = useMemo(() => Gesture.Manual()
    .onTouchesDown(event => { active.value = event.handlerTag; })
    .onTouchesUp((event, manager) => {
      if (!event.numberOfTouches) manager.fail();
    })
    .onFinalize(() => { active.value = 0; }), [active]);
  const pending = useRef(null);
  const close = useRef(onRequestClose);
  useLayoutEffect(() => { close.current = onRequestClose; });
  useLayoutEffect(() => () => { pending.current = null; }, [visible]);

  function requestClose() {
    if (pending.current) return;
    function finish() {
      if (pending.current !== finish) return;
      pending.current = null;
      close.current();
    }
    pending.current = finish;
    runOnUI(() => {
      const tag = active.value;
      if (tag) {
        active.value = 0;
        setGestureState(tag, State.ACTIVE);
        setGestureState(tag, State.END);
      }
      runOnJS(finish)();
    })();
  }

  return (
    <Modal {...props} visible={visible} onRequestClose={requestClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <GestureDetector gesture={gesture}>
          <View style={{ flex: 1 }} collapsable={false}>
            {children}
          </View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}
