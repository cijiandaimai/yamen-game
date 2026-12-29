/**
 * 第二幕县城建造 · 新手手势教学状态与独立持久化
 *
 * 严格隔离在独立 localStorage 键 `yamenAct2TutorialV1` 中，
 * 绝不写入 `yamenAct2` / `sig()` 或 `yamenGladeV2` 主存档。
 *
 * 顺序以「防遮挡面板管理 + 旋转视角操控」为核心编排：
 * 1. drag_panels      — 工具栏拖拽避让（边缘热区 + ⠿ 手柄、双击复位、左上角总控与持久化）
 * 2. anchor_orbit     — 双指锚点旋转（核心：一指按住画布作锚点、另一指自由滑动、视角实时跟随）
 * 3. pinch_orbit      — 单指旋转与捏合缩放（单指点选旋转、双指捏合缩放/平移、鼠标等效操作）
 * 4. drag_build       — 拖拽起屋
 * 5. long_press_move  — 长按移屋
 * 6. plant_tree       — 种树绿化
 * 7. repair_wall      — 修缮与筑墙
 * 8. undo_action      — 撤销操作
 */

export type TutorialStepId =
  | 'drag_panels'
  | 'anchor_orbit'
  | 'pinch_orbit'
  | 'drag_build'
  | 'long_press_move'
  | 'plant_tree'
  | 'repair_wall'
  | 'undo_action';

export interface TutorialStepMeta {
  id: TutorialStepId;
  index: number;
  title: string;
  shortTitle: string;
  touchHint: string;
  desktopHint: string;
  detailNote: string;
  preActionTitle: string;
  preActionText: string;
}

export const TUTORIAL_STEP_ORDER: TutorialStepId[] = [
  'drag_panels',
  'anchor_orbit',
  'pinch_orbit',
  'drag_build',
  'long_press_move',
  'plant_tree',
  'repair_wall',
  'undo_action',
];

export const TUTORIAL_STEPS: TutorialStepMeta[] = [
  {
    id: 'drag_panels',
    index: 1,
    title: '工具栏拖拽避让',
    shortTitle: '拖栏避让',
    touchHint:
      '按住任意半透明工具栏/浮层的「10px 边缘热区」或「⠿ 手柄」拖开遮挡；双击手柄或边缘可复位该面板。',
    desktopHint:
      '点左上角固定「界面总控」（快捷键 M）可逐个唤出/隐藏 8 个浮层，或一键重置全部位置（含 5 秒撤销）；面板位置会自动持久化保存。',
    detailNote:
      '拖动下方营造坞、顶栏或本教学卡任意一处边缘/⠿手柄移开画面，或体验左上角总控菜单即可完成本步。',
    preActionTitle: '半透明浮层可随手拖开',
    preActionText:
      '按住任意浮层边缘或「⠿」手柄即可拖走避让视野，双击复位；左上角总控可显隐浮层与一键重置（位置自动保存）。',
  },
  {
    id: 'anchor_orbit',
    index: 2,
    title: '双指锚点旋转',
    shortTitle: '锚点旋转',
    touchHint:
      '核心新招：一指按住 3D 画布不放作「锚点指」，另一指在画布上自由滑动——水平转方位、上下调俯仰，视角实时跟随！',
    desktopHint:
      '桌面端等效：切到「点选」后鼠标左键按住拖动画布旋转视角（滚轮缩放、右键平移）。',
    detailNote:
      '任意建造工具下均可直接双指锚点旋转；锚点指轻微抖动不会跳视角或误判缩放，任一指抬起即干净退出、不误触建造。',
    preActionTitle: '双指锚点旋转（核心视角手势）',
    preActionText:
      '一指按住 3D 画面不放、另一指自由滑动即可跟手旋转视角，任意建造模式下均随时可用且不误触建造。',
  },
  {
    id: 'pinch_orbit',
    index: 3,
    title: '单指旋转与捏合缩放',
    shortTitle: '缩放旋转',
    touchHint:
      '「点选」模式下单指拖动画布可直接旋转；任意工具下双指同时张开/捏合缩放远近、双指同向拖动平移镜头。',
    desktopHint:
      '桌面端：滚轮滚动（或中键拖动）缩放远近，鼠标右键拖动平移镜头，「点选」态左键拖动旋转视角。',
    detailNote:
      '双指同向滑动平移地图、指距张合缩放远近、一指按住+另一指滑动旋转视角，三者按方向与指距自动区分、互不误触。',
    preActionTitle: '单指旋转与双指捏合缩放',
    preActionText:
      '点选态单指拖动转视角；双指同时捏合缩放或同向平移；桌面端用滚轮缩放、右键平移、左键旋转。',
  },
  {
    id: 'drag_build',
    index: 4,
    title: '拖拽起屋',
    shortTitle: '拖拽起屋',
    touchHint: '选中底部「起屋 → 拖拉起屋」，在空地上单指按住拖拽松手即可起屋。',
    desktopHint: '桌面端：左键在空地上拖拽拉框松手（或用折线画墙闭合）。',
    detailNote: '起屋后会自动补全屋顶、门窗、瓦脊与墙基，松手立即生成。',
    preActionTitle: '拖拽起屋提示',
    preActionText: '单指/鼠标左键在空地上按住拖拽拉框，松手即可自动生成屋舍与屋顶。',
  },
  {
    id: 'long_press_move',
    index: 5,
    title: '长按移屋',
    shortTitle: '长按移屋',
    touchHint: '切到「起屋 → 点选/长按移屋」，长按已有建筑约 0.4 秒后拖到新位置松手。',
    desktopHint: '桌面端：左键按住已有建筑不动约 0.4 秒进入搬迁，再拖动放下。',
    detailNote: '搬迁会整栋带着挂牌与屋顶平滑移动，松手后自动贴地。',
    preActionTitle: '长按移屋提示',
    preActionText: '按住已有建筑约 0.4 秒进入搬迁态，拖到目标空地松手即可整体挪屋。',
  },
  {
    id: 'plant_tree',
    index: 6,
    title: '种树绿化',
    shortTitle: '种树绿化',
    touchHint: '切到底部「山水」标签，选择「单植 / 林刷 / 行道树」与树种，在空地点按或拖刷种树。',
    desktopHint: '桌面端：左键点击单植，或选林刷按住拖动成片栽种松/柳/桃/银杏。',
    detailNote: '树木会自动避开建筑与墙体，支持松、柳、桃、银杏四种古风树种。',
    preActionTitle: '绿化种树提示',
    preActionText: '选好松/柳/桃/银杏后，点地单植或用「林刷」按住拖刷即可快速造林。',
  },
  {
    id: 'repair_wall',
    index: 7,
    title: '修缮与筑墙',
    shortTitle: '修墙修缮',
    touchHint: '点选残破县衙建筑在右侧信息卡查看花费并点「动工修缮」，或切到「城垣」折线/围城筑一段城墙并点上方「完成城墙」。',
    desktopHint: '桌面端：左键点选残破建筑点右侧修缮确认，或在「城垣」拖点筑墙后按回车/点确认。',
    detailNote: '修缮确认按钮与造价在选中建筑后的右侧信息卡中；城墙单价在工具坞底部、确认在顶部栏。',
    preActionTitle: '修缮与城墙提示',
    preActionText: '残破建筑可在右侧信息卡查看造价并确认修缮；城垣工具拉出墙段后点上方「完成城墙」确认。',
  },
  {
    id: 'undo_action',
    index: 8,
    title: '撤销操作',
    shortTitle: '撤销一步',
    touchHint: '点击右上角顶栏的「撤销」按钮，即可撤回刚刚完成的建造或修改。',
    desktopHint: '桌面端：点击右上角「撤销」按钮，或按快捷键 Ctrl+Z / Cmd+Z。',
    detailNote: '撤销范围覆盖起屋、拆屋、移屋、改层、挂牌、种树、城墙城门、修缮与铺路（最多保留最近 30 步）。',
    preActionTitle: '随时可撤销',
    preActionText: '做错别担心：点右上角「撤销」（或 Ctrl+Z）可撤回最近 30 步营造操作。',
  },
];

export const TUTORIAL_STEP_MAP: Record<TutorialStepId, TutorialStepMeta> =
  TUTORIAL_STEPS.reduce((acc, step) => {
    acc[step.id] = step;
    return acc;
  }, {} as Record<TutorialStepId, TutorialStepMeta>);

export const KEY_TUTORIAL_STATE = 'yamenAct2TutorialV1';

export interface TutorialPersistState {
  version: 1;
  completedSteps: TutorialStepId[];
  skippedSteps: TutorialStepId[];
  /** 用户点了跳过全部，或老玩家首次进入时自动静默抑制弹窗 */
  dismissedAll: boolean;
  /** 全部教学步骤真实完成（兼容旧版 6 步已完成记录） */
  finishedAll: boolean;
  /** 是否已经展示/处理过欢迎屏 */
  welcomed: boolean;
  /** 已弹出过的「关键操作前一次性提醒」列表（严格去重） */
  seenHints: TutorialStepId[];
}

export function createDefaultTutorialState(isReturningPlayer = false): TutorialPersistState {
  return {
    version: 1,
    completedSteps: [],
    skippedSteps: [],
    dismissedAll: isReturningPlayer,
    finishedAll: false,
    welcomed: isReturningPlayer,
    seenHints: [],
  };
}

function sanitizeStepList(raw: unknown): TutorialStepId[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set<string>(TUTORIAL_STEP_ORDER);
  const dedup = new Set<TutorialStepId>();
  for (const item of raw) {
    if (typeof item === 'string' && valid.has(item)) {
      dedup.add(item as TutorialStepId);
    }
  }
  return Array.from(dedup);
}

export function loadTutorialState(isReturningPlayer: boolean): {
  state: TutorialPersistState;
  hadRecord: boolean;
} {
  try {
    const raw = localStorage.getItem(KEY_TUTORIAL_STATE);
    if (!raw) {
      const fresh = createDefaultTutorialState(isReturningPlayer);
      if (isReturningPlayer) {
        // 老玩家首次升级到此版本：静默记录，不弹窗打断
        saveTutorialState(fresh);
      }
      return { state: fresh, hadRecord: false };
    }
    const parsed = JSON.parse(raw) as Partial<TutorialPersistState> | null;
    if (!parsed || typeof parsed !== 'object') {
      return { state: createDefaultTutorialState(isReturningPlayer), hadRecord: false };
    }
    const completedSteps = sanitizeStepList(parsed.completedSteps);
    const skippedSteps = sanitizeStepList(parsed.skippedSteps).filter(
      (id) => !completedSteps.includes(id),
    );
    const seenHints = sanitizeStepList(parsed.seenHints);
    // 保留旧版 finishedAll: true，不重新弹窗打扰已完成老玩家
    const finishedAll =
      Boolean(parsed.finishedAll) ||
      TUTORIAL_STEP_ORDER.every((id) => completedSteps.includes(id));

    return {
      hadRecord: true,
      state: {
        version: 1,
        completedSteps,
        skippedSteps,
        dismissedAll: Boolean(parsed.dismissedAll),
        finishedAll,
        welcomed: Boolean(parsed.welcomed),
        seenHints,
      },
    };
  } catch {
    return { state: createDefaultTutorialState(isReturningPlayer), hadRecord: false };
  }
}

export function saveTutorialState(state: TutorialPersistState): void {
  try {
    localStorage.setItem(KEY_TUTORIAL_STATE, JSON.stringify(state));
  } catch {
    // 忽略隐私模式或配额异常，不影响游戏运行
  }
}

export function isTutorialAllCompleted(state: TutorialPersistState): boolean {
  return (
    state.finishedAll ||
    TUTORIAL_STEP_ORDER.every((id) => state.completedSteps.includes(id))
  );
}

/**
 * 找到从当前步骤之后（或全局）的下一个未完成且未跳过的步骤；
 * 若所有步骤都已完成或跳过，则返回 null。
 */
export function getNextPendingStep(
  state: TutorialPersistState,
  afterStepId?: TutorialStepId,
): TutorialStepId | null {
  const doneSet = new Set<TutorialStepId>([
    ...state.completedSteps,
    ...state.skippedSteps,
  ]);
  const startIdx = afterStepId ? TUTORIAL_STEP_ORDER.indexOf(afterStepId) + 1 : 0;
  for (let i = Math.max(0, startIdx); i < TUTORIAL_STEP_ORDER.length; i++) {
    const id = TUTORIAL_STEP_ORDER[i];
    if (!doneSet.has(id)) return id;
  }
  for (let i = 0; i < Math.max(0, startIdx); i++) {
    const id = TUTORIAL_STEP_ORDER[i];
    if (!doneSet.has(id)) return id;
  }
  return null;
}

/** 找到第一个未真实完成的步骤（用于恢复继续教学） */
export function getFirstIncompleteStep(state: TutorialPersistState): TutorialStepId {
  for (const id of TUTORIAL_STEP_ORDER) {
    if (!state.completedSteps.includes(id)) return id;
  }
  return TUTORIAL_STEP_ORDER[0];
}

export function markTutorialStepCompleted(
  state: TutorialPersistState,
  stepId: TutorialStepId,
): TutorialPersistState {
  const completedSteps = state.completedSteps.includes(stepId)
    ? state.completedSteps
    : [...state.completedSteps, stepId];
  const skippedSteps = state.skippedSteps.filter((id) => id !== stepId);
  const seenHints = state.seenHints.includes(stepId)
    ? state.seenHints
    : [...state.seenHints, stepId];
  const finishedAll = TUTORIAL_STEP_ORDER.every((id) => completedSteps.includes(id));

  return {
    ...state,
    completedSteps,
    skippedSteps,
    seenHints,
    finishedAll,
    welcomed: true,
  };
}

export function markTutorialStepSkipped(
  state: TutorialPersistState,
  stepId: TutorialStepId,
): TutorialPersistState {
  if (state.completedSteps.includes(stepId)) return state;
  const skippedSteps = state.skippedSteps.includes(stepId)
    ? state.skippedSteps
    : [...state.skippedSteps, stepId];
  return {
    ...state,
    skippedSteps,
    welcomed: true,
  };
}

export function markTutorialHintSeen(
  state: TutorialPersistState,
  stepId: TutorialStepId,
): TutorialPersistState {
  if (state.seenHints.includes(stepId)) return state;
  return {
    ...state,
    seenHints: [...state.seenHints, stepId],
  };
}

export function shouldShowPreActionHint(
  state: TutorialPersistState,
  stepId: TutorialStepId,
  tutorialOverlayOpen: boolean,
): boolean {
  if (tutorialOverlayOpen) return false;
  if (isTutorialAllCompleted(state)) return false;
  if (state.completedSteps.includes(stepId)) return false;
  if (state.seenHints.includes(stepId)) return false;
  return true;
}
