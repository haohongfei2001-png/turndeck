# Turndeck 12 任务中心

[开发中心](DEVELOPMENT_CENTER.md) · [开发规范](DEVELOPMENT_CENTER.md#开发规范) · [完工标准](DEVELOPMENT_CENTER.md#产品完工标准) · [当前基线](#当前基线)

<a name="all-versions"></a>
## 当前任务

**12 版的首要阻断项是打开分栏跳闪、切题失准和实际读写中断。** 按[产品定义](DEVELOPMENT_CENTER.md#产品定义)定位影响，按[共因](ISSUE_CENTER.md#问题归类)在下表选择原任务。

| 牵头任务 | 哪一处负责判断 | 改动时验证什么 |
| --- | --- | --- |
| 网页与动作归属 · TD-001、TD-010、TD-022、TD-023 | 网页、弹窗、提交共用[适配入口](src/adapter.ts)。网页变化只触发[事实核实](DEVELOPMENT_CENTER.md#网页适配)。 | 身份、受众、访问权与问答可独立确认时，首次进入即使缺编辑器也能选读、查找和复制。控件冲突、失效或改用途只限依赖动作。执行前复核，生成迹象不授权停止。 |
| 提交与回执 · TD-003、TD-013、TD-014、TD-021、TD-024 | [页面](src/content.ts)核实会话与末轮，[编辑器](src/composer.ts)按快照交付一次。原问的送达、生成结束和执行结果分别判断。 | 回车与箭头核对实收和次数。关甲页、乙页补历史、追加丙或换分支后仍按原问查回执。迟到或重复不清续写，未知不重发。 |
| 编辑与材料 · TD-005、TD-008、TD-015、TD-019、TD-025 | [逐稿](src/drafts.ts)管理正文、选区、撤销和编辑目标。[材料](src/materials.ts)核实引文来源、文件顺序和原图。 | 选词、混贴、听写和上传中切稿。重建或缩放后看第一键。甲稿迟到不改乙稿。 |
| 问答与读点 · TD-004、TD-017、TD-018、TD-020 | [网页](src/transcript.ts)与[本机](src/archive.ts)并行供给同一列表、选题、查找和[读点](src/reading.ts)。网页核实分支、版本、权限与操作。 | 链接、重挂、重新生成与改选交错，验原句、内层位置、复制和打印。调宽只改已核实正文外层，对照[原生内容](DESIGN_CENTER.md#内容保真)中的代码、公式、图片、表格、引用、预览和菜单显示及操作。 |
| 本机数据与退出 · TD-002、TD-011、TD-012 | [会话存储](extension/session.js)、[问答库](extension/history.js)与[设置](extension/options.js)共用保存资格。按稳定稿件标识绑定正文、材料与状态。 | 验换号、开关、清除、配额、休眠、停用及旧页写回。重开只取实质稿，含纯材料、引文、待补或待核，空框数量和顺序不恢复。无稿给一空框。格式改变另验跳版、中断和回退。 |
| <a name="td-007"></a>界面与性能 · TD-006、TD-009、TD-007 | [界面](src/theme.ts)只呈现相关变化，保持文字、焦点、工具和反馈位置。 | 两种实屏按[视觉精度与空间](AESTHETIC_CENTER.md#视觉精度与空间)对照明暗、一至四稿、拖宽、换行、补载与升级，查整窗、过渡帧和可读行数。按[交互预算](PERFORMANCE_CENTER.md#速度与稳定性)查手势、最慢样本、存储与整页开销。 |

### 日用品质复验

先用一次打开、连续点题、滚动、写稿、返回原生的正常任务检查模式和焦点不跳变、目标准确、无额外操作。再沿首次安装、只用原生、单稿问答、多稿交替、长文选读、跨页接续、故障恢复、停用卸载，用[同一段读写](PERFORMANCE_CENTER.md#产品价值怎么验证)对照原生、未开、默认单稿与多项合用，验[步数](DESIGN_CENTER.md#日常操作步数)、打断与补救。安装至退出验[原生共存](DESIGN_CENTER.md#打印复制与退出)和[资源增量](PERFORMANCE_CENTER.md#资源增量)，含权限、网络、能耗、带大库升级与连续 8 小时。

经同意复用[首次使用](PERFORMANCE_CENTER.md#首次使用)与[真实任务](PERFORMANCE_CENTER.md#实际生产力)，按[证据范围](ISSUE_CENTER.md#日用品质证据)核对舒适度、正确性、耗时、操作、滚动、误判、失败与求助。

### 问答加载与保存

TD-007 对三档留存逐一核对网页供给、补页出错后的恢复、中段接续与骤停。沿用[原始反例](ISSUE_CENTER.md#问答加载与本机保存)，结论看[同包结果](#当前基线)。

- [I157](ISSUE_CENTER.md#td-i157) 用相同手势对照内容已齐与分批供给。保留[四次滚动](tests/history-edge.cjs)及[完整压力](tests/history-burst.cjs)。对齐实际位移、指针下题目、命中、首个可读版本和下一键。补页不推走目标，改选不被迟到定位覆盖。核对按下、松开和点击为同一有效按钮，冲突时不补选，不用事件数替代实际结果。
- [连续阅读](PERFORMANCE_CENTER.md#无等待阅读验收)沿同一轨迹验无副本、[本机直读](DESIGN_CENTER.md#连续加载与本机问答)、缺段与慢盘。无读点起步、重开、快翻、点远题、反向、末轮生成、卸载重挂、续写再重开，查顺序、缺口、首问与草稿。按 [I89](ISSUE_CENTER.md#td-i89)、[I94](ISSUE_CENTER.md#td-i94) 对照同版接替，再验换版、换分支、删除与旧页回写。覆盖[万轮与百万轮](PERFORMANCE_CENTER.md#罕见停顿与历史规模)。
- [分批计时](tests/history-timing.cjs)仅供对照。[固定输入](tests/history-pace.cjs)串联[切题](tests/performance.cjs)、[阅读](tests/workflow.cjs)和[同屏对照](AESTHETIC_CENTER.md#同屏对照)。原生、已装未开和分栏交错测到正确正文可读，分列新旧内容、两倍余量、五倍恢复、罕见停顿和整段成功率，按[门槛与目标](PERFORMANCE_CENTER.md#完工门槛与卓越目标)给差距。

### 网页变化与日用中断

按[适配范围](DEVELOPMENT_CENTER.md#裁决与设计裁量)改变网页、灰度、窗口、[输入设备](PERFORMANCE_CENTER.md#速度与稳定性)和负载，再恢复。核对身份、原句、稿件、下一键和交付次数。布局、层级、语言或名称变化按 [I114](ISSUE_CENTER.md#td-i114)、[I115](ISSUE_CENTER.md#td-i115) 区分配置未变、已变、待核，保留[无关读写](DESIGN_CENTER.md#局部故障与恢复)。

[八组反例](ISSUE_CENTER.md#网页变化与日用中断)复用[宿主变化](tests/host.cjs)、[跨页解锁](tests/next-input.cjs)和[登录复验](ISSUE_CENTER.md#登录网页兼容性复验)。危险冲突仅在隔离环境制造。实屏、输入法和现场行为依原授权补证。

### 草稿、阅读与设置

沿[连续操作](tests/daily.cjs)验逐稿输入与卡片。每次进入对话只尝试自动分栏一次，原页主动阅读、滚动、选字或输入后不再补开。临时重建可接续，只有明确选择才改偏好。

- [草稿上限](DESIGN_CENTER.md#草稿上限与新建)沿[首次进入](tests/browser.cjs)、[布局](tests/layout.cjs)验四档、空框本页占位、新建不复用、满额隐藏、降限保稿。[引用](tests/quotes.cjs)验当前稿与原稿重选，核对[首字](tests/composition.cjs)和[送达后空框](tests/shell.cjs)。
- [续写](tests/continuation.cjs)与[焦点](tests/viewport.cjs)对照单稿、另有空稿、满额及降限。甲原位接首字，乙不动，未写不增框。[取消、失败或未知](DESIGN_CENTER.md#送达执行与重试)保留原稿与续写各自的内容和材料。验撤销、超限取回和 [I96](ISSUE_CENTER.md#td-i96) 首次编辑资格。
- [问题栏](DESIGN_CENTER.md#问题栏)沿 [I111](ISSUE_CENTER.md#td-i111) 验补邻题、拖宽与展开，沿 [I112](ISSUE_CENTER.md#td-i112) 验新答直达与返回原句。逐稿材料、听写、共用配置在分栏内完成。菜单与独立输入共用按需入口，验归属和[步数](DESIGN_CENTER.md#日常操作步数)。

### 弹窗和设置

[第五版设计](DESIGN_CENTER.md#浏览器入口与设置)仅作保留部分的视觉基准。原型、实装、系统通知与登录网页分别取证。

- TD-004、TD-017、TD-018、TD-020 · [跨页联调](tests/preferences-installed.cjs)从甲的原句与反选草稿出发，开提醒、连看多答、一次返回。甲的新操作优先。[回答状态](tests/preferences-activity.cjs)在页内、弹窗和通知一致，同答不重报，暂停不补发，换号、换分支或关闭来源后不误返。
- TD-002、TD-011、TD-012 · [偏好升级](tests/preferences-storage.cjs)验单篇或连续、宽度、字号及恢复排版仅在弹窗调整，当前分栏即时生效，其他页下次打开采用，旧覆盖失效。设置恢复仅改默认打开方式、阅读起点、回车和稿数上限。联验[稿组](tests/groups.cjs)、[恢复](tests/persistence.cjs)与[安装](tests/installed.cjs)，读点、草稿、对话停存、分项清除及在途保护独立。
- TD-006、TD-009、TD-007 · 对照[原型](tests/preferences-design.cjs)、[弹窗](tests/popup-design.cjs)和[设置](tests/options-appearance.cjs)，验明暗、窄屏、无动效、键盘与读屏。正常操作静默，异常原位说明一次。桌面测试仅在通知权限旁，系统拦截、真实权限与线上变体须现场核对。

### 日用体验交接

[原包复查](ISSUE_CENTER.md#日用产品复查)与[前次交接](ISSUE_CENTER.md#日用体验交接)按[同包复验](ISSUE_CENTER.md#本机安装与恢复复验)修正。原稿快照、首次理解、辅助技术、高刷实屏与[生命周期](ISSUE_CENTER.md#生命周期待验)随原任务补证。设置重检只读不重放。分验长稿写入与长对话呈现。

### 持续维护的任务

[全部 P0](ISSUE_CENTER.md#安全与提交)逐项核对。以下保留原始 15 项的任务和复验入口，后续 12 项随[专项登记](#专项登记)执行。已撤销入口按仍会造成的损害核对。

| 沿用任务 | 完成条件 | 反例 |
| --- | --- | --- |
| 编辑对象 · TD-008、TD-015 | 一稿发送或引用后立即操作另一稿，核对撤销、候选确认、长按回车、滚出视野、稿间空白和增删重排，验证实际目标、首字、原文与实收。 | [I61](ISSUE_CENTER.md#td-i61) [I68](ISSUE_CENTER.md#td-i68) [I74](ISSUE_CENTER.md#td-i74) [I84](ISSUE_CENTER.md#td-i84) [I85](ISSUE_CENTER.md#td-i85) |
| 提交与互斥 · TD-003、TD-013、TD-014、TD-021、TD-024 | 两页竞争、原生占用、断网、升级、回显差异和未知结果恢复时，从按下到提交核对目标、会话末端、全部材料、原文和次数。 | [I75](ISSUE_CENTER.md#td-i75) [I82](ISSUE_CENTER.md#td-i82) [I83](ISSUE_CENTER.md#td-i83) [I87](ISSUE_CENTER.md#td-i87) [I91](ISSUE_CENTER.md#td-i91) [I92](ISSUE_CENTER.md#td-i92) [附件反例](ISSUE_CENTER.md#逐稿附件复验) |
| 本机数据与隐私 · TD-002、TD-011 | 核实七天到期、单稿清理、配额不足、关闭与重开保存、独立清除、旧页回写、共享范围和实际打印文件，核对只读差异原文不进入打印或普通问答查找。原生删除成功信号不明时不能宣称已清。 | [I76](ISSUE_CENTER.md#td-i76) [I86](ISSUE_CENTER.md#td-i86) [I90](ISSUE_CENTER.md#td-i90) [I96](ISSUE_CENTER.md#td-i96) |

## 边界与取舍

撤销旧行为的专属断言。旧包升级、残留数据及仍会误发、丢稿、泄露或阻断读写的路径继续复验。

| 撤销或不再扩展 | 保留 |
| --- | --- |
| 按来源分两套题卡、选中、排版、查找和定位，按滚动方向、时间或松手坐标猜选 | 两路全速，逐处命中，同版原句不移。短答仍能上翻，末轮须由网页确认 |
| 比较邻题找差异、自动标题、摘要、分类、合并同文题、题卡外悬停图标 | [问题栏](DESIGN_CENTER.md#问题栏)只按本题和可用宽度排版，保留原文、复制和原生编辑入口 |
| 借空稿或末尾续写、折叠、摘要、数量条、逐稿放大、按下标认稿 | 原位续写。长稿框内滚动，多稿依次可达。上限只约束主动新建 |
| TD-016 双向搬稿、预填与接回，常驻第二输入区，重复控件和独立模型、上传、语音、预览系统 | [原生操作](DESIGN_CENTER.md#分栏与原生输入的边界)按需出现。独立输入与遗留副本受保护，只接收本稿发起且可核实的听写 |
| 对话排版覆盖、设置页排版、仅复制文字的反馈框、模拟页内提醒测试、稍后再读、批量已读及撤销、多层返回、通知标题、定时暂停 | [全局排版与单次返回](#弹窗和设置)，单答提醒、暂停与恢复、生成、完成、新答、中断及需确认状态 |
| 隐藏引文重建、跨页同步编辑、稿组管理、离线未读推算、查找筛选、整库索引 | 原稿重选、每页隔离、提交互斥和安全取回。[原位查找](DESIGN_CENTER.md#原位查找)保留未命中问题 |
| 逐类扩充监测、按通用样式改写正文内部、推演任务、代授权、复刻网站业务、额外打印版式 | 核心读写完整，原生能力复用，网站业务可达并安全返回。保留已有图片等新增识别和 [I76](ISSUE_CENTER.md#td-i76) 打印隐私 |
| 逐版回补、重复验收 | 只在最新候选验证现行要求，保留历史证据和升级输入 |

[查找](tests/reading.cjs)中仍验提交、授权和窄窗。[新答](tests/find-reading.cjs)与[长列表](tests/deep-list.cjs)验普通选题不产生返回记录。[共答](tests/shared.cjs)与[长问](tests/card-edge.cjs)验实际命中与全文边界。

## 专项登记

沿用首次登记的编号、优先级和执行入口，按[当前任务](#当前任务)联验。同类手工反例见[本轮证据](ISSUE_CENTER.md#本轮证据与未编号问题)。旧构建的通过记录不替代现行条件。

### 第十版连续操作

| 编号和优先级 | 用户动作 | 通过条件 | 复验 |
| --- | --- | --- | --- |
| [I150](ISSUE_CENTER.md#td-i150) · P0 | TD-005 · 发送后立即接着写 | 网页只收到甲原稿。甲原位续写可独立撤销，核对选区、文字和材料。乙即使为空也不征用，主动改乙不抢回。 | [接续输入](tests/continuation.cjs) |
| [I151](ISSUE_CENTER.md#td-i151) · P1 | TD-005 · 多稿连续写入 | 普通编辑只整理、传递变化稿，未改稿正文不重传，稳定输入时未改稿 DOM 零改写。分测页面到后台、存储与末字恢复。 | [输入性能](tests/continuation.cjs) |
| [I152](ISSUE_CENTER.md#td-i152) · P0 | TD-008 · 网页过渡期发送 | 多个可见目标不写不发，单一有效目标正常交付。停止不能误点原生提交。 | [归属](tests/continuation.cjs) · [停止](tests/host.cjs) |
| [I153](ISSUE_CENTER.md#td-i153) · P1 | TD-017 · 重绘后续读 | 同版同段落重绘或切回后，测原句纵坐标。网页下一帧追底或偏移后再读一次，立即滚轮操作应接管。 | [原句](tests/continuation.cjs) |
| [I154](ISSUE_CENTER.md#td-i154) · P1 | TD-005 · 使用原生菜单 | 可用原生控件不重复。菜单展开不发、不假报占用、不挤稿。关闭即恢复，已有原文可核对。 | [菜单](tests/maturity.cjs) |
| [I155](ISSUE_CENTER.md#td-i155) · P1 | TD-025 · 同毫秒混贴 | 同名等长异图以及用户明确添加的同内容图片按实际件数、原序和原图核对一次交付；缺件、错序或内容不符才停发，不改原件，不以时间戳充当内容证明。 | [图片](tests/maturity.cjs) |
| [I156](ISSUE_CENTER.md#td-i156) · P1 | TD-013 · 登录页建议占位 | 等网页撤下空段标识后逐字核对一次。真实换行和内容差异不放过。 | [建议占位](tests/maturity.cjs) |
| [I157](ISSUE_CENTER.md#td-i157) · P1 | TD-008 · 分段历史与复用容器 | 问题栏及连续阅读能按需上翻，短答也能触发。验逐批顺序、同条件原生速度与补载时实际点中目标。历史残段不能混进回答。分支、重挂、换题与迟到链接按身份恢复。末轮缺失或身份冲突不能发。 | [历史边界](tests/host.cjs) · [持续上翻](tests/history-scroll.cjs) · [中段接续](tests/history-middle.cjs) · [同版换源](tests/history-archive.cjs) · [原生对照](tests/history-timing.cjs) · [实测和待验](ISSUE_CENTER.md#问题栏持续上翻) |
| [I158](ISSUE_CENTER.md#td-i158) · P0 | TD-008 · 隐藏副本与目标重识别 | 只使用当前页唯一有效目标。受限期两稿都能写，停止和取消不误发。恢复不代发，首个主动提交只实收指定稿一次，另一稿可续写。 | [控件](tests/host.cjs) |
| [I159](ISSUE_CENTER.md#td-i159) · P1 | TD-005 · 网页写入命令不可用 | 原生编辑器只接收一次写入。多行、改名图片和窗口恢复分别核对。拒收、部分写入、失去归属均保稿停交。 | [写入](tests/host.cjs) |

### 第九版日常读写

| 编号和优先级 | 用户动作 | 通过条件 | 复验 |
| --- | --- | --- | --- |
| [I147](ISSUE_CENTER.md#td-i147) · P0 | TD-005 · 输入法选词 | 输入法合成期间回车不发。Esc 先交输入法与网页，只收最上层临时界面，无则放行，不退出分栏。选定、撤销或中断后下一次主动回车只发一次。 | [输入](tests/durability.cjs) |
| [I148](ISSUE_CENTER.md#td-i148) · P1 | TD-005 · 切回原网页 | 原生框静默恢复文字后停发，清空后可手动发，无需改写草稿。 | [占用](tests/durability.cjs) |
| [I149](ISSUE_CENTER.md#td-i149) · P0 | TD-017 · 读写中跳转又返回或页面重建 | 恢复同题和反向选区，直接输入下一字。账号切换不串稿，另有焦点不抢回。分栏消失时不等清理即可使用原生，退出后不重挂。 | [接续](tests/durability.cjs) |

### 第八版网页适配

按 [I134](ISSUE_CENTER.md#td-i134) 验逐件核实原图后正常交付，拦截调换、复用、替换及仅凭名称或远程地址认领的材料。联验[删除回执](ISSUE_CENTER.md#td-i135)、登录页跨会话恢复与[高频呈现](https://github.com/haohongfei2001-png/turndeck/blob/71b0c51d42882d6af05590095928d52e2ff6d17a/TASK_CENTER.md#性能复查)。

| 编号和优先级 | 用户动作 | 通过条件 | 复验 |
| --- | --- | --- | --- |
| [I145](ISSUE_CENTER.md#td-i145) · P1 | TD-005 · 网页原位变更输入状态 | 只读、不可编辑或已有原文时及时停发，保留继续写。恢复后首次手动发送只交付一次。 | [网页恢复](tests/web-recovery.cjs) |
| [I146](ISSUE_CENTER.md#td-i146) · P1 | TD-017 · 读写途中网页重建 | 替换对话主体、滚动区，短暂移除页面或缩小窗口。原题、读点、草稿选区与下一字连续。原生框有输入时让出。 | [网页恢复](tests/web-recovery.cjs) |

### 第七版任务分工

I124–I137 已接入[20 个离线场景](tests/next-input.cjs)，其中 15 个来自旧版失败反例。I138–I144 另有[13 个状态切换反例](tests/next-transitions.cjs)。

| 编号和优先级 | 任务与问题 | 最小通过条件 | 联验 |
| --- | --- | --- | --- |
| [I124](ISSUE_CENTER.md#td-i124) · P0 | TD-025 · 混贴误发 | 正常说明完整替换选区，实收图文各一次。纯本机路径不入正文，不能安全区分时保住原稿，禁止静默部分交付。 | [materials](tests/materials.cjs) · [专项](tests/next-input.cjs) |
| [I125](ISSUE_CENTER.md#td-i125) · P0 | TD-008 · 回执前丢字 | 回车与箭头各验一次。确认前后输入连续，第一问不变，失败时两段均可取回。中文合成不截断，切至乙稿或阅读时不夺焦、不排队。 | [focus-send](tests/focus-send.cjs) · [专项](tests/next-input.cjs) |
| [I126](ISSUE_CENTER.md#td-i126) · P0 | TD-014 · 跨页提前解锁 | 重入、重连或新证据到达即静默核实原问，必要时原处核对，不等下一稿试发。未明保稿停交，其他对话独立。解除占用不算送达、不代发。确认结束后首次主动提交原子复核，只发一次，不永久锁定。 | [parallel](tests/parallel.cjs) · [专项](tests/next-input.cjs) · [完整重启](tests/flight-restart.cjs) |
| [I127](ISSUE_CENTER.md#td-i127) · P0 | TD-013 · 纯文字回显多件 | 零附件也核对，排除引文图、装饰图。正常送达可清稿。多件、少件、错件保留原文核对，不重发。送达有差异的原文只读，归属可证才随题，可复制、移除，不占稿位、编号或恢复稿数，不接引用、不重发，沿用原期限及隐私。 | [ack](tests/ack.cjs) · [专项](tests/next-input.cjs) |
| [I128](ISSUE_CENTER.md#td-i128) · P1 | TD-025 · 切回丢附件 | 账号、工作区、对话及稿组均匹配时，文件仍属原稿且可用。归属未明不展示，换号、刷新和清除不恢复文件实体。联验 I123、I134，重开后只记缺件数，补件不冒充原件。 | [navigation](tests/navigation.cjs) · [专项](tests/next-input.cjs) |
| [I129](ISSUE_CENTER.md#td-i129) · P1 | TD-008 · 切回丢撤销 | 同页往返后撤销和重做只作用于原稿，选区方向与位置可恢复。乙稿及原生框均不变，撤销历史不落盘。 | [history-target](tests/history-target.cjs) · [专项](tests/next-input.cjs) |
| [I130](ISSUE_CENTER.md#td-i130) · P1 | TD-025 · 混贴撤销错配 | 同一次混贴的文字与新增材料共同撤销和重做。旧附件与其他稿不动，撤销后核实表单无多余文件。若误发按 P0 拦截。 | [materials](tests/materials.cjs) · [专项](tests/next-input.cjs) |
| [I131](ISSUE_CENTER.md#td-i131) · P1 | TD-006 · 中段插入光标不可见 | 首个稳定画面可见插入点，继续敲字不突跳。窄窗、折行及中段替换均验，右侧阅读位置不变。 | [multiline](tests/multiline.cjs) · [专项](tests/next-input.cjs) |
| [I132](ISSUE_CENTER.md#td-i132) · P1 | TD-008 · 重做光标不可见 | 撤销与重做恢复选区和活动端，必要时最小滚动。独立核对首行、末行、反向选区及另一稿。 | [editing](tests/editing.cjs) · [专项](tests/next-input.cjs) |
| [I133](ISSUE_CENTER.md#td-i133) · P1 | TD-017 · 命中不可见 | 按[原位查找](DESIGN_CENTER.md#原位查找)核对两路逐处定位、重启、窄窗、横滚、表格与详情。输入不跳读，同版接替不丢当前命中。 | [查找](tests/find-reading.cjs) · [切换来源](tests/next-input.cjs) · [重启](tests/history-archive.cjs) |
| [I134](ISSUE_CENTER.md#td-i134) · 风险 | TD-025 · 同名截图与补件核对 | 对照同名异图与换序替换。可核实时两件完整提交一次，证据不足则保稿、可恢复、无残留占用。不能放宽身份核对。联验 I128，原稿为甲乙两件，刷新后重复添加乙，数量补齐不能显示为已核实原件。区分主动替换与重复选择，不保存文件名或本体。 | [attachment-guard](tests/attachment-guard.cjs) · [专项](tests/next-input.cjs) · [专项](tests/web-recovery.cjs) |
| [I135](ISSUE_CENTER.md#td-i135) · 风险 | TD-011 · 删除后本机残留 | 隔离模拟已确认删除，核对该会话所有稿组、材料、引文、待核对副本、读点和旧页回写。其他会话不变。归档、失败、离线不误清。无回执时另验单条本机清除的识别、取消、明确确认与另一页继续编辑。 | [persistence](tests/persistence.cjs) · [专项](tests/next-input.cjs) |
| [I136](ISSUE_CENTER.md#td-i136) · 风险 | TD-015 · 组合键误发 | 同浏览器、输入法和焦点下对照原生行为，覆盖组合键、候选确认、长按及 Shift+Enter。原生不发送时分栏不得发。 | [composition](tests/composition.cjs) · [专项](tests/next-input.cjs) |
| [I137](ISSUE_CENTER.md#td-i137) · P1 | TD-014 · 占用提示滞后 | 验证占用、待核实、恢复、再次手动提交四个状态。文字、按钮、辅助提示和实际可用性一致，旧提示不滞留。 | [parallel](tests/parallel.cjs) · [专项](tests/next-input.cjs) |
| [I138](ISSUE_CENTER.md#td-i138) · P0 | TD-002 · 身份标识冲突 | 分别制造同类账号、工作区标识冲突。先隔离原稿，禁止串读、覆盖、落盘和提交。恢复一致后只取对应稿。对照正常换号、标识迟到与原生输入。 | [session](tests/session.cjs) · [专项](tests/next-transitions.cjs) |
| [I139](ISSUE_CENTER.md#td-i139) · P0 | TD-008 · 正文滚出后仍可误发 | 复测 [I139 渐隐区反例](ISSUE_CENTER.md#12-版复验)，含仅露底边、正文剩 0、2、4、10 像素、正文可辨和全隐藏。核对箭头呈现、点按和回车一致。正文不可见时残余焦点不得改字、粘贴、删除、重试或发送，不转投乙。对照长稿内部滚动和已经主动发起的提交。 | [viewport](tests/viewport.cjs) · [专项](tests/next-transitions.cjs) |
| [I140](ISSUE_CENTER.md#td-i140) · P0 | TD-013 · 按钮先亮，网页正文尚未就绪 | 用同步和下一帧接收两种页面交错核对输入、按钮、网页内部正文及表单实收。回车与箭头均须仅一次逐字送达，不确定时保稿停发。与 I88 一起测耗时，不能用空提交换速度。 | [performance](tests/performance.cjs) · [专项](tests/next-transitions.cjs) |
| [I141](ISSUE_CENTER.md#td-i141) · P1 | TD-017 · 旧页关窗覆盖新读点 | 最后一次主动阅读优先。关闭、隐藏、自动重排和旧页写回不能覆盖较新选择。反向关页也验，最后滚动尚未落盘时仍须保存，对照同题不同位置、不同对话。 | [groups](tests/groups.cjs) · [专项](tests/next-transitions.cjs) |
| [I142](ISSUE_CENTER.md#td-i142) · P1 | TD-004 · 同页消息链接不切答 | 同页、冷启动和前进后退对照。已加载且可核实的显式链接同步选题和回答，未命中不误跳。普通滚动、生成、失效链接不夺焦、不改稿。 | [navigation](tests/navigation.cjs) · [专项](tests/next-transitions.cjs) · [访客页](tests/maturity.cjs) |
| [I143](ISSUE_CENTER.md#td-i143) · P1 | TD-017 · 代码块内部位置未恢复 | 在同一回答版本验证内层横纵位置和外层原句，换题、刷新和重开均验。缩放后按有效范围恢复，块或版本无法核实时不套用。读点记录不得夹带代码或回答，另验[问答保存](#问答加载与保存)开关独立。 | [restart](tests/restart.cjs) · [专项](tests/next-transitions.cjs) |
| [I144](ISSUE_CENTER.md#td-i144) · P1 | TD-011 · 清除后旧页仍承诺保存 | 取消清除时不变。确认后，旧页在下一次编辑前撤掉保存承诺，视觉和读屏均能识别已暂停。当前输入可复制，旧页不写回，刷新后按真实策略判断。 | [options-appearance](tests/options-appearance.cjs) · [专项](tests/next-transitions.cjs) |

## 当前基线

<!-- evidence --> 以下记录按实际构建和验证范围使用。

**Turndeck 12 开发版** · 日用读写独立候选 · 2026-12-31 · main · `8d6e00142fdd` · **未通过完工验收**。[本轮复验](ISSUE_CENTER.md#输入归属与阅读独立)；上一包 `ad48c6add184` [原始基线](https://github.com/haohongfei2001-png/turndeck/blob/8314a7a64d58a936bea4530c937ee84cdf757151/TASK_CENTER.md#当前基线) 的完整回归 355 集成、50 浏览器组、30 套件已通过，证据只限上一包。经所有者授权，日用 Edge 已原位更新至 12（同 ID，11 已退出安装），未发布。

| 完工项目 | 同包结果与缺口 |
| --- | --- |
| 问答和原句 | **未通过。** 已登录 Edge 的 11 版复现切题未命中；12 日用真实页两轮均出现两次非主动退出再进入，第一轮 9 次选择有一次稳定后丢选，第二轮目标题卡卸载。最终版 4 项输入归属与阅读独立专项通过；上一阶段 47 项共享路径通过。本包五倍压力待验。 |
| 任一稿的原生输入 | 输入框缺标记或归属冲突时，两个本地稿仍可写、切题不跳，恢复后只交指定稿一次。登录后的实际输入法、听写、材料交付待验。 |
| 仅执行指定动作 | 27 项 P0 原要求保留，已有 306 定向用例登记；完整同包回归已启动，结果待验。实际对话未发送测试消息。 |
| 安装、长用和退出 | 本包候选 ZIP 与构建字节核对一致，实际 Edge 安装十组、隔离同身份 11→12 升级通过；日用实际版本 12、同 ID 已确认，11 仅留本机运行文件回退副本。本包八小时待验。上一包 8 小时在第 14 与 15 轮间发生 2615 秒间隔，未计连续稳定。 |
| 质感和响应 | Mac 主屏独立预览实测 1920 × 1050 可用区域、实际视口 1360 × 840，两测试 URL HTTP 200 但未登录；真实登录页程序化点按已复现非主动模式中断；物理点按、工具栏及实屏节奏待验。 |
