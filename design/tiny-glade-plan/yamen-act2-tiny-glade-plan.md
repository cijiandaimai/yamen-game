# 《衙门别闹》第二幕 Tiny Glade 化游戏制作方案

> 版本：`v1.0-draft`  
> 适用对象：独立开发 / 前端图形 / 策划与美术协作  
> 基线日期：`2026-12-24`  
> 文档定位：可直接照着排期与落地的工程化设计方案（非概念宣传稿）

---

## 〇、基线核对与参考来源说明

### 0.1 两个外部参考的实际核对结果

| 参考链接 | 实际访问方式 | 实际看到的内容 | 未看到 / 受阻部分 | 核对结论 |
| :--- | :--- | :--- | :--- | :--- |
| `https://tateach.com/index.html` | `google:browse` + `curl`（HTTP 200） | Live 源码返回 **TATeach（实时 3D 渲染作品 · 6 个 WebGL2 作品）** 展示页，含 `作品`、`联系合作` 导航，外链 `css/style.css`；`google:browse` 缓存版显示同域名早期页面「游戏效果复现资源库 · TaTeach」（Blender/Unity 角色渲染案例，含绝区零/王者荣耀/原神/王者万象棋）。源码中 grep `yamen / GATE_Y / WAVES / bgm.mp3 / 衙门` 均为 **0 匹配**。 | 未见任何《衙门别闹》线上部署代码。 | 线上域名当前内容与第一幕现状不一致（可能已替换或部署在其他子路径/仓库）。本方案以既定第一幕参数作为权威基线。 |
| `https://www.bilibili.com/video/BV1bBUrzMEs9/` | `google:browse` + `curl` 页面与 B 站 API + `google:search` | 页面与 API 均返回 `错误：412` / `<title>出错啦! - bilibili.com</title>` 反爬验证码拦截页；全网检索 `BV1bBUrzMEs9` 返回 0 条结果。 | **未直接看到**视频标题、UP 主、简介、分P/时长、评论/字幕及任何视频画面。 | 绝不臆测视频画面。Tiny Glade 核心交互与程序化规则改由公开可核查资料交叉印证（Steam 商店页、Steam 社区《Builder's Basics Guide》、开发者更新日志）。 |

### 0.2 第一幕权威基线参数（接口契约）

第二幕所有经济、解锁、探针与美术衔接严格绑定以下第一幕既有现状：

- **逻辑画布与适配**：`W = 480`, `H = 740`，`100dvh` + `safe-area-inset` 竖屏优先；4 条街、3 排部署槽、`GATE_Y = 648`。
- **初始资源**：`coins = 170`（铜钱）、`peace = 100`（治安）、`gavel = 45`（惊堂木充能）。
- **波次与奖励**：共 8 波（`WAVES`），强度缩放 `1 + (wave - 1) * 0.16`，过波奖励基线 `30 + wave * 6`。
- **3 种衙役（Lv1–Lv3，升级费 `40 + (level - 1) * 30`）**：大头皂隶（`50`）、师爷（`80`）、锁链手（`60`）。
- **5 种敌人**：刁民、挑担小贩、骂街大妈、碰瓷老赖（低于 `0.78 * maxHp` 躺平，免疫物理伤害，仅受 `law` 律法伤害）、推门壮汉。
- **技能**：惊堂木全屏眩晕 `2.6s` 并造成 `95` 律法伤害。
- **资源与探针**：21 枚内嵌 `data:image/svg+xml` 图标、同目录 `bgm.mp3`（防重叠播放）、`window.__yamen` 调试探针；配色基线：朱漆红 `#7c2d1e`/`#9c3422`、宣纸米黄 `#f7ebd1`/`#ebd4a5`、乌木黛黑 `#2b2220`、泥金描边 `#e5b342`/`#b88218`。

---

## 一、核心交互设计

### 1.1 拖拽画墙完整状态机与操作流程

第二幕沿用 Tiny Glade「无网格（gridless）+ 强吸附 + 实时程序化响应」的核心体验，避免繁琐的选块与菜单确认。

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> PENDING_DRAG: 单指按下地面 / 墙端点 (记录 startPt, t0)
    PENDING_DRAG --> CAMERA_ORBIT: 移动 < 10px 且按住 >= 220ms 或 双指触发
    PENDING_DRAG --> DRAWING_WALL: 工具=WALL 且位移 >= 10px 且单指
    PENDING_DRAG --> ERASING: 工具=ERASE 且点击命中实体
    PENDING_DRAG --> SELECT_EDIT: 工具=SELECT 且短按命中墙/门窗/屋顶

    DRAWING_WALL --> SNAP_PREVIEW: pointermove 更新 endPt + 吸附求解
    SNAP_PREVIEW --> SNAP_PREVIEW: 持续拖拽，实时显示幽灵墙/角度/造价
    SNAP_PREVIEW --> CLOSING_ROOM: endPt 命中已有节点且构成简单闭合环
    CLOSING_ROOM --> COMMIT_SEGMENT: pointerup -> 生成墙段 + 触发屋顶/门窗重建
    SNAP_PREVIEW --> COMMIT_SEGMENT: pointerup 且 len >= 0.6m & 铜钱充足
    SNAP_PREVIEW --> CANCELLED: pointerup 且 len < 0.6m / 越界 / 余额不足 / 双指打断

    COMMIT_SEGMENT --> IDLE: 压入 Undo 栈 (最多 50 步)
    CANCELLED --> IDLE: 清理幽灵网格并播放轻提示音
    CAMERA_ORBIT --> IDLE: pointerup
    ERASING --> IDLE: 删除并按返还率退钱，压入 Undo 栈
    SELECT_EDIT --> IDLE: 高度/厚度/材质/门窗改完释放
```

#### 关键判定参数表

| 阶段 | 判定条件 / 参数 | 数值 | 交互反馈 |
| :--- | :--- | :--- | :--- |
| 起笔（Hit Test） | 射线求交地面 `y=0`；已有节点吸附半径 | `0.55 m` | 节点高亮泥金光环 `#e5b342` |
| 角度吸附 | 相对正交方向或上一段墙体夹角偏差 | `±6°`（可按 Shift/长按关闭） | 显示细虚线辅助参考线 |
| 长度吸附 | 墙段最小有效长度 / 吸附步长 | 最小 `0.6 m`，软步长 `0.5 m` | 长度低于 `0.6 m` 时墙体泛红不扣费 |
| 闭合识别 | 新端点与同连通图某节点距离 `< 0.55 m` 且顶点数 `>= 3`、无自交 | 容差 `0.55 m` | 闭合瞬间触发 `0.18s` 弹性弹出动画长出屋顶 |
| 撤销 / 重做 | 命令模式（Command Stack）保存增量 `diff` | 上限 `50` 步 | Undo/Redo 按钮实时更新可用态 |
| 橡皮擦 | 射线命中墙段/装饰/路径；长滑可连续擦除 | 命中容差 `0.25 m` | 擦除处散落少量宣纸/尘烟粒子，返还造价 |
| 取消 | 双指切镜头、拖回起点 `< 0.4 m`、点取消键或 `Esc` | `< 0.4 m` | 幽灵模型立即消失，无扣款 |

#### 墙段吸附求解伪代码

```ts
function solveSnapPoint(rawPt: Vec2, nodes: WallNode[], activeStart?: Vec2): SnapResult {
  // 1. 端点吸附优先（保证闭合环精确拓扑）
  const nearNode = findNearestNode(rawPt, nodes, 0.55);
  if (nearNode) return { pt: nearNode.pos, snapType: 'NODE', targetId: nearNode.id };

  // 2. T 型接驳：吸附到已有墙段中线，落点时自动 splitWall()
  const nearSeg = findNearestSegmentProjection(rawPt, walls, 0.40);
  if (nearSeg && nearSeg.t > 0.08 && nearSeg.t < 0.92) {
    return { pt: nearSeg.proj, snapType: 'WALL_T', targetId: nearSeg.wallId, t: nearSeg.t };
  }

  // 3. 正交/15° 角度软吸附
  if (activeStart) {
    const dir = sub(rawPt, activeStart);
    const len = length(dir);
    if (len >= 0.6) {
      const ang = Math.atan2(dir.y, dir.x);
      const snappedAng = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
      if (Math.abs(normalizeAngle(ang - snappedAng)) < degToRad(6)) {
        const snappedLen = Math.round(len / 0.5) * 0.5;
        return {
          pt: add(activeStart, fromPolar(snappedAng, Math.max(0.6, snappedLen))),
          snapType: 'ANGLE',
        };
      }
    }
  }
  return { pt: clampToBuildBounds(rawPt), snapType: 'FREE' };
}
```

### 1.2 墙体高度与厚度调节

| 参数 | 范围 | 默认值 | 步进 | 手势 / UI 操作 | 实时联动 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 墙高 `height` | `1.0 – 4.5 m` | `2.6 m` | `0.1 m` | 选中墙段后上下拖拽顶部泥金手柄；或底部微调滑块 | `height < 1.6m` 自动降级为矮围墙/花坛墙（不触发屋顶、自动去窗）；`height >= 3.6m` 自动允许双层窗排布 |
| 墙厚 `thickness` | `0.35 – 0.85 m` | `0.50 m` | `0.05 m` | 选中墙段后拖拽侧面双向箭头手柄；或滑块 | 决定拱门洞深、窗框内凹深度、砖石承重加成与维护费系数 |

### 1.3 自动屋顶生成规则

```text
  凸矩形房间 (四坡攒尖/双坡悬山)           凹 L 形房间 (拆分+屋脊交界)
     ___________________                  ____________
    /        ridge      \                /   ridge_A  \
   /_____________________\              /________      \
   |                     |              |        |______\___
   |    古风青瓦: 28°    |              |   A    |  valley  \
   |    现代平顶: 2°     |              |________|_____B_____\
```

| 规则项 | 古风（Ancient） | 现代（Modern） | 说明 |
| :--- | :--- | :--- | :--- |
| 屋面坡度角 `slopeDeg` | `26° – 32°`（默认 `28°`） | `0° – 3°`（默认 `1.5°` 女儿墙平顶） | 可在选中屋顶后拖动屋脊手柄调整 `±12°`（现代允许抬升成单坡斜顶 `8°–18°`） |
| 屋檐外挑 `overhang` | `0.45 m`（转角飞檐再外延 `+0.18 m`、上翘 `0.12 m`） | `0.15 m`（金属压顶滴水沿） | 檐口高度不得低于墙内最高门窗上沿 `+0.15 m` |
| 屋顶算法（按复杂度分级） | **Level 1 矩形/凸多边形**：计算最小面积包围盒（OBB）生成双坡悬山或四坡歇山。<br>**Level 2 简单凹多边形（顶点数 5–16）**：先用**耳切法（Ear Clipping）**三角化底面保底，再运行简化 **Straight Skeleton（直骨架）** 求脊线；若检测到退化边（`< 0.15 m`）或自交，自动回退为「凸分解矩形屋顶叠加 + 平屋顶过渡盖板」。 | 统一采用 Ear Clipping 三角化顶面 + 四周拉伸 `0.28 m` 女儿墙，极稳零退化。 | 在浏览器 JS 端直接跑完整带权重直骨架易出错，必须内置 **退化兜底**（保证永不出现黑洞或破面）。 |
| 相邻建筑屋顶合并 | 共享墙体且两房间高度差 `|hA - hB| <= 0.35 m` 时，合并为同一 `roofGroup` 并重算外轮廓；高度差 `> 0.35 m` 时保留各自屋顶，交界处自动生成 **泛水压条/山墙封边**，并在较低一侧剔除被遮挡屋檐。 | 同左，现代风在高度差处自动生成防水铝板收边。 | 避免 Z-fighting 闪烁：屋面交界处加 `0.008 m` 深度偏移或 `polygonOffset`。 |

### 1.4 自动门窗生成规则

1. **位置判定与避让**：距墙端点（转角柱）净距 `>= 0.55 m`；窗洞下沿距地默认 `0.95 m`（落地窗 `0.05 m`）；洞口边缘间距 `>= 0.45 m`。
2. **路径穿透自动开洞（Tiny Glade 灵魂交互）**：每当道路 `path` 的中心折线与某段墙体 `wall` 相交且交角 `> 25°`：
   - 路宽 `w <= 1.2 m`：自动生成 **单门 / 小拱门**（高 `1.95 m`、宽 `min(w * 1.1, 1.3 m)`）。
   - 路宽 `w > 1.2 m`：自动生成 **双开门 / 城门洞**（高 `2.4 m`、宽 `min(w * 1.15, 2.2 m)`），并在墙厚 `< 0.55 m` 时在门洞两侧自动增厚砖柱。
3. **窗洞自动密度公式**：
   $$N_{\text{win}} = \operatorname{clamp}\left(\left\lfloor \frac{L_{\text{usable}}}{D_{\text{mat}}} \cdot K_{\text{light}} \right\rfloor,\ 0,\ 6\right)$$
   - `L_usable`：扣除门洞、路径交点、端点保护区后的净墙长（米）。
   - `D_mat`：材质间距基准（砖 `2.4 m`、木 `1.9 m`、瓦 `2.6 m`、玻璃幕墙 `1.2 m`、钢材 `1.8 m`）。
   - `K_light`：朝向与光照权重（朝南/主视口 `+Z` 为 `1.2`，东西侧 `1.0`，朝北/背街 `0.7`；被相邻建筑距墙 `< 1.8 m` 遮挡时乘 `0.3`）。
4. **手动增删改**：点选墙面任意位置放窗（最多横向 3 联窗自动合并）；竖向叠加且靠近屋檐时自动长出老虎窗；点击已生成的门窗可循环切换样式（格栅/圆拱/方窗/带花箱）或一键删除（标记 `manualOverride: true` 后不再被自动算法覆盖）。

### 1.5 地基、台阶、围墙、路径与装饰物

- **地基**：闭合建筑下方自动延伸 `0.35 m` 青石/水泥勒脚地基，遇轻微地形起伏自动下探贴地，不悬空。
- **台阶**：路径穿过高差 `0.25 – 1.2 m` 的台地或通向抬高地基的门洞时，自动生成等高踏步（单级踏高 `0.16 – 0.20 m`）。
- **围墙**：当墙高 `1.0 – 1.6 m` 或未闭合时视为围墙，自动加盖帽瓦（古风）或压顶石（现代）；路径穿过围墙自动开无门扇矮拱洞。
- **路径**：贝塞尔平滑折线笔刷（宽度 `0.9 m` 窄青石小道 / `1.6 m` 官道），与已有路径靠近 `0.6 m` 自动熔接成路口。
- **装饰物（Props）**：纸灯笼、盆栽、石狮子、晾衣竹竿、路灯、灌木、木长椅、牌匾。采用「智能磁吸」：灯笼自动吸附在门洞两侧 `±0.25 m` 或屋檐下；花箱自动吸附在低窗下沿。

### 1.6 镜头控制与手机竖屏触控消解

- **镜头参数限位**：
  - 水平旋转（Azimuth）：`0° – 360°` 自由循环（带惯性阻尼 `0.88`）。
  - 俯仰角（Polar）：`28° – 72°`（禁止穿地，也禁止完全正顶视丢失立体感）。
  - 缩放距离（Distance）：`11 m – 34 m`（默认 `20 m`，适配 `480×740` 竖屏视场）。
- **单指 / 双指冲突消解策略（核心防误触）**：
  1. **工具优先分离**：`BUILD` 模式下，单指在画布上位移 `>= 10px` 直接画墙/画路；单指**长按 `>= 220ms` 未移动**（轻微震动/光圈提示）转入单指拖镜头。
  2. **双指永远优先镜头**：任意时刻检测到 `pointers.size === 2`，立即**取消当前未落盘的画墙预览**，切入双指捏合缩放 + 双指扭转旋转 + 双指中心点平移。
  3. **专用浏览模式**：右下角常驻半透明「手掌/画笔」切换钮（拇指热区），浏览模式下单指自由旋转镜头，彻底杜绝手机端画墙误触。
  4. **防浏览器默认手势**：Canvas 强制 `touch-action: none; user-select: none; -webkit-user-select: none;`。

---

## 二、建筑系统与材质

### 2.1 五种主材完整参数表

> 造价单位为「铜钱 / 米（每 `1.0m` 墙长，基准高 `2.6m`）」，维护费按「每波次结束结算一次」。

| 材质 | 视觉特征（古风 / 现代） | 解锁条件（衔接第一幕） | 造价（铜钱/米） | 维护费（铜钱/米/波） | 耐久系数 | 功能差异与特色加成 |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| **木（wood）** | 暖棕榫卯板墙、浅木梁 / 竖向原木格栅板 | **初始解锁**（第 0 波） | `12` | `0.6` | `1.0` | **廉价快建**：建造动画 `0.15s`，拆除返还率高（`+5%`），适合前期铺量与扩建小院 |
| **砖（brick）** | 青灰城砖、白灰勾缝 / 红陶劈开砖、清水砖缝 | 通关第 **1** 波，或治安 `>= 90` | `20` | `0.4` | `1.8` | **高耐久稳固**：承重高，可直拉 `4.5m` 高墙不额外加柱，降低推门壮汉等破门类风险加成 |
| **瓦（tile）** | 黛青小青瓦（带脊兽） / 深灰平陶板立面 | 通关第 **2** 波，且累计建成 `>= 1` 间闭合房 | `18` | `0.25` | `1.4` | **防雨减维护**：覆盖屋顶后使整栋建筑的每波维护费额外 `×0.70`（最少减 `1` 铜钱） |
| **玻璃（glass）** | 宣纸木格亮窗/花窗 / 通透双层落地幕墙 | 通关第 **4** 波，或建成 `>= 3` 间闭合房 | `28` | `0.9` | `0.7` | **采光 + 氛围**：大幅提升光照权重 `K_light`，夜间透暖黄光；每 `2m` 提升街区氛围值，小幅加速惊堂木充能 |
| **钢材（steel）** | 暗铁包角/铁艺窗花 / 哑光炭黑 H 型钢框架 | 通关第 **6** 波，或达成「固若金汤」（治安不低于 `80` 过第 5 波） | `35` | `0.5` | `2.4` | **大跨度无柱**：允许房间单边无支撑跨度达 `10m`（其他材质超过 `6m` 自动插内柱），解锁现代大堂与观景台 |

### 2.2 古风与现代双风格并存与混搭规则

#### 完整建筑部件清单

| 部件类型 | 古风（`ancient`） | 现代（`modern`） |
| :--- | :--- | :--- |
| 屋顶 | 青瓦双坡悬山 / 四坡歇山、飞檐翘角、泥金脊吻 | 平屋顶、女儿墙金属压顶、可选单坡玻璃天窗顶 |
| 梁柱 | 朱漆圆木柱（`#7c2d1e`）、简易斗拱雀替 | 炭黑方钢立柱（`#333942`）、清水水泥承重柱（`#b8b5ad`） |
| 墙面 | 青砖/粉墙黛瓦/木板、宣纸勒脚 | 清水水泥挂板、红砖幕墙、铝扣板、大面落地玻璃 |
| 门窗 | 雕花格栅木窗、拱形月亮门、双开朱漆兽环门 | 黑色窄框平开/落地窗、无框玻璃旋转/推拉门 |
| 附属装饰 | 红纸灯笼、青石狮、牌匾、竹帘、青石阶 | 暖光庭院立柱灯、木塑长椅、极简绿植槽、水泥台阶 |

#### 混搭过渡策略（不让「古今拼接」显得违和）

1. **檐口收边过渡**：古风墙体与现代墙体 T 型或端对端相接时，在接缝处自动生成 `0.18 m` 宽的 **中性灰石材/炭黑金属过渡壁柱（Transition Pilaster）**，遮盖不同厚度的切口。
2. **材质权重继承**：当一间闭合房间内古风墙长占比 `>= 60%` 时，自动生成古风青瓦坡顶；现代墙长占比 `>= 60%` 时生成现代平顶；落在 `40% – 60%` 区间时采用 **混合屋顶**（主体平顶 + 外圈古风挑檐压条，形成「新中式」观感）。
3. **风格切换开关**：提供全局开关「全古风 / 全现代 / 自由混搭（默认）」以及单栋「风格刷」工具（一键切换选中房间的 `style` 字段并播放重铺动画，不扣拆除费）。

---

## 三、渲染选型

### 3.1 三条技术路线对比

| 维度 | 路线 A：纯 Canvas 2.5D 等距 | 路线 B：Three.js / WebGL2 真 3D（按需分包） | 路线 C：预渲染贴图 + 2D 拼装 |
| :--- | :--- | :--- | :--- |
| 自由旋转 / 俯仰镜头 | ❌ 极差（仅能固定 4 角度） | ✅ 原生 360° 自由旋转、俯仰、缩放 | ❌ 无法自由旋转 |
| 凹多边形屋顶 / 拱门挖洞 | ❌ 算法复杂且透视易穿帮 | ✅ 原生几何挤出 + CSG/分段开洞 | ❌ 预渲染切片无法支持无网格任意长度/高度 |
| 柔和光影 / 昼夜循环 / 雾 | ⚠️ 仅能假阴影渐变 | ✅ 半球光 + 平行光软阴影 + 指数雾 + 色调映射 | ⚠️ 须烘烤多套昼夜图集，包体爆炸 |
| 手机竖屏性能 | ✅ 极高 | ✅ 控制好预算可稳 60fps（低端机 30fps） | ✅ 高 |
| 离线与单文件兼容性 | ✅ 100% 单文件 | ⚠️ 推荐「主文件 + 本地 `vendor/three.module.min.js`」，同目录离线零 CDN（若强求极致单文件亦可内联，gzip 后约 +170KB） | ⚠️ 图集体积大，维护成本高 |
| 开发效率（对本项目） | 低（需手写 3D 排序、透视投影、遮挡剔除） | **高**（生态成熟、几何/光影/拾取开箱即用） | 低（美术重、自由度最低） |

### 3.2 明确推荐结论

**推荐路线 B：Three.js（精简裁剪版，WebGL2 优先，降级 WebGL1）+ 同目录离线本地依赖（零 CDN）**。

**核心理由**：
1. Tiny Glade 的核心魅力来自「**自由拖拽任意角度墙体 + 自动长出立体坡顶 + 360° 旋转观赏 + 暖黄灯光与晨昏雾气**」，路线 A 和 C 在几何与光影自由度上会彻底阉割这个体验。
2. 项目当前已有同目录 `bgm.mp3` 的离线部署先例，证明「单目录离线静态包」完全可接受；采用 `index.html`（继续保留第一幕零依赖 Canvas 塔防）+ **点击进入第二幕时懒加载本地 `./vendor/three.min.js`**，既不拖慢第一幕首屏，也保持 100% 离线零外部请求。

### 3.3 硬性性能预算表

| 指标 | 中端手机目标（如骁龙 7 系 / A14） | 低端机降级底线 | 说明 |
| :--- | :---: | :---: | :--- |
| 目标帧率（FPS） | `60 FPS` | `>= 30 FPS` | 静态浏览时无操作降帧至 30fps 省电 |
| 单帧 Draw Calls | `<= 80` | `<= 50` | 同材质墙/瓦/窗/装饰强制 `InstancedMesh` 或合并几何 |
| 场景三角面数（Triangles） | `<= 80,000` | `<= 40,000` | 限制单房间与装饰上限（最多 24 栋建筑、180 个 Props） |
| 贴图显存占用（VRAM） | `<= 32 MB` | `<= 16 MB` | 贴图单张 `<= 512px`，共享图集，不滥用 4K |
| 第二幕新增包体（gzip） | `<= 280 KB` | — | Three.js 精简版 ~170KB + 业务 JS ~60KB + SVG/小图集 ~50KB |
| 渲染分辨率倍率（DPR） | `Math.min(dpr, 1.5)` | `1.0` | 避免 3x 屏过度填充像素 |

### 3.4 柔和治愈感的光影、阴影、雾与昼夜循环

```js
// 柔和治愈感基准渲染配置（Three.js）
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// 1. 半球光：天空宣纸暖白 + 地面苔草柔绿
const hemi = new THREE.HemisphereLight(0xfff5e4, 0x7c8a6b, 0.95);
scene.add(hemi);

// 2. 主平行光（太阳/月亮）：仅覆盖可建造核心区 36×36m
const sun = new THREE.DirectionalLight(0xffe7c2, 1.35);
sun.position.set(16, 26, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024); // 低端机切 512
sun.shadow.camera.left = -18; sun.shadow.camera.right = 18;
sun.shadow.camera.top = 18;   sun.shadow.camera.bottom = -18;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.03;
scene.add(sun);

// 3. 指数雾：远景柔和融入宣纸天色
scene.fog = new THREE.FogExp2(0xe9e1cf, 0.018);
```

- **昼夜循环**（`timeOfDay ∈ [0, 1]`，可锁定或自动缓慢流逝，1 圈 `180s`）：
  - 晨曦（`0.22`）：天色 `#f4d9c6`、太阳低斜暖粉、雾浓 `0.022`。
  - 正午（`0.50`）：天色 `#eef3f7`、阳光 `#fff3df`、雾淡 `0.012`。
  - 黄昏（`0.78`）：天色 `#e8b28c`、低角度长阴影、窗灯渐亮。
  - 夜晚（`0.05`）：天色 `#1f263b`、月光冷蓝 `#8fa8d6`、**窗格与灯笼自发光 `#ffb84d` 开启**（不大量堆真点光源，用自发光材质 + 地面假光晕贴片模拟，性能开销极低）。

### 3.5 低端机自动降级策略

系统启动后前 `60` 帧采样平均帧耗时 `avgFrameMs`，按三档自动切换：

| 档位 | 触发条件 | DPR | 阴影贴图 | 草叶 / 粒子密度 | 后处理 / 雾 |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **高（High）** | `avgFrameMs <= 18ms` | `min(dpr, 1.5)` | `1024×1024` PCFSoft | `100%` | 指数雾 + 柔和色温曲线 |
| **中（Medium）** | `18ms < avgFrameMs <= 30ms` | `1.2` | `512×512` BasicShadow | `60%` | 指数雾（简化） |
| **低（Low）** | `avgFrameMs > 30ms` | `1.0` | 关闭动态阴影（改用底部接触假影） | `25%` | 线性雾，关浮点动画 |

---

## 四、与现有经济系统的衔接

### 4.1 既有资源消耗与产出规则

严格复用第一幕三大核心资源，**不引入第四种杂币**：
- **铜钱（`coins`，初始 `170`）**：建造/扩建消耗；每波结束产生税收 + 过波奖励 `30 + wave * 6`。
- **治安（`peace`，初始 `100`）**：建筑提供治安上限/回复加成，让第一幕容错更高。
- **惊堂木充能（`gavel`，初始 `45`）**：装饰、采光（玻璃）与雅致氛围加速充能速率。

### 4.2 建筑收益与加成表

> 定义「闭合建筑单元」：有效面积 `>= 4 m²` 的闭合房间视为 1 间房；低于 `4 m²` 仅作美观装饰不产税。

| 建筑 / 组合类型 | 识别条件 | 每波税收产出 | 治安加成 | 惊堂木充能加成 | 战斗 / 部署槽联动 |
| :--- | :--- | :---: | :---: | :---: | :--- |
| 民居 / 铺面 | 闭合房间，面积 `4–12 m²` | `+6` 铜钱/波（上限受软顶控制） | 治安上限 `+2` | — | 无 |
| 官署厢房 | 闭合房间，面积 `> 12 m²`，含砖/木 | `+10` 铜钱/波 | 每波结束自动回复 `+2` 治安 | `+4%` 充能速度 | 累计 `2` 间解锁 **额外 1 个衙役微调位置/部署槽提示** |
| 玻璃花房 / 采光亭 | 闭合房间，玻璃占比 `>= 40%` | `+5` 铜钱/波 | — | `+8%` 充能速度 | 氛围值提升，开波自带 `+10` 初始充能（限 1 次） |
| 钢构大堂 | 闭合房间，钢材占比 `>= 50%` 且无内柱跨度 `> 6m` | `+12` 铜钱/波 | 治安上限 `+5` | — | 衙役全员攻击力 `+6%`（全局最多叠 2 栋） |
| 青瓦防雨顶加成 | 屋顶材质为 `tile` | 该栋维护费 `×0.70` | — | — | 无 |
| 城门 / 砖墙防线 | 靠近主街出口且高度 `>= 2.4m` 的砖/钢墙 | — | 每波回复 `+1` | — | 推门壮汉等破门敌人初始移速 `-6%`（上限 `-18%`） |

### 4.3 完整玩法循环图（第一幕 ↔ 第二幕）

```mermaid
flowchart LR
    A[第一幕：波次战斗<br/>4街3排塔防 · 惊堂木眩晕] -->|过波结算<br/>铜钱 += 30+wave*6<br/>解封新材质| B[过渡面板<br/>修缮衙门 / 继续迎战]
    B -->|进入第二幕| C[第二幕：Tiny Glade 化建造<br/>画墙 / 自动屋顶门窗 / 修路]
    C -->|实时预览<br/>税收 / 维护费 / 治安 / 充能加成| D[点击「开下一波」<br/>保存 JSON 存档]
    D -->|注入 Buff 到第一幕<br/>window.__yamen.act2| A
    B -->|跳过建造| A
```

**衔接时机**：
- **第 0 波前（可选）**：仅允许免费试玩/熟悉操作，或用初始 `170` 铜钱中预留推荐值（UI 提示「建议至少留 `110` 铜钱部署衙役」）。
- **第 1–7 波每波结束后**：自动弹出「修缮衙门（进第二幕）/ 直接下一波」轻量入口。
- **第 8 波通关后**：解锁 **无限自由建造模式（Sandbox）**，无维护费、全材质解锁，纯治愈拍照。

### 4.4 防止经济崩坏的数值护栏

1. **维护费上限**：每波扣除的总建筑维护费 `<=` 当波过波奖励的 **`45%`**（即 `Math.floor((30 + wave * 6) * 0.45)`），防止玩家盖太多房直接破产。
2. **收益递减 / 软顶**：同类税收建筑前 `4` 栋享受 `100%` 税收，第 `5–8` 栋为 `65%`，第 `9` 栋起为 `30%`。
3. **拆建返还率**：拆除墙体/建筑默认返还造价 **`75%`**（木材质 **`80%`**）；「本轮新建且尚未进入下一波」支持 `Undo` **`100%`** 全额退回，鼓励玩家大胆试错。
4. **最低保底**：任意时刻若玩家进入第一幕战斗前 `coins < 50` 且场上无衙役，系统自动弹出「官府救急：无息拨款至 `50` 铜钱」（或一键拆返最近一栋建筑提示），确保 **绝不死锁**。

### 4.5 可调参数集中配置表

```ts
export const ACT2_BALANCE = {
  refundRateDefault: 0.75,      // 建议区间 0.65 - 0.85 | 控制改建试错痛感
  refundRateWoodBonus: 0.05,    // 建议区间 0.00 - 0.10 | 强化木材灵活定位
  upkeepCapRatio: 0.45,         // 建议区间 0.30 - 0.60 | 防止维护费吞噬战斗奖励
  taxSoftCapTier1: 4,           // 建议区间 3 - 6       | 100% 税收栋数上限
  taxSoftCapTier2: 8,           // 建议区间 6 - 12      | 65% 税收栋数上限
  taxTier2Multiplier: 0.65,     // 建议区间 0.50 - 0.80 | 二档衰减系数
  taxTier3Multiplier: 0.30,     // 建议区间 0.20 - 0.45 | 三档衰减系数
  tileUpkeepMult: 0.70,         // 建议区间 0.55 - 0.85 | 瓦顶防雨减维护
  maxArchWayBuff: 0.18,         // 建议区间 0.10 - 0.25 | 砖/钢墙减速上限
  emergencyMinCoins: 50,        // 固定对齐大头皂隶造价  | 防止无钱布防死锁
  maxBuildings: 24,             // 建议区间 16 - 32     | 性能与画面密度双重保护
  maxProps: 180,                // 建议区间 100 - 250   | Props 实例上限
};
```

---

## 五、分期开发计划

| 阶段 | 核心目标 | 功能清单 | 硬性验收标准 | 预估工时 | 核心风险与对策 |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **MVP（一期）** | 先验证「拖拽画墙 + 自动长出屋顶与门窗」到底好不好玩 | 1. Three.js 场景 + 地面 + 柔和光影<br>2. 拖拽画墙（端点吸附 + 角度吸附）<br>3. 简单矩形/凸多边形自动长双坡屋顶<br>4. 路径穿透自动开拱门 + 自动排窗<br>5. 橡皮擦 + 撤销/重做（30步）<br>6. 手机单指画墙 / 双指镜头切换 | - 无报错连续画 20 段墙不卡顿<br>- 任意闭合四边形 0.2s 内长出屋顶与窗<br>- 路径横穿墙体 100% 开出拱洞<br>- 真机竖屏单指/双指无误触<br>- 帧率中端机 `>= 50fps` | **4–5 人天** | **风险**：凹多边形屋顶破面。<br>**对策**：MVP 阶段先用「凸包/Ear Clipping 平顶兜底 + 矩形双坡」，保证核心手感先跑通。 |
| **二期（完整系统）** | 接入五材质、古今双风格、经济闭环与存档 | 1. 砖/木/瓦/玻璃/钢材五材质及参数表<br>2. 古风/现代双风格与混搭过渡柱<br>3. 墙高/墙厚手柄调节<br>4. 地基/台阶/围墙/基础 Props<br>5. 衔接第一幕经济、`window.__yamen.act2`、`localStorage` 存档/导入导出 | - 过波可进第二幕并携带铜钱/治安/充能<br>- 维护费不超当波奖励 45%<br>- 存档刷新页面 100% 无损恢复<br>- 损坏 JSON 自动回退空场景不白屏 | **6–8 人天** | **风险**：古今混搭接缝难看或 Z-fighting。<br>**对策**：强制接缝加过渡壁柱，屋面交界加 `polygonOffset`。 |
| **三期（打磨与治愈感）** | 拉满「Tiny Glade」视觉氛围与低端机稳定性 | 1. 昼夜循环 + 夜间窗灯/灯笼暖光<br>2. 指数雾 + 尘烟/花瓣/萤火虫粒子<br>3. 简化直骨架凹屋顶升级<br>4. 自动性能三档降级<br>5. 沙盒拍照模式（隐藏 UI）与音效补全 | - 昼夜切换自然无突变<br>- 低端模拟机稳定 `>= 30fps`<br>- Draw Calls `<= 80`、VRAM `<= 32MB`<br>- 完成全部 8 波通关进沙盒验证 | **4–5 人天** | **风险**：夜景点光源导致低端机掉帧。<br>**对策**：改用自发光贴图 + 地面假光晕贴片，严禁大量实时 PointLight。 |

---

## 六、贴图与素材方案

### 6.1 完整素材清单与规格表

| 素材类别 | 资源 ID | 尺寸 | 格式 | 无缝平铺 | 法线/粗糙度边界 | 来源分工 |
| :--- | :--- | :---: | :---: | :---: | :--- | :--- |
| 青砖墙面 | `tex_wall_brick_ancient` | `256×256` | WebP | 是 | 用亮度图生成轻量 Bump（省显存） | 程序化 Canvas Noise 或 AI 无缝图 |
| 木板墙面 | `tex_wall_wood` | `256×256` | WebP | 是 | 纯 Diffuse + Roughness 数值 | 程序化木纹噪声 |
| 清水水泥 | `tex_wall_concrete` | `256×256` | WebP | 是 | 纯 Diffuse（微颗粒 Noise） | 程序化生成 |
| 小青瓦片 | `tex_roof_tile_ancient` | `256×256` | WebP | 是 | 开启轻量 Bump（强化瓦垄起伏） | AI 生成无缝图 / 程序化绘制 |
| 现代平顶陶板 | `tex_roof_modern_slab` | `256×256` | WebP | 是 | 纯 Diffuse + `roughness=0.85` | 程序化生成 |
| 钢材框架 | `tex_mat_steel` | `128×128` | 纯色+Noise | 是 | `metalness=0.75, roughness=0.35` | 纯 Shader / 参数化 |
| 玻璃幕墙/格栅 | `tex_win_ancient_lattice` | `256×256` | PNG/SVG | 否 | 带 Alpha 透明通道，自发光通道分离 | **自绘 SVG**（复用第一幕风格） |
| 地面草地/石板 | `tex_ground_grass` / `tex_path_stone` | `512×512` | WebP | 是 | 纯 Diffuse | 程序化 Noise / AI 无缝图 |
| 装饰物分层贴片 | `prop_lantern` / `prop_shrub` / `prop_lion` | `256×256` | PNG | 否 | **透明底**，Billboard 或简易十字交叉片 | **AI 生成（Nano Banana 3）** |
| UI 图标 | `ui_act2_*` | `64×64` | SVG 内联 | 否 | 统一 `2px` 乌木黛黑描边 + 泥金高亮 | 自绘 SVG（与现有 21 枚一致） |

### 6.2 命名规范、目录结构与包体控制

```text
yamen-bie-nao/
├── index.html                  # 第一幕单文件 + 第二幕懒加载入口
├── bgm.mp3                     # 同目录背景音乐（沿用现状）
├── vendor/
│   └── three.min.js            # 裁剪版 Three.js（离线零 CDN）
└── assets/act2/
    ├── textures/               # 无缝材质（全部 WebP q=78，总体积 <= 180KB）
    │   ├── tex_wall_brick_ancient.webp
    │   ├── tex_roof_tile_ancient.webp
    │   └── tex_ground_grass.webp
    └── props/                  # 透明底 PNG（裁剪紧包围盒）
        ├── prop_lantern.png
        └── prop_shrub.png
```

- **单文件内联兼容**：若需要临时打包单文件演示版，可将 `<= 256px` 的 WebP 贴图批量转 Base64 注入 `ASSET_DATA_MAP`，业务层通过统一 `loadTex(id)` 透明切换。
- **包体红线**：所有贴图总大小严格压在 **`<= 250 KB`**；优先使用程序化 Canvas 生成噪声纹（`0 KB` 网络体积）。

### 6.3 可直接复制的 AI 出图提示词清单（中英文）

> 说明：如使用 Nano Banana 3 等工具出图，**无缝贴图**务必开启 tile/seamless；**装饰物**务必导出透明底 PNG。

1. **古风小青瓦屋顶无缝贴图（256×256 或 512×512，无缝平铺）**
   - 中文：`俯视正交视角，中国古代江南衙门小青瓦屋顶无缝平铺纹理，柔和手绘治愈风类似 Tiny Glade，黛青灰瓦片整齐叠压，轻微青苔与风化颗粒，无强阴影无高光过曝，四边无缝衔接，1:1，无文字无水印`
   - EN: `Top-down orthographic seamless tileable texture of traditional Chinese dark blue-grey roof tiles (xiaoqingwa), cozy hand-painted painterly style inspired by Tiny Glade, neat overlapping cylindrical tiles, subtle soft moss and gentle weathering, flat diffuse lighting with no harsh shadows or blown highlights, seamless edges, 1:1 square, text-free, no watermark`

2. **古风青砖墙无缝贴图（256×256 或 512×512，无缝平铺）**
   - 中文：`正视正交视角，古代青灰城砖墙面无缝平铺纹理，白灰勾缝清晰，轻微暖色调包浆与手绘颗粒质感，治愈系低饱和度，无强定向光照，四边无缝衔接，1:1，无文字无水印`
   - EN: `Front-facing orthographic seamless tileable texture of ancient Chinese blue-grey brick wall, clean soft off-white mortar joints, cozy low-saturation hand-painted grain texture, gentle weathering, flat diffuse lighting without directional shadows, seamless edges, 1:1 square, text-free, no watermark`

3. **治愈系青石板路径无缝贴图（512×512，无缝平铺）**
   - 中文：`俯视正交视角，不规则手绘青石板小路无缝纹理，石缝间点缀少量嫩绿苔草，暖灰米白配色，治愈系柔软笔触，无强阴影，四边无缝衔接，1:1，无文字无水印`
   - EN: `Top-down orthographic seamless tileable texture of cozy irregular cobblestone flagstone path, tiny patches of soft green moss between stones, warm grey and cream palette, painterly soft brushwork, flat even lighting, seamless edges, 1:1 square, text-free, no watermark`

4. **朱漆红纸灯笼（256×256，透明底 PNG）**
   - 中文：`中国古代衙门圆形朱漆红灯笼，泥金上下包边与短流苏，Q版治愈手绘风格，柔和暖色，干净居中构图，纯透明背景，无文字无水印，无多余投影`
   - EN: `Single traditional Chinese round red paper lantern with muted gold trim and short tassel, cozy stylized hand-painted game prop, warm soft colors, clean centered silhouette, isolated on transparent background, PNG with alpha, no drop shadow, text-free, no watermark`

5. **庭院灌木丛装饰（256×256，透明底 PNG）**
   - 中文：`一丛圆润可爱的手绘风庭院绿植灌木，点缀两三朵米白小花，柔和低饱和苔绿色，适合治愈系建筑小景，干净居中，纯透明背景，无文字无水印`
   - EN: `A single rounded cozy stylized garden shrub bush with two or three tiny cream flowers, soft desaturated moss green foliage, hand-painted diorama game prop, clean centered silhouette, isolated on transparent background, PNG with alpha, no ground shadow, text-free, no watermark`

---

## 七、数据结构与存档设计

### 7.1 完整可解析的 JSON 数据结构示例

```json
{
  "schemaVersion": 1,
  "updatedAt": "2026-12-24T12:00:00Z",
  "styleMode": "hybrid",
  "timeOfDay": 0.42,
  "economy": {
    "coins": 170,
    "peace": 100,
    "gavel": 45,
    "wave": 2,
    "unlockedMaterials": ["wood", "brick", "tile"],
    "sandboxMode": false
  },
  "nodes": [
    { "id": "n1", "x": -3.0, "z": -2.0 },
    { "id": "n2", "x":  3.0, "z": -2.0 },
    { "id": "n3", "x":  3.0, "z":  2.0 },
    { "id": "n4", "x": -3.0, "z":  2.0 }
  ],
  "walls": [
    {
      "id": "w1",
      "startNodeId": "n1",
      "endNodeId": "n2",
      "height": 2.6,
      "thickness": 0.5,
      "material": "brick",
      "style": "ancient",
      "roofTrim": true
    },
    {
      "id": "w2",
      "startNodeId": "n2",
      "endNodeId": "n3",
      "height": 2.6,
      "thickness": 0.5,
      "material": "wood",
      "style": "ancient",
      "roofTrim": true
    },
    {
      "id": "w3",
      "startNodeId": "n3",
      "endNodeId": "n4",
      "height": 2.6,
      "thickness": 0.5,
      "material": "brick",
      "style": "ancient",
      "roofTrim": true
    },
    {
      "id": "w4",
      "startNodeId": "n4",
      "endNodeId": "n1",
      "height": 2.6,
      "thickness": 0.5,
      "material": "brick",
      "style": "ancient",
      "roofTrim": true
    }
  ],
  "rooms": [
    {
      "id": "r1",
      "nodeIds": ["n1", "n2", "n3", "n4"],
      "wallIds": ["w1", "w2", "w3", "w4"],
      "area": 24.0,
      "styleResolved": "ancient",
      "foundationHeight": 0.35
    }
  ],
  "roofs": [
    {
      "id": "rf1",
      "roomId": "r1",
      "type": "hip",
      "material": "tile",
      "slopeDeg": 28,
      "overhang": 0.45,
      "autoFallback": false
    }
  ],
  "openings": [
    {
      "id": "op1",
      "wallId": "w3",
      "type": "arch_door",
      "offsetT": 0.5,
      "width": 1.3,
      "height": 2.0,
      "style": "ancient",
      "source": "path_auto",
      "manualOverride": false
    },
    {
      "id": "op2",
      "wallId": "w1",
      "type": "window_lattice",
      "offsetT": 0.35,
      "width": 0.9,
      "height": 1.1,
      "sillHeight": 0.95,
      "style": "ancient",
      "source": "auto",
      "manualOverride": false
    }
  ],
  "paths": [
    {
      "id": "p1",
      "width": 1.2,
      "material": "stone",
      "points": [
        { "x": 0.0, "z": 6.5 },
        { "x": 0.0, "z": 2.0 },
        { "x": 0.0, "z": 0.5 }
      ]
    }
  ],
  "props": [
    {
      "id": "pr1",
      "kind": "lantern",
      "x": -0.9,
      "y": 2.05,
      "z": 2.35,
      "rotY": 0,
      "attachedWallId": "w3",
      "style": "ancient"
    }
  ]
}
```

### 7.2 存档策略、版本迁移与坏档兜底

1. **存储键名**：`localStorage` 键名为 `yamen_act2_save_v1`；额外保留 `yamen_act2_save_backup`（每次覆盖写入前先备份上一份可用档）。
2. **自动保存时机**：每完成一次落笔提交、每波结束结算、切换页面 `visibilitychange` 时节流（`debounce 800ms`）写入。
3. **导出 / 导入 JSON**：提供「导出蓝图」生成 `.json` 文件下载，与「导入蓝图」选择文件校验后加载（便于跨设备分享与备份）。
4. **`schemaVersion` 迁移管线与坏档兜底**：

```ts
const MIGRATORS: Record<number, (data: any) => any> = {
  // 示例：v1 -> v2 增加 wall.roofTrim 默认值
  1: (d) => ({
    ...d,
    schemaVersion: 2,
    walls: (d.walls ?? []).map((w: any) => ({ roofTrim: true, ...w })),
  }),
};

export function loadAct2Save(): Act2SaveData {
  for (const key of ['yamen_act2_save_v1', 'yamen_act2_save_backup']) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      let data = JSON.parse(raw);
      if (!data || typeof data.schemaVersion !== 'number' || !Array.isArray(data.walls)) {
        throw new Error('Invalid schema');
      }
      while (MIGRATORS[data.schemaVersion]) {
        data = MIGRATORS[data.schemaVersion](data);
      }
      return sanitizeReferences(data); // 剔除悬空 wallId/nodeId
    } catch {
      continue;
    }
  }
  return createDefaultEmptySave(); // 坏档兜底，绝不白屏
}
```

### 7.3 `window.__yamen` 探针扩展接口（`window.__yamen.act2`）

在不破坏第一幕既有探针的前提下，挂载 `act2` 子命名空间，方便真机自查与自动化回归脚本验证：

```ts
window.__yamen.act2 = {
  version: '1.0.0',
  getState: () => ({
    active: boolean,
    tool: 'WALL' | 'PATH' | 'ERASE' | 'SELECT' | 'ORBIT',
    qualityTier: 'high' | 'medium' | 'low',
    fps: number,
    drawCalls: number,
    triangles: number,
    counts: { nodes: number, walls: number, rooms: number, roofs: number, openings: number, props: number },
  }),
  getBuffs: () => ({
    taxPerWave: number,
    upkeepPerWave: number,
    peaceCapBonus: number,
    peaceRegenPerWave: number,
    gavelChargeMult: number,
    defenderAtkMult: number,
    enemySlowOnGate: number,
  }),
  // 供自动化测试脚本注入/导出蓝图
  exportJSON: () => string,
  importJSON: (json: string) => boolean,
  // 供无手势回归测试
  debugAddWall: (x1: number, z1: number, x2: number, z2: number, mat?: string) => string | null,
  debugTriggerFallbackCheck: () => { degenerateRooms: number, danglingRefs: number },
  setTimeOfDay: (t: number) => void,
};
```
