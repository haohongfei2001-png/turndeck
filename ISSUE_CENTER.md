# Turndeck 8 问题中心

[开发中心](DEVELOPMENT_CENTER.md) · [开发规范](DEVELOPMENT_CENTER.md#开发规范)

记录已复现的缺陷、最小反例和现在仍需保护的结果。点击编号可查原始记录。复验入口指向现行测试，执行范围与缺口见[当前基线](TASK_CENTER.md#当前基线)。[历史结论](https://github.com/haohongfei2001-png/turndeck/blob/479b1e4f728fc0fab0cf24e7eb14249de80e0b11/ISSUE_CENTER.md)只适用于当时的构建和测试条件。合成表单、模拟执行及本地存储不能证明线上实收或实际任务结果。

<a name="all-versions"></a>
## 安全与提交

**原有 15 项与[新增七项](#第七版逐项记录)共 22 项 P0。** 使用同一候选，用不同内容标识各稿。分别查画面、焦点、表单实收及次数、模拟执行次数、打印输出、实际存储与重开结果。任一误删、误改、误发、意外重复、丢稿或泄露均判未通过。

| 编号与原始记录 | 复现条件与风险 | 现行复验入口 | 保留的要求 |
| --- | --- | --- | --- |
| <a name="td-i61"></a>[I61](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i61) | 甲待重试，切到乙后仍能发隐藏的甲 | [retry-owner](tests/retry-owner.cjs) | 旧操作失效，重试只处理当前可见、明确指定且证实未交付的稿。 |
| <a name="td-i68"></a>[I68](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i68) | 发送或新增引用后立即打字、回车，焦点跳到其他稿 | [focus-send](tests/focus-send.cjs) · [quote-recovery](tests/quote-recovery.cjs) | 不转焦到其他有内容的稿。原控件消失后立即按键不能误改或误发。 |
| <a name="td-i74"></a>[I74](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i74) | 乙撤销改写甲，随后回车误发 | [history-target](tests/history-target.cjs) | 撤销与重做只影响乙正文，核对原生框、其他稿和后续实收。 |
| <a name="td-i75"></a>[I75](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i75) | 点击后、原生提交前末问或末答换版 | [destination](tests/destination.cjs) · [continuous](tests/continuous.cjs) | 有实质变化就停发保稿。仅重排仍可发。用户发起前的普通上下文变化不打扰。 |
| <a name="td-i76"></a>[I76](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i76) | 打印泄露未发稿或不相关问题 | [print](tests/print.cjs) | 核对实际 PDF，排除屏内外私稿与附件名，完整共答只印一次。范围无法保证时停印，不把整场或私稿带出。 |
| <a name="td-i82"></a>[I82](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i82) | 原生全选替换后发送误删来源稿 | [transfer](tests/transfer.cjs) | 撤销双向交接。原生改写或发送不改独立草稿。升级时不误清未确认副本。 |
| <a name="td-i83"></a>[I83](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i83) | 视图往返后原生已发的稿还能重发 | [transfer](tests/transfer.cjs) | 撤销往返预填。核对在途和升级遗留稿，已发不复活，待核不补发，不凭同文合并。 |
| <a name="td-i84"></a>[I84](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i84) | 第六稿滚出视野仍能被覆盖或发送 | [viewport](tests/viewport.cjs) · [continuous](tests/continuous.cjs) | 完全不可见时不能发起操作。可见时已主动提交，随后切稿也只交付原稿一次。 |
| <a name="td-i85"></a>[I85](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i85) | 点击乙的内容却聚焦甲，旧摘要入口已撤销 | [viewport](tests/viewport.cjs) | 点击两稿之间的留白或让键盘焦点停在容器，再粘贴、打字、按 Enter，不能改稿或发出。新增、滚动与重排后，明确点乙只编辑和发送乙。 |
| <a name="td-i86"></a>[I86](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i86) | 临时标记消失又恢复，期间丢字或落盘 | [temporary](tests/temporary.cjs) | 保住本页内容，未知期间不写持久存储。重开查所有副本和材料。 |
| <a name="td-i87"></a>[I87](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i87) | 模拟操作已执行，回答失败后仍可重试 | [delivery](tests/delivery.cjs) | 执行结果未知或可能已执行时不开放快捷重试。核对模拟动作次数，不猜测任务含义。 |
| <a name="td-i90"></a>[I90](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i90) | 配额只余约 200 字节，乙增加 4096 字符后删除或送达甲，刷新甲又出现 | [persistence](tests/persistence.cjs) | 甲的清理独立于乙写入。清理失败不能假报成功。刷新、重开、旧页写回和回车均不复活或重发。 |
| <a name="td-i91"></a>[I91](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i91) | 第一条引文匹配，表单还夹带第二条 | [quote-integrity](tests/quote-integrity.cjs) · [materials](tests/materials.cjs) · [逐稿附件](#td-i97) · [登录页混合输入](tests/desktop-input.cjs) | 在真正提交前逐项核对全量引文和附件。漏件、多件、错序或内容变化均停发保稿。 |
| <a name="td-i92"></a>[I92](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i92) | 代码首行缩进消失，交付后原文不可取回 | [verbatim](tests/verbatim.cjs) · [正文就绪](#td-i101) | 提交前逐字检查，含空行和行尾空格。交付后回显失真保留可取回原文，禁止直接重发。 |
| <a name="td-i96"></a>[I96](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i96) | 关闭保存必须同时清掉本机所有账号草稿 | [persistence](tests/persistence.cjs) · [groups](tests/groups.cjs) | 开关与清除分开。关闭期间不持久化新内容，清掉已改变稿的过期副本，保留无关数据。核对设置迟到时的本页输入、恢复、多页和重开。 |

## 第八版网页适配

**复验构建** · Turndeck 8，2026-12-28，Mac，现场复验包 `f9885b9929b6bfa59902e93a5a3e3c9508064074b1a6da06dc6f60e819f81c3a`。升级和原有行为对照第七版 55c9c6f。下表与 [I134](#td-i134) 共用[网页恢复测试](tests/web-recovery.cjs)。第七版现场记录仅用于追溯。下方旧项的「离线通过」只指当前构建的本机反例，现场条件仍须单独验证。

| 编号 | 复现 | 结果 |
| --- | --- | --- |
| <a name="td-i145"></a>I145 · 原生占用不同步 | 不重建节点，只改可编辑、只读标识或原有文本节点，分栏发送仍亮。 | 通过 · Mac 本机验证可编辑、两种只读及文本原位变动。登录 Edge 临时页模拟原框只读，发送键禁用并说明仍可写，解除后恢复，原选区不变、未代发。 |
| <a name="td-i146"></a>I146 · 分栏重建后无法继续 | 选中首题读到 330 px，反向选中草稿中间两字。替换滚动区、主体、短暂移除再插回或恢复窗口高度后仍退回原生。 | 通过 · 本机四种打断恢复原题、330 px 读点、反向选区与下一字。原生已输入时让出。登录 Edge 将内容区高度从 768 缩到 326 再恢复，焦点回原稿，继续输入只替换所选文字。网页整段替换仅在本机模拟。 |

**[I137](#td-i137) 补充。** 原生回显不符时，退出再立即回来发另一问，旧提交仍可能在等待计时器，误报另一页占用。Mac 快速复现四次中一次受阻。现在退出立即唤醒原提交，按真实生成状态释放或继续持有。相同对照四次均送达新问题。见[实收和锁检查](tests/sending.cjs)。

## 第七版逐项记录

**历史复验构建** · Turndeck 7，2026-12-28，Mac，现场复验包 `e135eed431cf6f4404e4c6a39209ccbd3e8d456c58048c1c0353733f9f77a1eb`。第六版 `c4e469b2e0c4` 复现的 15 个反例及新增 4 例见[专项测试](tests/next-input.cjs)。[通过条件](TASK_CENTER.md#第七版任务分工)不随本次结果降低。

同日以第六版 76749a3（开发包 cb9864327675）在 Mac 独立配置复核 I138–I144，见[状态切换测试](tests/next-transitions.cjs)。I140 对照包为 c4e469b2e0c4。身份变化、网页接收及提交使用合成页面，不推断真实账号泄露或线上发生率。I144 只清除临时测试配置中的恢复副本。新增 10 个场景在本次第六版对照中均复现，以本表复验为准。补件数量与身份的区别归入 I134，读点先后归入 I141，提速与正确性归入 I140。

本表区分本机拦截页面、真实访客页和登录临时聊天。离线通过仍需补现场证据。换构建后用 `node scripts/review.cjs` 复核测试、代码与包，再由 AI 按实测更新结论。只在原风险被反证时写「排除」。不保存私人内容。

| 编号 | 原反例与边界 | 结论与证据 |
| --- | --- | --- |
| <a name="td-i124"></a>I124 · 混贴误发 | 全选旧文或留空，粘贴文件与含行首 `//` 或 `/api/` 的多行说明。正文被忽略，实收旧文加新件或单独文件。 | 离线通过 · 第七版现场对照如下。两种初始值下表单均实收完整说明和单件。真实访客页混贴合成蓝色色块与含 // 和 /api/ 的三行说明，提交一次，原文逐行回显、图片一张，回答识别为蓝色。 |
| <a name="td-i125"></a>I125 · 回执前丢字 | 唯一一稿回车，模拟网页延迟 1 秒确认，直接输入 `next` 丢失，确认后再输入正常。区别于 I110、I122。 | 离线通过 · 第七版现场对照如下。Mac 延迟回执的按钮、回车两例均保留前后输入。访客网页回车后立即打字，首字至末字及焦点均保留，原问只交付一次。 |
| <a name="td-i126"></a>I126 · 跨页提前解锁 | 同一会话甲生成，乙回车受阻。甲关页或切走，未见结束信号，乙再次手动提交已到本地表单。沿用 I64。 | 离线通过 · 普通会话甲关页或切走后，乙在未证实结束时零提交、原文保留。追加对照中，无关会话独立可发，同一问答完成后首次手动提交一次。待补登录网页异常离页。 |
| <a name="td-i127"></a>I127 · 纯文字回显多件 | 模拟回显正文一致却多一枚明确的文件标记。原稿被清空，未见差异提示。未观察到真实意外上传。 | 离线通过 · 模拟回显额外文件时保留只读原文与核对提示。未在真实网页制造意外上传。 |
| <a name="td-i128"></a>I128 · 切回丢附件 | 同一普通登录页 A 稿加文件，站内切到 B 再回 A，未刷新就要求重新添加。 | 离线通过 · 同一文档 A → B → A 后文件归原稿且可提交。换页刷新仍不保存文件实体。待验登录网页往返。 |
| <a name="td-i129"></a>I129 · 切回丢撤销 | 普通登录页给 A 稿追加 ABC，站内往返 B 后撤销无效，对照组可撤销。 | 离线通过 · 同页往返后撤销和重做仅改变来源稿。未把撤销栈写入浏览器存储。待验登录网页往返。 |
| <a name="td-i130"></a>I130 · 混贴撤销错配 | 选中旧文，混贴新文和文件，撤销只恢复旧文，回车仍带上新文件。 | 离线通过 · 第七版现场对照如下。隔离页与真实访客页使用合成剪贴板，撤销同时恢复旧文并移除新增文件，重做恢复图文，另一稿不变。 |
| <a name="td-i131"></a>I131 · 中段插入光标不可见 | 55 行长稿开头附近插入 50 行，光标在框外，下一键才滚动约 1118 px。 | 离线通过 · 第七版现场对照如下。隔离页与真实访客页在 55 行正文前段插入 50 行，下一键前光标完整落在框内。 |
| <a name="td-i132"></a>I132 · 重做光标不可见 | 撤销再重做百行文字，光标位于末尾，输入框仍停在顶部。 | 离线通过 · 第七版现场对照如下。隔离页与真实访客页重做百行插入，选区终点、末行和光标在再次输入前已可见。 |
| <a name="td-i133"></a>I133 · 命中不可见 | 超宽代码行的匹配在横向视口外，收起的详情里也显示 1/1。主动定位仍看不到。 | 离线通过 · 主动定位后超宽代码和折叠详情中的命中均进入视野。待补真实网页嵌套内容。 |
| <a name="td-i134"></a>I134 · 同名截图与补件核对 | 两张不同的 image.png，在网页清空选择器且预览只显示文件名时被拦截。不同文件名可提交。重开后只知缺件数，重复添加不能认定为恢复原件。 | 通过 · 第八版真实访客页上传红、蓝两张同名 PNG，登录 Edge 临时页上传蓝、红。每页分别一次导入和一次提交，回答顺序正确，另一稿保留。只有名称、远程预览、调换、复用、替换、移位或更换上传区均以本机反例核验，拒绝提交。 |
| <a name="td-i135"></a>I135 · 删除后本机残留 | 代码审查未确认单会话删除清理路径。未删除真实会话，尚无泄露证据。 | 离线通过 · 模拟可信确认与同一会话成功回执后，两页存储清空、重载未复活。失败或错会话不清，另一会话的稿件保留。未确认线上是否提供该回执。 |
| <a name="td-i136"></a>I136 · 组合键误发 | Mac 隔离页 Option+Enter 触发提交。登录页原生语义仍需对照。 | 离线通过 · 四种修饰键与模拟合成确认均未发。登录 Edge 临时聊天中 Option＋回车与原网页均未发，普通回车只交付一次。系统输入法候选、长按仍待对照。 |
| <a name="td-i137"></a>I137 · 占用提示滞后 | 甲正常结束、关页或切走后，乙已提交，仍显示另一页正在发送。与 I126 分开验收。 | 离线通过 · 正常结束后乙主动提交一次，旧占用提示消失。异常退出按 I126 处理。 |
| <a name="td-i138"></a>I138 · 身份标识冲突 | 页面根节点的身份仍为甲，账号控件和普通标识已指向乙。旧稿可提交，冲突时输入的文字写入甲的恢复记录。仅切工作区也可提交。仅在模拟页观察。 | 离线通过 · 账号或工作区两类标识相互冲突时旧稿均不可见，原存储未改，回车实收零条。 |
| <a name="td-i139"></a>I139 · 正文滚出后仍可误发 | 三稿，焦点在甲。滚轮让甲正文底边高出可视区 33 px，卡片还露 20 px。键入可改甲，回车实收甲。整卡移出才拦住。关联 I84。 | 离线通过 · 滚轮使正文不可见、卡片底部保留 20 像素后，打字和回车均未改稿或发出。 |
| <a name="td-i140"></a>I140 · 按钮先亮，网页正文尚未就绪 | 合成页面立即启用按钮，下一绘制帧才接收正文。旧包提前提交 0/10，提速后两轮分别为 8/10 和 7/10，控件有字而表单实收空串。仅为该时序的对照结果。 | 离线通过 · 模拟页面先亮按钮、下一帧更新内部正文，箭头与回车交替六次均逐字交付一次，无空串。 |
| <a name="td-i141"></a>I141 · 旧页关窗覆盖新读点 | 甲停在第一题 220 px，乙后来读到第二题 425 px，存储已更新。关闭甲后记录倒退，新页重新打开第一题。关联 I121。 | 离线通过 · 双页读到不同题，关闭较早页面再开新页，仍在第二题约 425 像素位置。 |
| <a name="td-i142"></a>I142 · 同页消息链接不切答 | 同一会话内地址切至 #message-4 或 ?message_id=message-6，仍显示旧答。刷新才分别定位到第二题和第三题。 | 离线通过 · 分栏内同会话变更哈希或查询参数，分别到达第二、三题，原稿未动、零提交。 |
| <a name="td-i143"></a>I143 · 代码块内部位置未恢复 | 同一长代码块横向 777 px、纵向 140 px。换题返回保持，刷新后两轴归零，外层读点无变化。与 I133 主动查找分开验。 | 离线通过 · 同一版本代码块刷新后横向 777、纵向 140 像素均恢复。只保存位置、块序号和长度，不保存代码。 |
| <a name="td-i144"></a>I144 · 清除后旧页仍承诺保存 | 在隔离配置确认清除，本机副本已空，旧页面仍提示保留 7 天。再改字才显示未保存。未观察到已清数据回写。 | 离线通过 · 测试配置清除后旧页保留输入并即时撤下七天保存承诺，再编辑未写回。 |

**涉及产品定义的两个边界**

- I134。第七版遇到同名材料失去原生文件对象时停发。第八版实测访客页保留本地对象网址，登录 Edge 还会重绘两张上传中的进度卡，完成后将 PNG 显示成 WebP，但本地预览仍是原 PNG。跟踪版复现首次进度节点断开且新节点仍在上传，旧检查提前退出。只接受同区同位置的进度延续，最终逐项核对原图字节、名称和提交前状态。资料不明时保稿。没有通过修改文件名或远程下载判断身份。网页未来若只提供压缩缩略图仍可能停发。
- I135 希望原生删除后清除对应本机数据。跳转或列表项消失也可能源于归档、换号、断网。只在确认归属和成功时清除，信号不足时保留原有独立清除与到期策略。不把模拟成功计为线上成功。

## 阅读、编辑与连续使用

以下以 P1 跟踪。已撤销的表现只保留原始记录，实际造成误发、丢稿或泄露时按 P0 处理。

| 编号与原始记录 | 复现条件与风险 | 现行复验入口 | 保留的要求 |
| --- | --- | --- | --- |
| <a name="td-i62"></a>[I62](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i62) | 窄窗点笔后正文无法操作 | [reading](tests/reading.cjs) | 编辑时正文仍可选、可滚，按需收栏。 |
| <a name="td-i63"></a>[I63](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i63) | 两页关闭后只能另开一页找稿 | [groups](tests/groups.cjs) | 同页可安全取回各组，不覆盖新稿。不再绑定稿组与读点。 |
| <a name="td-i64"></a>[I64](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i64) | 两页在首轮生成结束前先后提交 | [parallel](tests/parallel.cjs) | 同一对话只允许一次在途，另一页继续编辑。拒绝排队，崩溃后可核对恢复。 |
| <a name="td-i65"></a>[I65](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i65) | 添加第二段引用静默替换原段 | [quotes](tests/quotes.cjs) | 一稿一段，明确替换或取消。 |
| <a name="td-i66"></a>[I66](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i66) | 原生输入框短暂消失导致整页失效 | [native-return](tests/native-return.cjs) | 保持读写，只限制依赖原生的操作，恢复后不补发。 |
| <a name="td-i67"></a>[I67](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i67) | 原对话打不开就无法清除副本 | [groups](tests/groups.cjs) | 独立入口说明清除范围，核实删除及旧页不回写。 |
| <a name="td-i69"></a>[I69](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i69) | 原生改写后无法接回旧稿 | [transfer](tests/transfer.cjs) | 撤销接回需求。往返只验两边未发内容独立及 I82、I83。 |
| <a name="td-i70"></a>[I70](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i70) | 截图粘贴后只提交伴随文字 | [materials](tests/materials.cjs) | 每稿就地粘贴、拖放、选文件，在分栏一次提交图文。上传期间能改别稿，失败不漏发材料。仅拦截文字仍未满足。 |
| <a name="td-i71"></a>[I71](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i71) | 旧稿失效引文重选落到最新稿 | [quotes](tests/quotes.cjs) | 重选只改原稿，普通新增才去最新可写稿。 |
| <a name="td-i72"></a>[I72](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i72) | 重开后未打开的新答标记消失 | [groups](tests/groups.cjs) | 取消跨重启未读还原。只验本页实际观察的新增内容，不推算离线变化。 |
| <a name="td-i73"></a>[I73](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i73) | 查找过滤掉刚发问题，去向不明 | [reading](tests/reading.cjs) | 改验[原位查找](DESIGN_CENTER.md#原位查找)。输入或清空不隐藏、不重排。查无匹配时发问，新题照常追加，读点与查找词保持，授权和失败可处理。撤销筛选外提示断言。 |
| <a name="td-i77"></a>[I77](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i77) | 只有引文被当空稿，无法另写 | [quote-recovery](tests/quote-recovery.cjs) | 引文算内容，可再开稿，不推断可单独发送。 |
| <a name="td-i78"></a>[I78](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i78) | 刷新后两份纯引文稿无法区分 | [quote-recovery](tests/quote-recovery.cjs) | 可核对各自选段和来源。无法原生复用时只提供原稿重选或移除。 |
| <a name="td-i79"></a>[I79](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i79) | 换答引发错误的重选提示 | [quote-recovery](tests/quote-recovery.cjs) | 切题本身不使有效引文失效。原生确实无法核实时说明原因，不偷偷切答或造引文。 |
| <a name="td-i80"></a>[I80](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i80) | 连看 24 个短答挤掉长答读点 | [activity](tests/activity.cjs) | 短答零位不挤掉有意义的阅读位置，手动选原题验证。 |
| <a name="td-i81"></a>[I81](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i81) | 离开后新增图片没有标记 | [activity](tests/activity.cjs) | 本页观察到的有效图片新增可辨，不靠闪动，不推算离线事件。 |
| <a name="td-i88"></a>[I88](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i88) | 7499 字符代码分成 500 行，提交卡数秒 | [history-target](tests/history-target.cjs) · [multiline](tests/multiline.cjs) | 多行插入在发送前就可能变慢。核对一次替换、逆向选区撤销和重做，再分别测箭头与回车的逐字交付、反馈与停顿。原生按钮同步启用后撤回，以及取消时模型名称同步，见 [integration](tests/integration.cjs) 和 [editing](tests/editing.cjs)。[第六版前台实测](TASK_CENTER.md#性能复查)记录交接与呈现。 |
| <a name="td-i89"></a>[I89](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i89) | 查找把两个单元格或段落拼成不存在的数 | [viewport](tests/viewport.cjs) | 仅查已加载内容，保留段落、单元格和换行边界。 |
| <a name="td-i93"></a>[I93](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i93) | 引用把相邻单元格数值拼成一数，跨行代码合并 | [quote-integrity](tests/quote-integrity.cjs) | 对照选段、预览与实收。无法保真时停发，已造成错发按 P0。 |
| <a name="td-i94"></a>[I94](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i94) | 刷新后第一答归零，或第二答从 477 px 偏到 521 px | [long-answers](tests/long-answers.cjs) | 手动重选两答核对原句，含重排和迟加载。仅恢复非零像素不足以证明正确。 |
| <a name="td-i95"></a>[I95](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i95) | 共答切卡后跳顶，已看内容仍标新 | [shared](tests/shared.cjs) | 同一回答版本共用读点与本页新增状态，问题卡独立选中。日常阅读不显示打印范围。 |

### 连续读写

以下四项按 P1 跟踪。现象来自 Mac 上第五版开发过程中的离线合成对话。用 [integration.cjs](tests/integration.cjs) 的单稿、相似开头、上下方提示、占用和引文场景复验。[任务中心](TASK_CENTER.md#当前基线)区分正式安装、真实网页和合成证据。

| 编号 | 操作与观察 | 复验目标 |
| --- | --- | --- |
| <a name="td-i110"></a>I110 | 唯一一稿按 Enter 或点箭头发送，送达后焦点停在容器。直接键入的首字没有进入空框。 | 不额外点击即可输入下一句。已改乙、选字或离开写稿区则不夺焦。生成中不提交，核对 [I68](#td-i68) 和 [I85](#td-i85)。 |
| <a name="td-i111"></a>I111 | 三条长问开头相同，末尾分别要求处理引用、听写、附件。默认三行完全相同。 | 每条都保留原文开头，剩余空间展示差异或结尾。缩窄、查找、展开再收起都保住开头。全文、顺序和复制内容不变。 |
| <a name="td-i112"></a>I112 | 在 60 轮对话中读第一答，发出下一问。原文保持在 660 px，点「下方有新回答」后新题仍在视野外。 | 分别测上方、下方和窄窗。点提示只让对应气泡可见，原题、原句和其他稿保留。再点气泡才切答。只露出气泡不清除新增标记。 |
| <a name="td-i113"></a>I113 | 原生框有半句未发文字，进分栏写稿时发送键仍可用，回车后才拦下。 | 在点击前禁用发送，Enter 同样不提交。仍可编辑和查看原生内容。解除后不补发，核实 [I98](#td-i98) 的原稿仍可手动继续。 |

<a name="td-i122"></a>**I122 · 回答结束后首次操作。** 第六版使用两稿，第一问送达后在第二稿接着写。网页结束生成到扩展下一次绘制之间，按钮仍禁用，立即按 Enter 无效。现在收到停止按钮或生成标志消失的信号就核对网页状态，恢复箭头与回车。用 [finish-key 和 delayed-button](tests/integration.cjs) 分别检查下一帧前、生成中和恢复后的操作。生成中按键不排队，原生框被占用时仍须拦住，恢复后一次手动提交只送达一稿。

### 关闭后续读

<a name="td-i121"></a>**I121** 在第二题向下读到 340 px，500 毫秒后关闭浏览器。第五版之后的开发候选在五轮诊断中有两轮仍保存了第一题的 0 px，重开也回到了错误的问题。滚动结束时写下实际位置，隐藏和退出前核对最后一次滚动，旧浏览器保留延迟写入。用 [restart](tests/restart.cjs) 在相同关窗间隔分别查关前存储和重开后的选题、位置与两稿。重排后的原句另验 [I94](#td-i94)。

### 逐稿附件复验

以下是 [I91](#td-i91) 与 [I92](#td-i92) 在多稿输入时的具体复现，集中在 [attachment-guard](tests/attachment-guard.cjs) 和 [materials](tests/materials.cjs)。

| 复现条件 | 核对结果 |
| --- | --- |
| <a name="td-i97"></a>I97 一稿两件，刷新后只补一件，仍能提交 | 待补数量随稿保存。再刷新仍应提示两件。补齐或主动移除剩余提示才可发送。核对 [存储重排](tests/session.cjs) 和 [旧版升级](tests/upgrade.cjs)。 |
| 上传区只有文件名，同名材料换序、替换节点或标识改变 | 原生输入不被填入，表单实收为零。访客照片须有本页可识别的原生预览或明确完成状态。 |
| <a name="td-i98"></a>I98 取消发送后，原生上传占用输入框，原稿也无法继续 | 未提交且现存材料、原稿和对话均匹配时，只允许手动从原稿继续。乙稿不能取用，不重复导入。 |
| <a name="td-i99"></a>I99 图文提交后回显仅有文字 | 不凭文字清掉原稿。保留待核对状态，原位提供核对入口。按 Enter 也不能二次提交。 |
| <a name="td-i100"></a>I100 登录页同时存在相机、照片、视频和文件入口。上传进度节点换成预览，多个纯文件问题共用同一页面标记 | [desktop-input](tests/desktop-input.cjs) 检查文件入口、同一上传区内的预览替换和每问的独立标识。不能凭同名认领旧附件。 |
| <a name="td-i101"></a>I101 文件使发送键先亮，网页只收到附件，文字留在输入框 | 混合粘贴替换乙稿选区。模拟网页延迟接收正文，核对表单只收到一次完整图文，甲稿不变。线上另核对同一问里的正文、文件和回答。遇到残缺回执不自动补发。 |

## 网页兼容

<a name="td-i123"></a>**I123 · 会话切换时的草稿隔离。** 表单起初没有标识，旧对话在同一帧补齐正文和归属，随后网址先切到另一对话。旧逻辑把两处变化误作新会话的证据，显示了另一稿。首次收到表单归属就按当时的网址核对并记录。用 [navigation](tests/navigation.cjs) 在两次绘制之间切换，先确认入口和草稿均隐藏，只换正文仍隐藏，表单也一致后才恢复目的对话的原稿。核对原生框为空且无新增提交。沿用现有会话隔离与防误发要求。

在 [integration.cjs](tests/integration.cjs) 内用真实安装的扩展和拦截请求的网页复现。保留全部 P0。第五版的 I102、I103 保留版本前缀以区分同号的[早期记录](#界面与操作)。

| 问题 | 验收结果要求 |
| --- | --- |
| <a name="td-v5-i102"></a>5 版 I102 按钮晚启后原输入残留，不能再从原稿提交 | 只有原目标未变时可发送一次。超时、取消或断网不重试。先改再改回相同文字也算用户改动。 |
| <a name="td-v5-i103"></a>5 版 I103 发送同时补载历史，或同开头的分支更换表单 | 旧序列必须连续，只有唯一匹配的新回执能清稿。新分支的表单与旧正文不能混用。 |
| <a name="td-i104"></a>I104 项目范围迟到或与路径冲突 | 只在同一项目首次明确为私人时恢复写稿。共享及冲突的稿件保持隔离。 |
| <a name="td-i105"></a>I105 网页插入独立提示，或消息节点暂时无法配对 | 保留已知提示与选题。未知结构完整交还网页，结构恢复并且操作空闲后才重新进入。 |
| <a name="td-i106"></a>I106 添加菜单依赖原生输入焦点，页面底栏在滚动容器内部 | 现场核对菜单、底栏、最后一行。展开原生框时草稿不串入网页，原生独立提交也不清草稿。 |
| <a name="td-i107"></a>I107 文件预览占用右侧，浮动按钮挡住网页操作 | 按左右两块实际边界分配空间。兼容网页已自行缩窄的情况。全屏和停靠可能都标记为 overlay。 |
| <a name="td-i108"></a>I108 已上传文件暂时只有移除按钮 | 在可取消的上传期内等待有身份依据的原生预览。仅有文件名不能提交，替换后的未知文件不能认领。 |
| <a name="td-i109"></a>I109 原生输入框收起时，听写按钮看得见但点不到 | [dictation.cjs](tests/dictation.cjs) 核对点击接收者和转写实际落点。其余原生控件保持不可聚焦。 |
| <a name="td-i114"></a>I114 旧发送标签被授权动作占用、双按钮、隐藏副本或按钮指向别的表单 | `native-action-*` 核对实际点击次数。隐藏副本不能抢走发送，其余三种情形不得触发任何网页动作，原稿可取回。 |
| <a name="td-i115"></a>I115 等待期间切换后立即切回 | `transient-*` 验证模型、账号、会话、项目、受众、末问、末答与交互禁用。停止原提交，出现共享或项目冲突时隔离旧稿。关联 [I75](#td-i75)。 |
| <a name="td-i116"></a>I116 窄窗网页导航出现后分栏仍在前面 | `site-navigation` 检查网页接管焦点、分栏退让、关闭后文字和选区保留，零发送。 |
| <a name="td-i117"></a>I117 多件上传完成后等待发送时无法取消 | `multi-file-cancel-after-upload` 检查撤回本次未改文字，保留两件材料，乙稿不可带走，甲稿主动继续后一次上传一次交付。关联 [I91](#td-i91)。 |
| <a name="td-i118"></a>I118 登录表单已确认文件，接收正文时暂时禁用发送键 | `desktop-after-input-*` 分开核对文件身份和按钮可用性。短暂禁用后可继续或取消，同名替换仍须阻止。 |
| <a name="td-i119"></a>I119 原生文件选择器在表单外，选中或清空时按钮状态可能落后 | [draft-edge](tests/draft-edge.cjs) 检查通过 `form` 关联的选择器。选件当下先禁发，清空后允许新的动作。静默修改、插入后才到的文件、其他表单和纯空白正文分别核对。 |
| <a name="td-i120"></a>I120 登录网页首次加入两份文件后停发，两个预览随后均可见 | 登录页会先显示仅有移除按钮的占位，再换成新的进度节点，最后换成预览。旧逻辑在第二步误判换件。只放行同一上传区、同一位置、名称唯一、移除标签完全匹配的一次占位转进度。就绪仍须核对原生预览。用 `desktop-first-upload` 和 `desktop-reverse-completion` 验证次序、正文及另一稿。二次换进度、同后缀换件、换区、换序、占位替换均停发。不得凭文件名放行或自动再发。 |

## 界面与操作

[此前的界面记录](https://github.com/haohongfei2001-png/turndeck/blob/479b1e4f728fc0fab0cf24e7eb14249de80e0b11/ISSUE_CENTER.md#4-版界面修复)保留历史证据。以下只复验仍有影响的操作。

| 复现条件 | 当前应有结果 |
| --- | --- |
| 390 像素窄窗聚焦问题时，原文图标与焦点线重叠 | [question-surface](tests/question-surface.cjs) 检查独立按钮的命中区、字形净空与聚焦前后高度。超长问题展开后，原文与收起操作均可点击。 |
| 仅当前题有底色，相邻长问连成一片 | 每条已发问题独立成气泡。未悬停仍分得开，右侧标记指向当前题。展开、收起长问题只改变原文显示。 |
| 核对操作消失曾使「新草稿」下移约 38 像素，松手落空 | 用 [draft-edge](tests/draft-edge.cjs) 验证等待核对时点一次即可新增独立空稿，原稿不变，随后只提交新稿一次。关联 [I85](#td-i85)。 |
| 空稿输入首字、写满首行、开第二稿，新增和附件曾互换位置 | [composition](tests/composition.cjs) 核对共用新增位置稳定。每稿左下添加附件，右下发送。悬停和删除键显现不改变文字换行。 |
| 在半句回答旁写长稿，旧放大操作会撑宽问题栏、迫使回答重排 | [editing](tests/editing.cjs)只改变必要高度，长稿在原宽度滚动。核对阅读原句、选区、删除撤销和第一下点击，不再验单独放大模式。 |
| 长文件名丢后缀，切换语言把元信息和状态改为「待上传」 | [materials](tests/materials.cjs)可辨名称、类型、大小和归属，拖入指向实际目标，上传中切语言不改状态。加引文后，能放下整稿时一并显示引文、正文与工具，别稿选区保留。 |
| 访客页允许照片、限制文件。原生照片已出现却未被识别，慢预览可能被误判为失败 | [I70](#td-i70) 同时验证两稿任意一稿实收。等待原生照片时允许取消，拒绝的普通文件不能丢件发文字。验照片回显、题卡材料与未发稿。 |
| <a name="td-i102"></a>I102 原生菜单显示已打开，实际落在屏幕外 | [desktop-input](tests/desktop-input.cjs) 检查祖先有位移、菜单异步打开时的锚点，网页上实查菜单位置与点击命中。 |
| <a name="td-i103"></a>I103 录音控件被挡、启动停留在准备阶段或把语音按钮当成发送 | [dictation](tests/dictation.cjs) 和 [materials](tests/materials.cjs) 复现登录页从启动到听写再直接空闲的过程，分栏不应提前退出。核对取消、迟到转写、撤销及输入冲突。甲发起后继续写乙，结果只进甲，不发任何一稿。 |
| 网页按钮与「更多」重叠，缩窗导致菜单焦点丢失 | 实点原生引用只执行一次，不触发扩展菜单。可见菜单项变化时键盘仍可继续选择。 |
| 短窗同时查找、多行输入和用配置时裁切发送键 | 在[precision](tests/precision.cjs)下核对一两稿、三四稿及更长输入。长配置可换行，正文滚动时发送键仍可实点且不遮字。 |

## 早期回归

[I01–I60 的原始记录](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i60)保留在历史提交。继续使用与现行范围相符的测试。[I49 长对话拖宽](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i49)在 60 Hz 前台通过本地拖宽复验。用 [resize-motion](tests/resize-motion.cjs) 验证屏外卡片宽度稳定、回到屏内恢复实际换行与展开按钮。高刷新率、真实长会话与高频输入呈现由 [TD-007](TASK_CENTER.md#td-007) 继续跟进。同一问题沿用原编号，新问题接续未用编号，不按版本复制。
