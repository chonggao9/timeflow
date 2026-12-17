// 必须在入口最顶层导入 react-native-gesture-handler，确保原生手势拦截器注册。
// 注入 global.crypto.getRandomValues，供 crypto-js（备份 AES 随机盐/IV）在 Hermes 下拿强随机。
import 'react-native-gesture-handler';
import 'react-native-get-random-values';

import { registerRootComponent } from 'expo';

import App from './App';

registerRootComponent(App);
