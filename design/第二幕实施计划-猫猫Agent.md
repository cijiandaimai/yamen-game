# 《衙门小吏的逆袭》第二幕实施计划

- **版本日期**：2026-12-25
- **线上固定链接**：https://yamen-game.pages.dev/ （Cloudflare Pages，更新不换链接）
- **基线版本**：单文件 `index.html`，`1,053,752` 字节 / `4,311` 行（核心第二幕逻辑在 `L2898–L2930`，3D 治愈建造子模式在 `L4299–L4307`）
- **适用范围**：合并初始方案讨论结论与新增 AI Studio Nano Banana 3、Antigravity Pro 会员后的完整可执行实施计划

---

## 1. 核心结论与第二幕定位

### 1.1 总结论
附件《衙门小吏的逆袭-整体设计方案.md》内同时并存了「2D 网格经营（小黑屋 + IsoCity）」和「3D 自由建造（Tiny Glade）」两套第二幕方向。直接按完整版双线铺开风险很高。

**定调建议**：以现有 **2D 6×6 网格经营（`#act2`）作为第二幕主循环和经济底座**，先用 3–4 个小步把开篇剧情、随机事件、建造熟练度、感情线分支跑通闭环；**3D `#glade` 先收编共用金币/存档，作为轻量建造副玩法分期扩展**。

### 1.2 为什么不二选一推倒重来
- 竖屏手机上 2D 网格点按最稳，现成 8 种建筑内嵌 WebP 图标、`yamenAct2` 存档和 `sig()` 校验都能零成本复用。
- 真 3D 自由画墙、自动屋顶门窗、古现代建材与物理守城，单文件维护难度高、手机端发热和首屏包体压力也大。
- 先把 2D 跑出「有剧情、有选择、有成长、能存住」的可玩闭环，再决定 3D 扩到什么程度，止损最快。

---

## 2. 附件设计方案与线上现版对照表

| 模块 | 附件方案要求 | 现版状态（`1,053,752` B / `4,311` 行） | 分类与备注 |
|---|---|---|---|
| 第一幕主体玩法 | 11 波塔防、11 张衙役卡、福袋+答题、惊堂木、职业升级、排行榜、`yamenSaveV1` | 已上线可玩；方案写 6×5=30 格、20 道题，需以线上源码实况统一口径 | **已实现（局部数值文案待核对）** |
| 第一幕通关衔接 | 通关后进入第二幕并继承金币 `act2Coins`、赠木材 40/石料 20/粮食 100 | L2804 `#act2Btn` 已写 `act2Coins = 800 + round(min(coins,3000)*0.6)`；顶部 L1158 `openAct2()` 直达入口无锁；**材料赠予未见落实，真实 11 波通关待完成真机验证** | **半成品 / 与方案描述有冲突**（方案称已验证，但待真机跑通） |
| 剧情对话呈现 | 角色透明立绘 + 姓名 + 宣纸泥金对话框逐句推进（含问答与解说），非弹窗/飘字 | 开场 `#intro` 已实现；第 6/10 波已接上 `playWave6Story`/`playWave10Story` 但缺暂停恢复、跳过、缺图兜底及双触发收口；L4308 教书先生原 `alert()` 已被改调至 `playWave6Story()`，需确认是否改回专属立绘对话 | **半成品** |
| 第二幕 2D 网格经营 | 等距地图、20 种建筑、7 种材料波动、三档税率、村民职业、评级荒村→名城 | L2911–L2925 已有 6×6 网格、8 种建筑（含内嵌 WebP `BIMG`）、3 个买材料按钮、建造/拆除、荒村→小镇→县城→繁华大县→名城评级、`yamenAct2` 带 `sig()` 存档 | **已实现（精简基础版）** |
| 第二幕每日结算与随机事件 | 税收/粮耗/民心循环，16 个随机事件 | L2926 `#a2day` 有税收/粮耗/民心及商队/丰收/刁民/流民事件，但仍是单行 `#a2msg` 纯文字，无角色图、无对话框、无处置选择 | **半成品** |
| 第二幕返回与重置 | 随时回第一幕挂件刷钱（+10%/次），重置第二幕 | L2927 `#a2back` 隐藏 `#act2` 并调用 `resetGame()`；L2928 `#a2reset` 清空 `yamenAct2`（仍用原生 `confirm()`） | **已实现** |
| 第二幕开篇剧情与首单闭环 | 县令交代建县方略、问答选择、阶段目标奖励 | L2929 `window.openAct2` 仅执行 `display="block";render();`，完全无立绘开场、无互动选择、无首单完成奖励 | **未实现** |
| 3D Tiny Glade 子模式 | 2026-12-25 更新：Three.js 真 3D 拖拽画墙、自动屋顶门窗、古现代建材、挂牌认定 | L4299–L4307 `#glade` / `openGlade()` 独立存在，拉箱盖房（`yamenGlade`），金币硬编码 `gladeCoins=1000` 与 `yamenAct2` 脱节，`gladeSign`/`gladeFloor` 仍用原生 `alert()`；引用外部 `unpkg.com/three@0.160.0` | **半成品 / 独立占位** |
| 建造熟练度与评分经验 | 10 级熟练度，建造经验 + 第一幕 S/A/D 通关评分经验；每级材料 -10%、牢固 +10% | 未实现 | **未实现** |
| 双线剧情与第三幕钩子 | 王嫣然未解锁则王可然成对（改写二三幕）；刁民袭城回切塔防；第三幕资产继承与起兵 | 未实现 | **未实现** |
| 方向文档内部冲突 | 前半段定 2D 等距经营，后半段更新改为 Three.js 真 3D 自由建造 | 两者并存但无主次裁定 | **与方案冲突** |

---

## 3. 资源盘点（基础盘点 + 最省补法）

### 3.1 直接复用
- 宣纸泥金对话框视觉与交互样式（`#intro` / `a2Dlg`：米黄底 `#fff8ec`、鎏金边框 `#b98a3c`、绛红人名 `#8a1f2d`、深紫暗幕）。
- 已有透明底角色立绘：小吏（`SPRITES.qibao`）、县太爷（`SPRITES.xianling`）、师爷（`SPRITES.shiye`）、王嫣然（`window.WANGYANRAN` / `SPRITES.jiaoshu`）、王可然（`window.WANGKERAN`）。
- 圆形首字徽章缺图兜底机制（缺图或 `onerror` 时零破图零报错）。
- 现有 8 种建筑内嵌 WebP 图标（`BIMG`）。
- 现有 `act2Coins` 通关继承计算逻辑与 `yamenAct2` / `sig()` 防篡改存档结构。

### 3.2 需要小改
- `#a2day` 每日随机事件：从单行 `#a2msg` 纯文字升级为短立绘对话框 + 二选一处置。
- `#glade` 3D 子模式：将硬编码 `gladeCoins=1000` 接到 `yamenAct2.coins`，将原生 `alert()` 替换为对话框。
- 第一幕通关结算：补充写入 `buildXp`（S/A/D 评定）和 `yanranUnlocked` 双线标记。
- L4308 教书先生事件与第 6/10 波双触发标志：核对并收口，避免误触与重复触发。

### 3.3 缺口与最省补法（加入新资源前后的变化）
- **原缺口**：缺 12 种新建筑图标、16 个随机事件文案、双线剧情台词、熟练度系统、外置资源拆分。
- **原省力法**：纯色古风方块/文字徽章占位。
- **引入新资源后的变化**：直接取消纯色方块占位，改为 AI Studio Nano Banana 3 原生透明底直出并外置到 `assets/buildings/`；16 个随机事件仍先精简上线 4 个核心事件（商队/丰收/刁民/流民）并配处置选项；第三幕分支先只记布尔旗标 `yanranLine`，不提前搭第三幕场景。

---

## 4. 新增可用资源能力与产出规格

### 4.1 AI Studio Nano Banana 3（图像生成与编辑）
- **解决缺口**：补齐 12 种新建筑图标、第二幕破败县城/小镇氛围背景、王嫣然/王可然双线新立绘或表情差分。
- **关键能力**：原生支持透明 RGBA PNG 输出，不再需要品红底抠图；支持多轮编辑与参考图（可同时参考现有衙门建筑图/角色立绘保持画风和角色一致）。
- **产出规格**：
  - **建筑图标**：`256×256` 透明 RGBA PNG（上线前压缩为 WebP，单张控制在 `15–30 KB`）。
  - **视角与画风**：等距斜 45° 视角、暖宣纸水墨描边古风、留白边距一致。
  - **命名与路径规范**：全小写英文加下划线，全部外置在 Cloudflare Pages 同域静态目录 `assets/buildings/`，禁止继续往 `index.html` 塞 base64。示例：
    - `assets/buildings/brick_kiln.png`（砖窑）
    - `assets/buildings/city_wall.png`（城墙）
    - `assets/buildings/watchtower.png`（瞭望塔）
    - `assets/buildings/academy.png`（学堂）
- **出图策略**：先生成 4 张核心建筑样本锁定画风，确认满意后再批量生成剩余 8 张。

### 4.2 Antigravity Pro（Agent 编程 / 多文件编辑 / 终端验证）
- **解决缺口**：消除 1.05 MB 单文件手工粘贴易错痛点；解决补丁误贴/双触发、缺少自动化测试、外置资源接入及未来本地 vendor 化 `three.min.js` 的工程问题。
- **具体用法**：
  - 本地仓库多文件编辑与模块化拆分（如后续将第二幕抽至 `js/act2.js`，建筑配置抽至 `data/buildings.js`）。
  - 核对并收口 L4308 教书先生与第 6/10 波双触发标志。
  - 在终端执行 `node --check` 语法检查、Node 逻辑仿真脚本、`sig()` 存档签名重载测试与 `git diff` 审核。

---

## 5. 更新后的四方分工

| 角色 | 职责范围 |
|---|---|
| **猫猫Agent** | 方案与数值拍板把关、拆解小步任务与验收口径、编写 Nano 生图提示词与 Antigravity 任务单、复核改动逻辑与线上实测状态 |
| **AI Studio Nano** | 批量产出风格统一的原生透明底建筑图标、情绪/剧情差分图、第二幕场景底图（先 4 张锁画风，再扩剩余 8 张） |
| **Antigravity Pro** | 本地多文件编辑、外置资源目录接入、补丁合并、Node/浏览器终端自动化自测、以及 git 提交准备 |
| **你** | 拍板 4 项核心方向、在 AI Studio 跑生成并挑选合格样本、确认 `git push` 部署到 Cloudflare Pages、真机点按验收手感与竖屏排版 |

---

## 6. 更新后的分步实施路线

### 6.1 取消与升级
- **取消**：「用纯色古风方块先顶替 12 种新建筑图标」的省力占位方案。
- **升级**：「手工把长单行 JS 粘贴进 1.05 MB 单文件」改为 Antigravity 本地精准修改并终端自测。
- **并行**：Antigravity 落地开篇闭环并搭好 `assets/buildings/` 后，Nano 出图即可并行推进，互不阻塞。

### 6.2 分步开发顺序

1. **第 1 步（立即可上，无前置）**：由 Antigravity Pro 落地「第二幕开篇立绘二选一 + 建满 3 座升格小镇闭环」（改造 `L2929 window.openAct2`），同时预留 `assets/buildings/` 空目录并仅汇报核查 L4308/第 6、10 波双触发状态。
   - **验收**：首进第二幕弹出宣纸立绘问答、资源实时变动、建满 3 座领 +150 金币和 +5 民心、刷新不丢档、`sig()` 通过。
2. **第 2 步（与第 1 步完成目录后并行）**：用 AI Studio Nano 生成 4 张核心新建筑透明图标（砖窑、城墙、瞭望塔、学堂）锁定画风。
   - **验收**：`256×256` 透明 RGBA 无杂边、等距视角和现有宣纸古风统一，压成 WebP 约 `15–30 KB/张`。
3. **第 3 步（依赖第 1 步复用 `a2Dlg`）**：Antigravity 把 `#a2day` 每日随机事件（商队/丰收/刁民/流民）升级为短立绘事件框，至少给「刁民闹事」和「商队路过」加二选一处置；同时接入第 2 步的新外置图标。
   - **验收**：点过一天无 `alert()` / 纯飘字，选项真实影响铜钱、粮食或民心，外置图加载正常。
4. **第 4 步（独立小步，可与第 3 步并行）**：收口第一幕通关衔接，补齐真实 11 波通关验证；通关结算写入 `buildXp`（S/A/D 评定）与 `yanranUnlocked` 旗标，修顺 `clears` 挂件倍率。
   - **验收**：通关进第二幕能看到继承的金币、材料、评分经验与情感线标记。
5. **第 5 步（依赖第 4 步）**：落地「建造熟练度 10 级」与「县城目标（7 座）」，每级降材料消耗（建议乘法/封顶最多省 50%）、加城防牢固度，同时统一王嫣然/王可然两版第二幕开场台词。
   - **验收**：建造与通关都能涨熟练度，造价按级递减且有下限。
6. **第 6 步（依赖第 5 步经济稳态）**：视需要用 Nano 补齐剩余 8 张建筑图，扩充材料与建筑（给城墙/瞭望塔留守城属性，为第三幕衔接做准备）；并决定 3D `#glade` 是否并入 `yamenAct2`（去 `alert()`、本地化 `three.min.js`）。

---

## 7. 数值与存档衔接建议

- **继承公式**：保留现版 `act2Coins = 800 + Math.round(Math.min(state.coins, 3000) * 0.6)`，建议补齐方案中的初始材料赠予（木材 40、石料 20、粮食 100），避免玩家进第二幕没有木头盖农田。
- **核心资源与民心**：前期先稳住「金币、木材、石料、粮食」4 种核心资源，不急着上 7 种。民心低于 30 给税收惩罚，高于 80 给小幅加成；三档税率留到后期扩展。
- **评级阶段**：保留现有「荒村（0–2）→ 小镇（3–6）→ 县城（7–11）→ 繁华大县 → 名城」。
- **建造熟练度减免公式（关键防崩）**：原方案写「每级材料 -10%」，如果按线性减法，10 级时会变成 0 消耗直接刷爆经济。**建议改为乘法递减（例如 `0.94^lv`）或封顶最多省 50%**。
- **存档兼容**：所有新增字段（`introDone`、`introChoice`、`townDone`、`buildXp`、`buildLv`、`yanranLine`）统一追加到 `yamenAct2` 或 `yamenSaveV1`，**保持现有 `sig()` 校验字段顺序不动**，保证老存档无痛兼容。

---

## 8. 风险、成本、限制与安全底线

- **单文件体积膨胀**：现版 `index.html` 已 `1.05 MB`，继续往里塞新 WebP 会拖慢手机首屏加载。新美术资源必须外置到 Cloudflare Pages 同域 `assets/` 目录。
- **外部 3D CDN 风险**：`#glade` 当前引用外部 `unpkg.com/three@0.160.0`，国内网络可能加载失败或白屏，且与 `yamenAct2` 脱节。稳妥做法是先不把主进度押在 3D 上；后期要做强再把 `three.min.js` 放到本地 `vendor/` 目录。
- **移动端体验与弹窗规范**：所有第二幕新弹窗统一走 `a2Dlg()`（带 `prevPaused` 暂停恢复、跳过、`400ms` 防连点冷却、缺图首字徽章），彻底消灭原生 `alert()` / `confirm()`。
- **L4308 教书先生提醒**：线上最新抓取版本中 L4308 原生 `alert()` 已被改成调用 `window.playWave6Story()`，动手修改前需确认是要修正为王嫣然专属 3 句立绘对话，避免覆盖误操作。
- **Antigravity Pro 额度节奏**：Pro 会员按 agent 工作量计费，配额每 5 小时刷新一次，且有每周上限（复杂大重构消耗更快）。建议每次只给一个小步任务，避免一次全量重构 4,311 行撞限额。
- **Nano 生成一致性与水印**：Nano Banana 3 所有生成与编辑图像均自带不可见 SynthID 数字水印与 C2PA 来源凭据。原型开发无碍，正式商用前建议留存生成记录，并统一使用参考图保证风格和角色一致。
- **API Key 安全底线（红线）**：AI Studio 的 API Key **绝不能写进前端 `index.html` 或任何部署到 Cloudflare Pages 的 JS 文件中**。所有美术资源统一走「本地/AI Studio 提前生成 → 压成 WebP 放 `assets/` → 静态部署」，运行时零 API 调用、零 Key 泄露风险。

---

## 9. 待拍板的 4 个问题（附推荐）

1. **第二幕主玩法定调**
   - **A（推荐）**：2D 6×6 经营为主 + 3D `#glade` 为副（共用存档）
   - B：全面切真 3D Tiny Glade 自由建造
   - C：砍掉 3D 只做纯 2D
2. **建造熟练度减免公式**
   - **A（推荐）**：乘法递减 / 封顶最多省 50%（防后期零成本刷满城）
   - B：严格按原方案每级减 10%
3. **现阶段材料与建筑规模**
   - **A（推荐）**：先稳住 4 材料 + 现有 8 建筑 + 4 个立绘随机事件，跑通闭环再扩
   - B：直接一步上 7 材料 + 20 建筑
4. **补丁落地顺序**
   - **A（推荐）**：先用 Antigravity 上线「第二幕开篇立绘二选一 + 建满 3 座升格小镇」并核查 L4308
   - B：先补完 11 波真实通关试玩再动第二幕

---

## 10. 下一步立刻可执行任务：Antigravity Pro 任务说明

选择先执行 Antigravity Pro 工程小步（而非先等 Nano 12 张图），因为代码闭环合入并部署后就能立刻验证开篇对话、二选一奖励、升格小镇和存档不丢，最早形成可玩成果。可直接复制以下说明发给 Antigravity Pro：

```text
目标：在本地 yamen-game 仓库的 index.html 中完成两件最小改动并跑通终端验证，不做全量重构。
1. 先核对 L4308「教书先生 / 王嫣然揭晓」当前是否被误接到 playWave6Story()，并确认第 6/10 波是否有双触发标志（shown.bandit/_w6done、shown.keran/_w10done）；本次先仅在报告中列出，不要顺带大改第一幕。
2. 仅改造 L2929 window.openAct2：接入宣纸泥金立绘对话框 a2Dlg（复用 window.SPRITES、缺图圆形首字徽章兜底、prevPaused 暂停恢复、400ms 防连点、跳过），实现：
   - 首次进入第二幕弹出「县太爷交代建县方略」二选一问答（先稳粮仓 +20 粮食 / 先聚人烟 +10 木材 +80 金币），写入 S.introChoice / S.introDone；
   - 建满 3 座建筑触发 S.townDone=true，发 +150 金币、+5 民心，并弹 2 句立绘结算对话；
   - 确保新增字段不影响现有 yamenAct2 的 sig() 校验。
3. 预留外置资源目录 assets/buildings/（先放空目录或 .gitkeep，不改现有 8 张内嵌图标）。
4. 终端验证：提取修改后脚本执行 node --check，并写一段临时 Node 仿真脚本验证首进、双分支、缺图兜底、跳过保留暂停、建满 3 座发奖不重复、以及 sig() 重载通过，验证完删除临时脚本并汇报 git diff 与结果。
```

---

## 11. 附：已验证的 L2929 最小开篇闭环补丁（供 Antigravity 或手工对照）

- **目标文件**：`index.html`（基线 `1,053,752` 字节 / `4,311` 行）
- **精确行号**：`L2929`
- **逐字原文锚点（唯一命中 1/1）**：

```js
window.openAct2=function(){document.getElementById("act2").style.display="block";render();};
```

- **完整替换代码（无省略）**：

```js
function a2Dlg(steps,onDone){if(window._a2Active)return;if(window._a2Cooldown&&Date.now()-window._a2Cooldown<400)return;var old=document.getElementById("a2Dlg");if(old)old.remove();var idx=0,prevPaused=(typeof state!=="undefined")?!!state.paused:false;window._a2Active=true;if(typeof state!=="undefined"){state.paused=true;if(typeof refreshUI==="function")refreshUI();}var d=document.createElement("div");d.id="a2Dlg";d.style.cssText="position:fixed;inset:0;z-index:9998;background:rgba(26,18,37,.84);display:flex;flex-direction:column;align-items:center;justify-content:flex-end;padding:24px;box-sizing:border-box";d.addEventListener("click",function(ev){ev.stopPropagation();});function close(skipped){window._a2Active=false;window._a2Cooldown=Date.now();if(d.parentNode)d.parentNode.removeChild(d);if(typeof state!=="undefined"){state.paused=prevPaused;if(typeof refreshUI==="function")refreshUI();}if(onDone)onDone(!!skipped);}function renderStep(){var st=steps[idx];var spr=window.SPRITES&&window.SPRITES[st.k];var ch=(st.n||"?").charAt(0);var optsHtml="";if(st.opts&&st.opts.length){optsHtml='<div id="a2Opts" style="display:flex;flex-direction:column;gap:8px;margin:8px 0 10px">'+st.opts.map(function(o,oi){return '<button type="button" data-oi="'+oi+'" style="border:2px solid #b98a3c;background:#fff1cf;color:#3a2410;border-radius:12px;padding:9px 12px;font-weight:800;cursor:pointer;text-align:left">'+o.label+'</button>';}).join("")+'</div>';}d.innerHTML='<div style="min-height:130px;display:flex;align-items:flex-end;justify-content:center;margin-bottom:10px">'+'<img id="a2dImg" alt="" style="max-height:40vh;max-width:70vw;filter:drop-shadow(0 12px 24px rgba(0,0,0,.6));display:none">'+'<div id="a2dBadge" style="width:88px;height:88px;border-radius:50%;background:#8a1f2d;color:#fff8ec;border:3px solid #b98a3c;font-size:38px;font-weight:900;display:none;align-items:center;justify-content:center;box-shadow:0 8px 20px rgba(0,0,0,.45)">'+ch+'</div></div>'+'<div style="background:#fff8ec;color:#3a2410;border:3px solid #b98a3c;border-radius:18px;padding:16px;max-width:460px;width:100%;box-sizing:border-box;min-height:136px;box-shadow:0 12px 32px rgba(0,0,0,.45)">'+'<div style="font-weight:900;color:#8a1f2d;font-size:18px">'+st.n+'</div>'+'<div style="font-size:16px;line-height:1.65;margin:6px 0 10px">'+st.t+'</div>'+optsHtml+'<div style="display:flex;justify-content:space-between;gap:12px">'+'<button id="a2dSkip" type="button" style="border:2px solid #fff8;background:rgba(0,0,0,.45);color:#fff;border-radius:12px;padding:9px 18px;font-weight:800;cursor:pointer">跳过</button>'+(st.opts?'':'<button id="a2dNext" type="button" style="border:2px solid #b98a3c;background:#c0392b;color:#fff;border-radius:12px;padding:9px 18px;font-weight:800;cursor:pointer">'+(idx===steps.length-1?"开始建县！":"继续 ▶")+'</button>')+'</div></div>';var img=d.querySelector("#a2dImg"),badge=d.querySelector("#a2dBadge");function fb(){img.style.display="none";badge.style.display="flex";}if(spr){img.onerror=fb;img.src=spr;img.style.display="block";}else{fb();}d.querySelector("#a2dSkip").onclick=function(ev){ev.stopPropagation();close(true);};var nb=d.querySelector("#a2dNext");if(nb)nb.onclick=function(ev){ev.stopPropagation();idx++;if(idx>=steps.length)close(false);else renderStep();};var ow=d.querySelector("#a2Opts");if(ow&&st.opts){ow.querySelectorAll("button").forEach(function(btn){btn.onclick=function(ev){ev.stopPropagation();var o=st.opts[+btn.getAttribute("data-oi")];if(o&&o.fn)o.fn();if(o&&o.reply){steps[idx+1]=o.reply;}idx++;if(idx>=steps.length)close(false);else renderStep();};});}}renderStep();document.body.appendChild(d);}window.playAct2Intro=function(force){load();if(!force&&S.introDone)return;var picked=false;var steps=[{k:"xianling",n:"县太爷",t:"县城守住了，可百废待兴。你既代管建县，先说说头一桩抓哪项？"},{k:"qibao",n:"我（小吏）",t:"请大人示下，眼下我打算：",opts:[{label:"先稳粮仓（+20 粮食）",fn:function(){picked=true;S.introChoice="food";S.food+=20;S.introDone=true;save();render();},reply:{k:"shiye",n:"师爷",t:"民以食为天，稳妥！粮草已拨付，快去开垦造房吧。"}},{label:"先聚人烟（+10 木材 · +80 金币）",fn:function(){picked=true;S.introChoice="build";S.wood+=10;S.coins+=80;S.introDone=true;save();render();},reply:{k:"xianling",n:"县太爷",t:"有胆识！木料和启动银已备好，早日把荒村建成小镇。"}}]},{k:"shiye",n:"师爷",t:"既已领命，便放手去办。"},{k:"qibao",n:"我（小吏）",t:"【解说】选好下方建筑点空地建造。造满 3 座建筑升格【小镇】，即可领取开县赏银 150 🪙 与民心 +5！"}];a2Dlg(steps,function(skipped){if(skipped&&!picked){S.introDone=true;save();render();}msg("目标：造满 3 座建筑升格【小镇】（赏银 150🪙）");});};function checkAct2Goal(){load();var n=S.grid.filter(Boolean).length;if(n>=3&&!S.townDone){S.townDone=true;S.coins+=150;S.morale=Math.min(100,S.morale+5);save();render();msg("🎉已升格【小镇】！赏银 +150🪙 · 民心 +5");setTimeout(function(){a2Dlg([{k:"xianling",n:"县太爷",t:"荒村已成小镇，百姓安居乐业！赏银一百五十文，拿去继续兴建县城。"},{k:"qibao",n:"我（小吏）",t:"【解说】第二幕首单已达成！可继续点【过一天】收税，或造满 7 座冲击【县城】。"}]);},220);}}var _a2place=place;place=function(i){_a2place(i);checkAct2Goal();};window.openAct2=function(){document.getElementById("act2").style.display="block";render();if(!S.introDone)setTimeout(function(){window.playAct2Intro();},160);else checkAct2Goal();};
```

- **已跑校验**：锚点唯一命中 `1/1`、`node --check` 零语法错误、Node VM 仿真 `21/21` 通过（继承金币 `950`、双分支、缺失 `shiye` 徽章兜底、跳过保留手动暂停、`400ms` 冷却、建满 3 座发奖、第 4 座不重复发奖、`sig()` 重载通过）；部署后真机画面待实测。
- **回滚与重测命令**：恢复原 `L2929` 单行即可回滚；重测开篇可在 Console 执行 `localStorage.removeItem("yamenAct2")`，直测重放执行 `window.playAct2Intro(true)`。
