/**
 * TimeFlow 核心业务数据类型声明
 * 规则：
 * 1. 业务逻辑与内存状态一律使用 camelCase 规范字段。
 * 2. snake_case 只允许出现在 SQLite 边界。
 * 3. 时间戳一律为毫秒 (ms)；FocusSession.duration 与 Harvest.durationSec 为秒 (s)；PomodoroState.focusMin 为分钟 (min)。
 */

/** 9 大标准交通方式 */
export type TransportMode = (typeof import('./utils/travelRules').TRANSPORT_MODES)[number];

/** 单次出行打卡记录 (对应 store.js 的 RECORD_COLS 映射后) */
export interface TravelRecord {
  /** 记录唯一 ID */
  id: string;
  /** 打卡发生时刻的时间戳 (毫秒) */
  timestamp: number;
  /** 地点名称，未命名或占位时可为 null 或未命名文案 */
  locationName: string | null;
  /** 纬度 (WGS84 / GCJ-02)，未定位时为 null */
  lat: number | null;
  /** 经度 (WGS84 / GCJ-02)，未定位时为 null */
  lng: number | null;
  /** 旧数据来源未知，不进行推测或批量换算。 */
  locationSource?: 'google-wgs84' | 'android-wgs84' | null;
  /** 出行方式 */
  mode: TransportMode;
  /** 所属连续行程 ID，独立点为 null */
  tripId: string | null;
}

/** 连续行程记录 (对应 store.js 的 readTrips) */
export interface Trip {
  /** 行程唯一 ID (tripId) */
  id: string;
  /** 行程开始时间戳 (毫秒) */
  startTs: number;
  /** 行程结束时间戳 (毫秒)，进行中为 null */
  endTs: number | null;
  /** 行程路线名称或自定义名称 */
  name: string;
  /** 是否为当前进行中的行程 */
  isActive: boolean;
  /** 行程创建时间戳 (毫秒) */
  createdAt: number;
}

/** 单次专注记录 (对应 store.js 的 FOCUS_COLS 映射后) */
export interface PlanLink {
  used?: number;
  minutes?: number;
  taskId?: string;
  habitId?: string;
  countUp?: boolean;
  complete?: boolean;
}

export interface Plan extends PlanLink {
  id: string;
  kind: 'task' | 'habit' | 'manual' | 'check' | 'link';
  name?: string;
  day?: string;
  minutes?: number;
  original?: number;
  order?: number;
  start?: number;
  span?: number;
  category?: string;
  note?: string;
  goal?: number;
  unit?: 'minutes' | 'times' | 'once';
  days?: number[];
  habitIcon?: string;
  habitColor?: number;
  period?: string;
  reminder?: string;
  paused?: boolean;
  priorRules?: { until: string; days: number[]; goal: number }[];
  amount?: number;
  minutesUnit?: boolean;
  until?: string;
  star?: boolean;
  done?: boolean;
  archived?: boolean;
  cancelled?: boolean;
  previous?: string;
  forward?: string;
  focusId?: string;
}

export interface FocusSession extends PlanLink {
  /** 专注记录唯一 ID，新记录沿用计时会话 ID，历史记录保留原值 */
  id: string;
  /** 专注完成时刻的时间戳 (毫秒) */
  timestamp: number;
  /** 专注目标任务名称 */
  goalName: string | null;
  /** 专注累计时长 (秒) */
  duration: number;
  /** 专注分类 key */
  category: string | null;
  /** 专注备注 */
  note: string | null;
  /** 是否为提前结束 (决策 1：内存与业务中为布尔值，入库按 0/1 转换) */
  partial?: boolean;
}

/** 结算收获项 (对应 engine.js settle 输出的 harvested) */
export interface Harvest extends PlanLink {
  /** 会话 ID，如 focus-1729000000000-kh8dy5wez1 */
  sessionId: string;
  /** 会话实际开始时间戳 (毫秒) */
  startTs: number;
  /** 会话结束时间戳 (毫秒) */
  endAt: number;
  /** 专注时长 (秒，满时长非墙钟差) */
  durationSec: number;
  /** 专注分类 key */
  category: string;
  /** 任务名称 */
  goalName: string;
  /** 氛围音效 */
  ambient: string;
  /** 当日累计完成番茄数 */
  completedToday: number;
  /** 是否为提前结束 */
  partial?: boolean;
}

/** 番茄专注状态机完整状态 (对应 engine.js createState v2) */
export interface PomodoroState extends PlanLink {
  elapsedMs?: number;
  resumedAt?: number | null;
  /** 协议版本号 (目前固定为 2) */
  v: 2;
  /** 当前模式：专注 / 短休 / 长休 */
  mode: 'focus' | 'short' | 'long';
  /** 是否处于计时运行中 */
  running: boolean;
  /** 计划结束时间戳 (毫秒)，停止或暂停时为 null */
  endAt: number | null;
  /** 剩余时长 (毫秒)，暂停时以此为基准 */
  remainingMs: number;
  /** 今日已完成番茄数 (跨天惰性归零) */
  completedToday: number;
  /** 持久化版本，基于毫秒时间单调递增，未持久化为 0。 */
  updatedAt: number;
  /** 预设专注时长 (分钟，范围 2~120) */
  focusMin: number;
  /** 延长专注时长 (毫秒) */
  extraMs: number;
  /** 归属日期 (YYYY-MM-DD)，用于跨天归零判定 */
  completedDate: string | null;
  /** 上一次已结算的 endAt，防止重复结算 */
  settledEndAt: number | null;
  /** 当前专注会话唯一 ID */
  sessionId: string | null;
  /** 当前专注会话启动时间戳 (毫秒) */
  startTs: number | null;
  /** 专注分类 */
  category: string;
  /** 专注任务目标名称 */
  goalName: string;
  /** 背景音效 */
  ambient: string;
  /** 系统通知 ID，未发通知为 null */
  notifId: string | null;
  /** 待落盘/待展示的收获会话队列 (上限 10) */
  pendingHarvests: Harvest[];
  /** 仅作用于本轮的基础时长 (毫秒)，为空时使用 focusMin */
  runMs?: number | null;
  /** 队列满等异常状态标记 */
  blocked?: boolean;
}

export interface BackupUpload {
  name: string;
  hash: string;
  fingerprint: string;
  target: number;
}

export interface BackupPreview {
  revision: string;
  prefs: BackupPackage['data']['prefs'];
  matchesPackage: (candidate: BackupPackage) => boolean;
  tables: { plans?: { added: number; removed: number; shared: number }; routes?: { added: number; removed: number; shared: number } } & Record<'records' | 'trips' | 'focusSessions', { added: number; removed: number; shared: number }>;
  replaceOverwritten: number;
  mergeAdded: number;
  currentCounts: BackupPackage['counts'];
}

/** 备份 V1–V3 数据包明文结构 (对应 format.js buildPackage) */
export interface BackupPackage {
  app: 'timeflow';
  v: 1 | 2 | 3;
  /** ISO 格式的时间字符串，如 2026-10-30T08:00:00.000Z */
  createdAt: string;
  device: string;
  counts: {
    records: number;
    focus: number;
    trips: number;
    routes?: number;
    plans?: number;
  };
  data: {
    records: TravelRecord[];
    trips: Trip[];
    routes?: RouteTemplate[];
    plans?: Plan[];
    focusSessions: FocusSession[];
    prefs: Record<string, string | null>;
  };
}

/** 撤销操作状态 */
export interface UndoState {
  type: 'checkin' | 'endTrip';
  recordId?: string | null;
  tripId: string;
  expiresAt: number;
  message?: string;
  guide?: Guidance;
  afterGuide?: string;
  usage?: { id: string; before: number | null; after: number };
}

export interface RouteStop {
  id: string;
  label: string;
  arrivalMode: TransportMode | null;
}

export interface RouteTemplate {
  id: string;
  name: string;
  stops: RouteStop[];
  createdAt: number;
  updatedAt: number;
  lastUsedAt: number | null;
}

export interface Guidance {
  tripId: string;
  routeId: string;
  name: string;
  stops: RouteStop[];
  nextIndex: number;
  firstPending: number;
  mode: TransportMode;
  revision: string;
}
