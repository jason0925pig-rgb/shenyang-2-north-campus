# 霜线 · 雪夜回声续开发交接

这是一份给下一位开发 Agent 的执行指示。读取后直接在现有 Windows 工作区继续改代码、打包并验证。目标是在原校园地图上完成可完整试玩的第一人称丧尸生存模式，把目前的 WebGL 破坏检查点推进到用户确认的 WebGPU 版本。

## 1. 开工位置和授权

- 工作区是 **E:\AAA__Github_Project\No2HighSchool**，Shell 是 PowerShell。当前功能分支为 **codex/rimefall**，原始基线提交为 **0e7b62f**。Git 远端是 [原校园漫游仓库](https://github.com/Ziming-0531/shenyang-2-north-campus)。
- **直接从当前工作树继续。** 分支上有大量未提交修改和未跟踪文件，它们包含整个丧尸模式及最新破坏检查点。不要从远端重拉一份替代它，不要切回干净基线、清理未跟踪文件、覆盖同学的改动或恢复被否决的「极光街机」。单看 git log 或远端看不到当前功能。
- 不擅自提交、推送、开 PR 或发布，不启用付费工具、模型或额外额度。用户已明确批准下面的开发范围。阈值、参数、模块命名等可逆工程选择自行处理。重大范围变化先问用户。额度不足时先留一个能启动的检查点，记录做到哪一步。
- 用户要你动手做，最后把可玩的入口和验收结论交给他。用户之前选择文字沟通，进度和交付用中文。若你是在没有本地工具的网页聊天里，请先说明需要在能访问这个本地目录的编码 Agent 中打开同一工作区。
- 已确认的[计划原文](https://chatgpt.com/space/page_89c32d8b05ec81919a6bbcd49172a4ef)仅供核对。它的「当前状态」写于开工前，下面的检查点更新于其后。

## 2. 用户已经确认的成品

### 模式和地图

两个独立入口。左侧原校园漫游继续用原地图与原功能，保留步行、航拍、地图、教室和离线入口。右侧「霜线」在**同一张现有校园地图**上开打，保留原建筑外观和雪景。完好的教学楼保持原样，破坏处呈不规则碎片。只在生存模式给八组教学楼布景加破坏，原漫游看不到战斗或损坏。开局不放木架、木箱、冰板和对应碰撞，也不加任务引导。

保留现有六波战斗、受伤、补给、失败、重开和继续生存。六波设计总计 54 只丧尸。保持 WASD、鼠标视角、Shift 冲刺、C 滑铲、R 检视、F 换弹、Q 切回上一件、滚轮切换、Esc 或 P 暂停。暂停、失焦、鼠标锁定丢失要清理主动输入。开轮盘时能选装备并避免误开火。原模式的按键和入口独立保留。

### 八件装备

| 槽位 | 装备 | 预期游戏表现 |
| --- | --- | --- |
| 1 | 木柄重锤 | 近战，能打掉游戏墙面小块 |
| 2 | 反曲弓 | 蓄力、松开发射、普通命中，取消冰冻 |
| 3 | 手枪 | 按下点射，碎玻璃和弹痕，保留弹匣、换弹和检视 |
| 4 | 冲锋枪 | 可连发，碎玻璃和弹痕，保留弹匣、换弹和检视 |
| 5 | 巴祖卡 | 普通游戏火箭弹，模型、尾焰、烟迹、爆闪和扬尘。无冰霜效果 |
| 6 | 激光切割器 | 持续切割虚拟布景，给出可读的命中与切割反馈 |
| 7 | 延时爆破器 | 虚构游戏道具，有延时反馈和范围破坏 |
| 8 | 可抛掷破拆球 | 明显重量感，抛出后撞击布景 |
 
保留 2–5 号位右键瞄准，激光目前也有瞄准姿态。Tab 轮盘覆盖八件，按住打开，移动鼠标或按编号选中，松开切换。美术按写实材质、持握、惯性与声音来做，各工具用本项目的模型和素材。辅助功能只选了轮盘，车辆、自由飞行和慢动作不在本轮。

### 用户最在意的破坏

1. 命中先打出局部缺口，小碎块和玻璃散开，未被波及的区域保留。带窗或带外饰的墙片可以成块翻落。
2. 用虚构的游戏小块及其连接关系判定连锁。已经断开的块就算玩家停手也能脱落。碎片应真实参与游戏刚体碰撞，能落地、堆出来、逐渐停稳。
3. 每组独立记分。**直接打碎的小块每块记 1，连锁脱落每块记 0.5。** 直接打碎 10 块和连带脱落 20 块合计 20 点。同一块身份只计一次。
4. 达到该组阈值时，剩余部分分批进入同一套物理流程。保留已经开过的洞和地上残骸。触发只发生一次，不能反复给同一块生成刚体。阈值以试玩手感为准。
5. 破口实际改变玩家碰撞和丧尸寻路。重开清掉弹痕、碎片、计分、队列和用掉的道具，恢复原始外观与阻挡。破坏规则基于游戏块状态，美术渲染服务于手感。

用户之前不满意的是旧版整楼按计时器沉入地面、碎片过少，以及明显冰霜效果。别再用楼体平移缩放或隐藏网格来替代可见的大块翻落。虚构的小型布景可以用于单独验证破坏规则，最终回到现有校园地图。

## 3. 交接时点的实机状态

已确认根目录 [index.html](../index.html) 已重新打包，与源码一致。可双击，从右侧进入当前 WebGL 检查点。离线包约 2.98 MB。交接前运行了 node build.mjs --check、git diff --check 和 16 项 Node 单元测试，都通过。没有在交接过程中改动游戏功能。

- 已接入八件装备、Tab 轮盘、普通火箭弹、无冻弓、开局道具移除，以及八组建筑的局部破坏、连锁与累计队列。装备中 6–8 目前为可用的初版，模型、动作、命中和手感还需逐件验收。
- 上一轮 Windows Chrome 临时预览确认能从真实入口进入生存模式，武器轮盘可切到巴祖卡。一次针对游戏立面的火箭命中观察到 15 块破坏、15 点累计，Cannon 产生接触，重开清零。这个用例验证了直接命中与复位，未证明折半分支、阈值整组倒塌、八组全部可正常穿行或最新六波通关。
- 浏览器本机曾返回可用的 WebGPU adapter。应用目前没有初始化 WebGPU renderer，也没有接入 GPU 刚体求解。设备能返回 adapter 不等于已完成游戏迁移。先实测 device、绘制与求解，再报告通过。
- [旧版开发记录](rimefall.md)含原漫游功能和历史浏览器数据。里面不少条目仍描述冰板、货箱、冰霜弹和旧倒塌实现。引用历史数据时标明版本，当前性能与兼容性重新测量后再更新文档。

## 4. 先读这些文件

| 文件 | 接续时要关注的职责 |
| --- | --- |
| [src/index.html](../src/index.html) | 源入口。原漫游与生存模式、经典脚本顺序、暂停和 Tab UI |
| [build.mjs](../build.mjs) | 把经典脚本、样式和素材内嵌成根目录单文件。校验脚本顺序、语法和外部引用。改源码后重新生成根入口 |
| [src/campus.js](../src/campus.js) | 共享校园生成。startCampus(mode) 在生存模式将场景、相机、渲染接口、静态碰撞和楼组清单交给 Session。beginStage/endStage 收集布景批次与碰撞索引。保留原始模式对 GLSL、反射和地图截图的使用 |
| [src/rime/main.js](../src/rime/main.js) | Rime.Session 管理模式进退、输入、攻击、轮盘、重开、相机和更新顺序。gear、horde、rockets、debris、fx 汇合于此 |
| [src/rime/level.js](../src/rime/level.js) | 生存地图范围、校园原障碍、河岸与桥面。开局道具已移除 |
| [src/rime/building.js](../src/rime/building.js) | Building 的原网格捕获、窗饰归组、游戏块连接、局部件碰撞、折半进度、待释放队列与重置。当前直击 +1、连锁 +0.5、阈值约为组内块数的 31%，这些仍需验收 |
| [src/rime/debris.js](../src/rime/debris.js) | 当前维护 cannon-es 世界、碎石、墙块和落地效果。步长 1/60，活动目标上限 60，近期残骸有保留策略。后续在这个边界接 GPU 求解 |
| [src/rime/ordnance.js](../src/rime/ordnance.js) | 生存中实际使用的普通火箭、激光、延时爆破器、破拆球、射线命中、弹痕与烟尘。历史 frost.js 存在于目录但未被 src/index.html 加载 |
| [src/rime/gear.js](../src/rime/gear.js)、[firearms.js](../src/rime/firearms.js)、[tools.js](../src/rime/tools.js) | 装备状态与右键姿态，各类持握、动作、开火和换弹。新增模型走本项目的 art.js 和手套系统 |
| [src/rime/motion.js](../src/rime/motion.js)、[horde.js](../src/rime/horde.js) | 玩家碰撞、滑铲、净空，丧尸绕路。碰撞布局改变时要看 Space.revision 与导航缓存刷新 |
| [tests/browser.mjs](../tests/browser.mjs) | 从 Windows 浏览器真实入口做测试。允许脚本抓取实例及设置限定的测试姿态，生产包无需挂测试入口 |
| [tests/motion.test.mjs](../tests/motion.test.mjs)、[tests/gear.test.mjs](../tests/gear.test.mjs) | Node 下的移动、滑铲、装备与输入回归。迁移完应继续通过 |

八组内部标识为 main、west、west-annex、east、east-annex、east-hall、east-court、classrooms。逐组检查绑定的渲染批次和碰撞，注意对应校区范围及内部教室。避免把真实建筑资料、真实承重信息、真实武器威力或真实攻击参数引入游戏资产。

## 5. 开源路线和约束

### 建议用的库

| 库 | 用途和版本起点 |
| --- | --- |
| [Three.js](https://github.com/mrdoob/three.js) | 保留原漫游的 r160，生存侧使用兼容 three-avbd 的新版，优先试 npm 包 three@0.186.0 和 three/webgpu 入口。以所选版本的包导出、peerDependencies 与本机测试为准 |
| [three-avbd](https://github.com/sbobyn/three-avbd) | 生存模式的 WebGPU 刚体求解器，优先试 three-avbd@0.2.1。先看该版本 node_modules 内的 world.d.ts、mesh.d.ts 和示例。优先公共 World、BodyMesh 等 API，只有确需 shader 或存储缓冲直连时再用 three-avbd/advanced |
| [three-voxel-destruction](https://github.com/sbobyn/three-voxel-destruction) | 参考项目，代码 [MIT](https://github.com/sbobyn/three-voxel-destruction/blob/main/LICENSE)。优先读 [structure.ts](https://github.com/sbobyn/three-voxel-destruction/blob/main/src/structure.ts)、[destruction.ts](https://github.com/sbobyn/three-voxel-destruction/blob/main/src/destruction.ts)、[physics.ts](https://github.com/sbobyn/three-voxel-destruction/blob/main/src/physics.ts) 与 [package.json](https://github.com/sbobyn/three-voxel-destruction/blob/main/package.json)。借鉴区分直接与连锁事件、连通块分组、局部更新和 GPU 读取方式。累计折半整组倒塌是本项目的规则 |
| [cannon-es 0.20.0](https://github.com/pmndrs/cannon-es) | 当前 CPU 检查点的物理。迁移中保留为验证参考和可运行退路。对比同一输入下的碰撞、休眠和复位，完成 GPU 验收后再决定是否从发布包移除 |
| [esbuild](https://esbuild.github.io/) | 将经过验证的 WebGPU 运行时代码打包为本地经典 IIFE，建议以本机已有 0.25.12 起步。把打包入口、精确版本、许可证和复现方法记录下来 |
| [playwright-core](https://playwright.dev/docs/intro) | 测试用，优先调用本机已安装的 Chrome / Edge。当前可用版本 1.57.0，游戏运行时无需它 |

这几项依赖之前装过在 %TEMP%\rimefall-59ee74b7e5\node_modules，包含 three、three-avbd、cannon-es、esbuild 和 playwright-core。该目录只是本机缓存，仓库并不依赖它的固定路径。先查询现有版本和所在路径，需要安装时可用独立的 TEMP 目录，加 --prefix、--ignore-scripts、--no-audit、--no-fund。不要把 node_modules 进工作树。

保留 MIT 声明、版权和引入文件来源，记录上游 commit 或 npm 精确版本。参考项目使用的第三方贴图、天空、云层和地球图像各自有不同来源，应分别核查。当前方案优先复用校园原素材、现有手套和本地合成音效。参考源码用于实现本项目设计。Aftershock 是效果参考，公开页面提供试玩并说明克隆需要构建权限，未找到允许本地移植的公开许可证。无需提取它的客户端内容。[Aftershock 公共页面](https://www.spawn.co/@mattshumer/aftershock)

## 6. 建议实施顺序

### 第一段 · 先解决 WebGPU 能走通的问题

1. 在仓库外或独立开发入口做最小测试。用本机浏览器在 localhost 和最终 file 双击环境分别检查 WebGPU adapter、device、实际渲染和一对相撞刚体。检查真实后端，WebGPURenderer 在某些条件下会落到 WebGL 2，renderer 类名并不能证明正在使用 WebGPU。用本机正常浏览器配置验证。如果测试必须加 flags，把 flags 和对应限制列入结果。可使用临时 localhost 来定位模块或安全上下文问题，最终仍要验证用户双击的路径。[WebGPURenderer 文档](https://threejs.org/docs/pages/WebGPURenderer.html)
2. **把 Three.js 版本隔离在模式入口。** src/campus.js 与 src/rime 脚本目前通过全局 THREE 使用 r160。优先重构很窄的 scene/renderer 工厂或为生存代码加作用域注入新版 THREE，避免整个页面覆盖 window.THREE。不要直接将 r160 的 Scene、Geometry、RenderTarget、材质或骨骼传给新版 renderer 并假定兼容。用相同地图参数在正确的 Three 版本下生成对象，原漫游继续走 r160。
3. 当前校园涉及 GLSL ShaderMaterial、onBeforeCompile、WebGLRenderTarget、镜像通道和同步读像素。先列出两条模式路径实际触发的材质与渲染调用。生存侧优先替换必要的天空、地表、雪、玻璃和第一人称覆盖绘制，采用 WebGPU 支持的标准材质或 TSL。用进入场景后的截图对照地上前进、靠墙玻璃、室内门厅和武器检视。逐项处理投影、材质色彩空间、深度清理、雾、阴影和窗口尺寸变化。原漫游地图截图与反射不应因为生存迁移坏掉。
4. GPU 初始化异步，进入和返回菜单要能正确处理失败、重复进入、设备丢失及迟到回调。将释放 device 相关资源、鼠标锁定、RAF、监听器、暂存碎片与物理世界落在明确的模式生命周期。硬件不可用时给清楚的错误提示并可返回原菜单。保留已验证的 CPU 检查点直到替代版本可用。
5. 对离线构建继续使用本地打包，搞清楚 three-avbd 是否带独立模块、WGSL 资源或 Worker，验证是否需特殊内嵌。确保目标单文件仍可用，不依赖 CDN 或开发服务器。包有 JS 加载前置条件时通过打包解决，在完成前如实标为阻塞。更新 build.mjs 前保留好上一份能启动的根目录制品。

### 第二段 · GPU 物理接入与破坏正确性

1. 先在一小段游戏布景上接通 Building 队列到碎片世界。让提交物理后的墙片确实由同步到的刚体变换驱动。先做地面、阵列墙块、碎块相撞、平滑翻滚、静置和重开。原项目坐标 Y 向上，参考项目场景多处使用不同方向。用小用例验证重力、坐标和姿态转换，再放大地图。
2. 先拿最少的状态验证半分机制。给小块稳定身份，检查完整、等待释放、已经释放与已静置的状态。直接命中与连锁分开统计。达到阈值只入队一次剩余块。当 API 成功接收刚体才把块标为已释放。超出容量先留在队列，保持视觉和通行碰撞一致。
3. 当前 Building.createLinks 使用游戏块包围盒邻接，并从根块做遍历。进一步调优时重点检查误连、离群装饰、一次命中掉太多以及扫描耗时。参考开源项目对游戏块连通性做局部更新。大墙片可用小数量组合刚体代理并保留原表面，碎玻璃和尘烟可以由少量刚体配合视觉粒子表现。
4. 对照现有 debris.js 的同步位置。试用三方库公共状态读取、碰撞回调与挂接可渲染体，每帧避免逐块 GPU 读回。对角色碰撞需要的缓冲数据可分批读取或使用 CPU 代理。不要假定 GPU solver 自带休眠、帧步或默认容量适合本场景，先看 pinned API 的行为，再写面向场景的调度。测量最大活动碎片数、帧时间、GPU 读回开销及恢复次数。
5. 视觉上以带窗墙片翻落、真实地面接触、堆积、已落残骸持续存在为第一批成果。独立验证残骸阻挡和相邻丧尸改走新缺口。轮到沉睡或回收时检查世界对象、渲染对象和导航碰撞之间没有孤岛。重开后物理表、批次矩阵、窗户、弹痕、碰撞索引、玩家状态和实体池一致复原。

### 第三段 · 补齐玩家感受和全场景测试

1. 把验证过的破坏边界接到八个现有组。逐组核对窗、招牌、屋顶、门厅对象的跟随与碰撞。测试从外面打玻璃、残骸旁通过、进入室内、不同角度连击、贴墙发射、重开两次。整体倒塌过程中能看到大块参与物理，其他没达阈值的组保留。
2. 八件装备逐件过键鼠输入、停火、检视、瞄准、轮盘和反馈。检查持续激光开关与命中、延时道具在碰到墙或地面后有读得懂的反馈、破拆球体现惯性，火箭飞行与落点有烟迹和爆闪。所有效果只使用游戏参数。手枪和冲锋枪检查弹痕方向与玻璃，普通墙不因它们累积整组倒塌点。
3. 检查弹痕贴面、穿模和可见但射线不命中的区域。当前走路的近似碰撞和武器射线不同，普通地面物体可能存在视觉与射线范围不一致。优先把武器命中和渲染表面重新对应；不要为修它去改原漫游的碰撞。
4. 连续六波、胜负、继续第七波、重开、回菜单，再进入原漫游。体验中避免首轮转身卡顿，各武器首次使用和楼块第一次求解也要纳入实测。在能正常玩的头几分钟里调倒塌阈值和体感。

## 7. 命令和验收

从项目根目录执行。开工只读检查，修改后使用相同命令核对结果。Windows 的 git diff --check 可能受历史混合行尾影响，遇到时只改本轮新增或修改的行，避免整份 campus.js 行尾重写。

~~~powershell
git status --short --branch
git diff --check
node build.mjs --check
node --test tests/motion.test.mjs tests/gear.test.mjs
~~~

源码确认后生成单文件，随后用浏览器测生成的文件。测试依赖仅作用于开发过程。若已有 Playwright，可把 NODE_PATH 指向现成的 node_modules。默认测试 root index.html，也可用 GAME_URL 指向本机临时预览。

~~~powershell
node build.mjs
node build.mjs --check
$rimeTestDeps = Join-Path $env:TEMP 'rime-tests'
npm.cmd install --prefix $rimeTestDeps --ignore-scripts --no-audit --no-fund playwright-core@1.57.0
$env:NODE_PATH = Join-Path $rimeTestDeps 'node_modules'
node tests/browser.mjs
node tests/browser.mjs --edge
node tests/browser.mjs --realtime
~~~

更新现有浏览器断言，使它们适配新 Session、GPU 初始化与刚体池。原实时六波路径有实际画面和正常计时。默认加速试验可用于查波次逻辑，不能用其 FPS 代替实机。浏览器回归需要更多时间，比 npm 构建成功多检查下列事项。

- 双击根目录入口可打开。Chrome 和 Edge 均从菜单进入。WebGPU backend 与求解实际初始化成功，控制台无未处理错误，离线路径无外网请求。设备不支持时能返回，并能再次打开原漫游。
- 两种模式离开和再进入正常。原漫游验证航拍、地图、进入教室和返回。生存无开局道具或幽灵碰撞，WASD 与滑铲正常，暂停及失焦能清理输入。
- 生存八件装备、Tab 轮盘、远程瞄准、普通火箭和取消冻结均能实际使用。手枪和冲锋枪的弹痕和碎玻璃可见。
- 一个明确的计分回归覆盖 10 个直接块、20 个连锁块累计 20 点，以及同一块不重复计。覆盖低于阈值、刚好到达阈值与超过阈值，整组仅触发一次。未达阈值的另一组保持完整。
- 八组教学布景都可命中，局部缺口、脱落、刚体接触、通行、堆积、休眠或回收和重开复原能观察。测试一次多处连续破坏，记录中位、P95、最大帧间隔、超过 50ms 的帧数，同时记录设备、浏览器版本、分辨率、活动刚体峰值、静置数量与采样长度。
- 至少跑一次实时六波并验证第七波、失败重开和主菜单。还未测试的设备、移动端或 XR 直接列为未验证。

## 8. 交付方式

最后给用户根目录离线入口、当前分支、按键、依赖与许可、更新的文件清单、Windows 浏览器测试结果和三处值得试玩的内容。要能区分「代码已在源码里」「单元测试通过」「真实浏览器实际通过」与「待验收」。如果卡在 WebGPU 迁移，保住能运行的 CPU 包，留下具体错误、哪些步骤已经验证、缺哪个环节以及下一步能从哪个文件继续。禁止把 CPU 回退或临时无头脚本通过写成 WebGPU 实机通过。

接手后先汇报你读到的实时 git 状态和最先验证的任务，然后直接完成最小可运行的 WebGPU 路径。用户说「继续」时，沿本文件的实施与验收继续。
