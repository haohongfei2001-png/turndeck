# Turndeck 问题中心

这里维护已经复现的产品缺陷。按[设计中心](DESIGN_CENTER.md#验收与收敛)核对应该发生什么，按[审美中心](AESTHETIC_CENTER.md#判断设计品质的能力)检查实际看到的内容、动作和反馈。尚未证实的风险、专项进度及既有回归见[任务中心](TASK_CENTER.md)。

## 0.1.4 复验结果

2026-12-27，[0.1.4 开发预览 832ad92](https://github.com/haohongfei2001-png/turndeck/commit/832ad92db79b6277b6cd1cea1b3a7bd3313053fd) 集中修复首轮 20 项问题。按下列复现场景复验，P0 两项、P1 九项、P2 九项均通过。本轮清单中没有待修项。

各条「已验证」指 Mac 上 Chrome for Testing 153 在临时配置中加载完整扩展，用合成对话验证列出的故障和反例。可用 `npm test` 运行[回归套件](tests/browser.cjs)。真实 ChatGPT 访客页另验了手动发送、读写并行、返回原对话、查找、收栏与窄窗往返。登录后页面、具体设备和长时间使用的覆盖范围见[任务中心](TASK_CENTER.md#当前基线)。

## 0.1.3 首轮审查记录

2026-12-27 首轮审查在 0.1.3 开发预览中复现 **20 项**。先保护未发送的文字，再确保用户知道哪条消息发出、哪条回答真的到达，之后处理阅读中断和局部精修。

| 影响 | 本轮发现 | 修复时一起检查 |
| --- | --- | --- |
| P0 · 2 项 | [切换会话时串写或丢字](#td-i01)、[读取失败后覆盖旧稿](#td-i02) | 按[草稿与输入](DESIGN_CENTER.md#草稿与输入)核对写入对象和旧稿读取结果。 |
| P1 · 9 项 | [提交和未读](#td-i03) I03–06、[问答对应](#td-i07) I07–08、[阅读和操作](#td-i09) I09–11 | 按[问题栏](DESIGN_CENTER.md#问题栏)和[阅读区](DESIGN_CENTER.md#阅读区)要求，区分提交、生成、到达和已读。 |
| P2 · 9 项 | [布局与动画](#td-i12) I12–14、[草稿与列表](#td-i15) I15–17、[原文和状态可读性](#td-i18) I18–20 | 对照[响应式与细节要求](DESIGN_CENTER.md#响应式视觉与细节)，检查动画中途、极端尺寸和减少动效。 |

### 首轮复现环境

- 本轮基于 [main 的 d83c0ab](https://github.com/haohongfei2001-png/turndeck/commit/d83c0ab93489364043babf447b11ac4ebe882ab4)。Mac 隔离构建的内容脚本与先前真实访客验收构建逐字节一致。[原有 13 组测试](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/tests/browser.cjs)本轮全部通过。下列条目来自改变条件后的补充测试。
- 在 Mac 的 Chrome for Testing 153 中加载完整 MV3 扩展，使用临时配置和[仓库合成对话](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/tests/fixture.html)。拦截网页请求，不向真实账号发消息。常规复现从三轮中文对话进入分栏。涉及补载、延迟、存储故障或特殊网页结构时，条目写明了额外条件。坐标和尺寸均为 CSS 像素。
- **优先级按触发后的后果划分。** 两项 P0 均在指定边界下复现，不能据此推断真实账号已经丢稿或发生泄露。实际线上触发频率、登录态网页结构及系统辅助技术仍需专项核验。既有[真实访客记录](TASK_CENTER.md#当前基线)仅覆盖列出的正常场景。
- 复核脚本名对应开发机仓库内 `.local/issue-audit-d83c0ab/tests/`，从该隔离构建根目录执行，例如 `node tests/frames.cjs`。这些是定位用的本地探针，公开复现以条目中的条件和固定版本链接为准。0.1.4 已将回归用例纳入仓库。

## P0 草稿丢失与对话隔离

<a name="td-i01"></a>

### TD-I01 切换对话时新输入可能丢失或写回旧对话

**已验证**　·　TD-002、TD-005、TD-011　·　复核脚本 `add.cjs`、`transactions.cjs`

**0.1.4 结果**　网址先变、页面节点未更新时旧编辑区立即关闭，旧控件不能把输入和新增操作写回。返回和刷新后原对话保留最后一次有效编辑，另一标签页为空。另验连续删除两次再撤销。 [lifetime.cjs](tests/lifetime.cjs)

在 A 保存一份草稿。用 `pushState` 切到 B，暂不更新网页节点。120 ms 后旧框仍能编辑。此时改写文字，再让网页更新，B 为空，A 仍是旧内容，新输入消失。若改写后先点「＋」，B 仍为空，返回 A 并刷新，读到的却是切换后输入的文字。两条路径均未发送。

[输入监听](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L535-L549)发现路径不同就返回，界面却仍可操作。[新增草稿](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L217-L219)触发的[整组保存](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L459-L470)还在用旧会话键。在这个窗口期，单独的地址变化未触发[页面检查](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L1070-L1100)。

**复验**　切换开始就隔离旧编辑区。分别在路径先变、页面先变和快速往返时测试输入、新增、删除及撤销。刷新两边核对原稿和新文字的归属，不吞字、不跨会话写入。

<a name="td-i02"></a>

### TD-I02 恢复草稿失败后继续写会覆盖原稿

**已验证**　·　TD-002　·　复核脚本 `transactions.cjs`

**0.1.4 结果**　在扩展后台注入读取失败，确认旧稿未被新稿覆盖。先点重新读取再刷新，甲、乙两份都在。再让读取失败一次，写丙后直接刷新，存储恢复可用时三份都在。持续写入失败时新文字只能留在当前页。 [recovery.cjs](tests/recovery.cjs) · [session.cjs](tests/session.cjs)

在同一标签页保存 A，核对扩展会话存储中有 A。刷新时仅让该键的 `storage.session.get` 读取失败一次。底层仍有 A，界面却给出可写空框且无警告。恢复正常读写，写入 B 再刷新，存储和界面都只剩 B。

[后台读取](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/extension/session.js#L7-L13)用 `null` 表示失败，[载入逻辑](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L472-L485)把失败当作没有草稿，随后[保存](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L459-L470)替换整组内容。

**复验**　区分读取中、确实为空与读取失败。异常期间不覆盖未读出的旧稿，保全用户新写的内容并能恢复。用多稿、空会话和正常刷新交叉验证，无需引入永久存储。

## P1 发送、问答绑定与阅读操作

<a name="td-i03"></a>

### TD-I03 补载的同文旧问题会被当成发送成功

**已验证**　·　TD-003　·　复核脚本 `transactions.cjs`、`confirm.cjs`

**0.1.4 结果**　确认时核对会话、消息位置和原文。前插同文旧问或代码缩进不符都不清稿。连续两次主动发送同文问题，分别确认成功。 [sending.cjs](tests/sending.cjs) · [ack.cjs](tests/ack.cjs)

写入 A，拦住原生表单提交，同时在对话最前面插入一对新 ID 的历史问答，旧问题同为 A。发送计数为 0，尾部仍为 `turn-6`，原生框还留有 A，扩展却清空了草稿和会话存储。

[确认逻辑](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L630-L665)在所有新出现的 ID 中寻找同文问题，没有限定本次提交后的新增位置。

**复验**　补载历史、同文旧问、重建节点均不能单独确认成功。真正连续手动发送两次相同问题时，两次都能准确识别，只移除相应草稿。

<a name="td-i04"></a>

### TD-I04 退出再进入会丢掉正在发送或等待回答的状态

**已验证**　·　TD-003、TD-005　·　复核脚本 `transactions.cjs`、`confirm.cjs`

**0.1.4 结果**　关闭分栏不撤销已提交的动作。重进后等待状态仍限制下一次发送，迟到的确认只移除对应且未修改的稿件。回执到达前改写的草稿仍在。 [ack.cjs](tests/ack.cjs) · [waiting.cjs](tests/waiting.cjs)

原生按钮已点击，延后显示回执。此时按 Esc，待页面收到 A 并完成回答再进入，A 仍是可发送的草稿。手动重试后发送记录从 `[A]` 变成 `[A,A]`。另一条路径中，只先追加问题 A，尚无回答或生成信号，B 本来被锁定，退出再进入后测试页却收到了手动提交的 B。

[发送确认](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L621-L664)依赖分栏仍打开，[退出](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L967-L1001)清掉等待与提交状态，[重开](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L949-L964)只重新检查即时生成信号。未观察到自动重发。

**复验**　覆盖点击前、点击后、回执后、停止和明确失败。关闭视图不能取消对已提交动作的核对。晚到回执能正确处理，结果未知时保留文字并解释状态，等待中可编辑 B，不能提前发出。

<a name="td-i05"></a>

### TD-I05 发送未确认时先显示正在回答再静默退出

**已验证**　·　TD-003、TD-008　·　复核脚本 `add.cjs`、`frames.cjs`

**0.1.4 结果**　网页没有确认时不会提前显示正在回答。超时返回原对话后，无需悬停就能读到未确认、已留稿和核对提示。刷新后须主动选择才会再次提交同文。 [boundaries.cjs](tests/boundaries.cjs) · [sending.cjs](tests/sending.cjs)

让表单清空原生输入但不追加消息。发送计数为 0，等待时却显示「正在回答，可继续写」。轮询结束后自动回到原页面，草稿保留，失败说明只在入口的 `title` 中。入口无可见提示，可访问名称仍是「按问题阅读 · Turndeck」。

[状态栏](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L557-L590)把提交、等待和生成合用一种文案。[超时处理](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L670-L674)只改悬停说明。

**复验**　清楚区分提交中、等待回复、生成中和结果未知。鼠标不悬停、仅用键盘也能获知未确认、草稿保留及检查原对话的办法。成功路径不增加确认步骤。

<a name="td-i06"></a>

### TD-I06 回答还没到就提醒未读，真正到达后反而漏报

**已验证**　·　TD-006、TD-008　·　复核脚本 `waiting.cjs`、`load.cjs`

**0.1.4 结果**　只出现问题时等待超过五秒，重进仍有等待提示，尚无未读标记。离开该题后回答到达，收栏和窄窗仍能看到提示。停止生成后可手动发送下一条，查看回答后清除未读。 [waiting.cjs](tests/waiting.cjs)

在 83 轮中读第 36 问，仅追加第 84 问。仍只有 83 个回答，却出现「新回答 ↓」。点进去，等待提示约 4.8 秒后消失，回答区仍为空。若在回复到达前回到旧题，第 84 答到达时未读为 0，入口也不再出现。同帧追加一问一答能正常提示。

[新增判断](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L1037-L1055)绑定问题出现，[选题](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L822-L829)立即清除未读。[等待状态](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L817-L820)使用了[短时通知](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L454-L458)。

**复验**　等待时持续显示真实状态，收栏和窄窗也有解释。只有实际到达且未读的内容才提示。分别检查先问后答、同步到达、守在当前题、提前离开和停止生成，不抢走旧回答。

<a name="td-i07"></a>

### TD-I07 上一轮工具结果混入下一轮回答

**已验证**　·　TD-004、TD-005　·　复核脚本 `reading.cjs`

**0.1.4 结果**　已识别的工具和思考内容随所属问题显示，切题后不串入另一答。隐藏分支不生成卡片，引用等原生控件可用。遇到未知的独立消息，退回完整原对话。 [pairing.cjs](tests/pairing.cjs)

第三轮后插入可见的 `section[data-turn="tool"]`，再追加第四轮。选第四题，同时看见第三轮工具输出 `turn-7` 和第四答 `turn-9`。这里验证的是独立工具节点这一结构，当前线上使用哪些结构仍需核验。

[收集轮次](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L373-L391)只分配 user 和 assistant，[显隐](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L808-L821)未处理其余可见节点。

**复验**　能可靠判定归属的内容跟随所属回答。遇到归属不明的独立内容保留原生视图，不能简单隐藏所有未知节点。回测工具、引用及其原生操作。

<a name="td-i08"></a>

### TD-I08 原生问题已经更新，卡片仍把新回答配给旧问题

**已验证**　·　TD-004、TD-005　·　复核脚本 `reading.cjs`

**0.1.4 结果**　直接修改原问题的文字节点后卡片同步更新。替换回答、切换分支和重建页面时保住草稿。重新生成的答案从开头读，原答案正常续写不重置位置。 [pairing.cjs](tests/pairing.cjs) · [history.cjs](tests/history.cjs)

选择首题，只修改原生问题文本节点和回答标题的 `Text.data`，保留父节点和 ID。600 ms 后右侧已显示新回答，左侧仍是旧题。再向页面添加无关元素，卡片才刷新。

[页面观察](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L1070-L1087)仅覆盖子节点和部分属性变化，未捕获问题原地改字。

**复验**　同节点改字、整段替换、历史编辑后，卡片、查找和回答保持一致。对照长回答逐字生成，不因监听问题改字而逐字重扫整段回答。

<a name="td-i09"></a>

### TD-I09 上方图片后加载时正在读的段落跳走

**已验证**　·　TD-006　·　复核脚本 `load.cjs`、`reading.cjs`

**0.1.4 结果**　对准同一段文字，上方加载 600px 图片、切题再返回、移除图片后偏差均小于 3px。另验补载历史、回答续写、原生重绘和返回原对话。 [boundaries.cjs](tests/boundaries.cjs) · [history.cjs](tests/history.cjs)

1280 × 800，首答滚到 700 px，在首段前插入高 600 px 的图片。分栏中第十段顶边从 111.5 移到 711.5 px，切题再回来仍在下方。相同内容关闭分栏后，浏览器把滚动值从 700 调到 1300，段落顶边始终是 175.5 px。

[阅读样式](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/extension/page.css#L8-L14)禁用浏览器滚动锚定。[恢复逻辑](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L407-L440)在宽度不变时沿用旧像素位置。

**复验**　上方图片、公式或表格晚加载、缩起时，读到的句子保持在原视线附近。切题往返仍能找到它。对照用户主动滚动、末尾生成及宽度变化，不能反向拉回。

<a name="td-i10"></a>

### TD-I10 收起问题栏后恢复按钮挡正文并截获点击

**已验证**　·　TD-006、TD-008　·　复核脚本 `layout.cjs`

**0.1.4 结果**　恢复按钮有独立空间。在 900 × 760 收栏并滚动后，原引用按钮左侧仍命中原生操作，随后可恢复分栏。 [lifetime.cjs](tests/lifetime.cjs)

900 × 760，原生栏宽 148 px。收起问题栏，恢复按钮占 x=160–194，标题从 x=172 开始。滚到 53 px，点原生「查看引用」左侧内部坐标 (187, 78)，引用计数仍为 0，问题栏却重新打开。1300 px 宽时没有这处重叠。

[恢复按钮](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L156-L158)固定在左缘，[布局计算](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L872-L892)在收起后未给它预留安全区域。

**复验**　在窄宽临界点、宽屏、滚动和缩放时检查标题、链接、引用按钮及其实际命中区域，原生点击只触发原生动作，恢复入口始终可用。

<a name="td-i11"></a>

### TD-I11 窄窗抽屉打开后焦点留在遮罩后方并意外退出

**已验证**　·　TD-008、TD-010　·　复核脚本 `layout.cjs`

**0.1.4 结果**　打开窄窗抽屉后焦点落在可见问题，Tab 和反向 Tab 在抽屉内循环，点关闭或按 Esc 后回到入口。离屏原输入框不会截获焦点。 [layout.cjs](tests/layout.cjs) · [lifetime.cjs](tests/lifetime.cjs)

700 × 620，点击「选择问题」。焦点仍在底层入口，按 Tab 先到遮罩背后的笔形按钮，再经过原生导航和引用，落到原生输入框后退出分栏。1200 × 620 下点击原生「查看引用」再按一次 Tab 也会退出。

[开合逻辑](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L899-L909)没有将焦点移入抽屉。[原生输入区](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/extension/page.css#L54-L62)仅移到屏外，仍在 Tab 顺序内，[聚焦](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L1101-L1103)触发退出。

**复验**　打开时焦点可见，Tab 和 Shift+Tab 不穿透遮罩或进入离屏控件。Esc 关闭后回到发起入口。主动使用原输入框、正常发送和原生键盘操作仍可用。

## P2 连续交互与可读性

<a name="td-i12"></a>

### TD-I12 展开长问题时下一张卡片压住原文

**已验证**　·　TD-009、TD-006　·　复核脚本 `frames.cjs`

**0.1.4 结果**　五行问题在三行和全文间切换不改变选题。展开、收起各采样 12 帧，邻卡间距均在 8–11px 内，操作按钮未越界。 [layout.cjs](tests/layout.cjs)

1280 × 860，展开夹具第二题，逐帧测第三张卡顶边与第二张卡底边的距离。正常间隔 10 px，展开起始重叠 84 px，20 ms 仍重叠约 65 px，收起起始反而留白 104 px。155 ms 后都恢复为 10 px。开启减少动效后无此重叠。

[展开动画](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L703-L723)既改变本卡高度，又按同一高度差平移后续卡片，位移被计算两次。

**复验**　检查展开、收起及中途反向操作的中间帧。相邻卡不相压、不突然拉开，连续点击不选错题，减少动效时保留即时切换。

<a name="td-i13"></a>

### TD-I13 原生历史栏过渡期间问题栏与正文短暂错位

**已验证**　·　TD-006、TD-009　·　复核脚本 `layout.cjs`

**0.1.4 结果**　把合成页面的原生侧栏开合设为 280ms，两条接缝逐帧偏差均小于 2px。另在访客页连续检查八帧恢复间隙均为零。登录后的历史栏动画仍需实测。 [lifetime.cjs](tests/lifetime.cjs)

1200 × 760，给测试页历史栏设置 280 ms 线性宽度过渡，148 → 56 → 148 px。逐帧测量时，两方向分别出现约 71 px 的内容重叠和 77 px 的错位，末帧均归零。这里改变的是原生历史栏，原有 TD-R01 中分栏自身的恢复验证仍有效。

[侧栏事件](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L1070-L1077)与[过渡结束处理](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L1096-L1098)主要在首尾重算，无法覆盖持续变化的边缘。

**复验**　在有动画、无动画和中途反向开合时分别测两道边缘。没有可见侵入或空隙，阅读锚点不跳。还需按真实网站的侧栏实现核验。

<a name="td-i14"></a>

### TD-I14 矮窗同时查找和放大编辑时展开的题目完全被遮住

**已验证**　·　TD-006、TD-009　·　复核脚本 `details.cjs`

**0.1.4 结果**　700px 宽、340／400／500px 高时，同时查找、展开原文和放大二十行草稿，仍能读到题目，收起和发送按钮都在各自可见区域。 [boundaries.cjs](tests/boundaries.cjs)

700 × 400，查找「日落」，展开命中问题，输入 20 行草稿并放大编辑。问题列表滚动 45 px 后，列表高度仅 48 px，固定的「收起」区和底部遮盖占满可视区，题目一行也看不到。高度改为 500 px 后能看到两行。

[列表最小高度](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L82-L84)、[吸底收起区](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L108-L114)和[放大编辑区](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L177-L178)同时挤占有限高度。

**复验**　在仍支持分栏的最小高度、查找、长稿与展开同时存在时，可以辨认问题、选择答案和收起原文。空间不足时允许安全让位，保住草稿、光标和选择。

<a name="td-i15"></a>

### TD-I15 折叠多份草稿时空白首稿掩盖后面的非空草稿

**已验证**　·　TD-002、TD-010　·　复核脚本 `details.cjs`

**0.1.4 结果**　折叠首份空白、后两份有字的草稿时，数量和两份正文预览都可见。点击后聚焦第一份有字的稿件，顺序和内容保留。 [layout.cjs](tests/layout.cjs)

依次写 A、B、C。清空 A 但不删除，点「收起其他草稿」。界面只显示「草稿　空白草稿」和 C，B 没有任何提示。重新展开仍能找回 B。

[折叠预览](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L559-L569)只读取第一份，却隐藏了末份以外的全部草稿。

**复验**　首份为空、首份有字、多个非空和全部为空都能判断是否还有未写完的内容。展开仍保持各稿顺序、文字及正确发送对象。

<a name="td-i16"></a>

### TD-I16 补载早期历史后问题列表换成了另一批内容

**已验证**　·　TD-006、TD-007　·　复核脚本 `load.cjs`

**0.1.4 结果**　先向 60 轮对话前插 20 轮，再把所选题滚出视野并前插 8 轮。两次列表位置偏差均小于 2px，正文保留原位置。 [history.cjs](tests/history.cjs)

1280 × 800，83 轮里选中 `Question 31`，在列表前补入 20 轮历史。列表滚动值仍为 1478，首个完整问题从 `Question 25` 变成 `Question 5`，选中卡顶边由 367.6 移至 1387.6 px。当前回答没换，但问题已离屏。

[列表样式](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L82-L84)关闭滚动锚定，[重排](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L782-L806)时没有保住可见问题的位置。

**复验**　在列表顶部、中段、末尾及浏览未选中问题时前插历史，原可见问题和相对位置应保持。尾部新问仍按用户当前浏览状态处理。

<a name="td-i17"></a>

### TD-I17 清空查找词后列表回到顶部，当前问题从视野消失

**已验证**　·　TD-006、TD-010　·　复核脚本 `reading.cjs`

**0.1.4 结果**　查找前列表滚至 412px，未换题时删空或关闭查找可回到原处，关闭后焦点回到问题列表。 [layout.cjs](tests/layout.cjs)

同样的 83 轮对话，选第 36 问，列表滚动值 1529。查找 `Question 19`，手动删空关键词，列表回到 0，选中卡离屏，右侧仍是第 36 答。点关闭查找后才回到选中卡附近，滚动值 1219。

[输入处理](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L268-L272)对空词也强制回顶，[关闭按钮](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L229-L231)只滚到选中卡。

**复验**　没有主动选新题时，删空、点关闭和 Esc 都能回到查找前所看的列表位置，正文不动。若用户主动选了命中题，则保留新选择。

<a name="td-i18"></a>

### TD-I18 结构化换行在问题卡和查找中被拼成一行

**已验证**　·　TD-004、TD-009　·　复核脚本 `semantics.cjs`、`load.cjs`

**0.1.4 结果**　换行元素、块级元素与普通文字混排时，四行原文仍分四行。过滤原生按钮文案，保留代码缩进，并复验纯附件问题。 [pairing.cjs](tests/pairing.cjs) · [sending.cjs](tests/sending.cjs)

原生问题用 `foo<br>bar<div>baz</div>test` 显示四行，卡片内容变成 `foobarbaztest`。查找不存在的连续词 `foobar` 也会命中。改用包含换行符的纯文本则能保留四行，查找同词命中 0 次。该问题可能改变代码和分段提问的含义。

[提取原文](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L369-L372)使用 `textContent`，没有重建换行和块级边界，[查找](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L252-L264)沿用同一字符串。

**复验**　对照换行符、`br`、块级元素、中文列表及代码缩进检查原文、前三行、展开和搜索。不得把相邻两行拼成不存在的词，也不能把原生按钮文案拼进问题。

<a name="td-i19"></a>

### TD-I19 减少动效时卡片不能区分生成中与已完成未读

**已验证**　·　TD-008、TD-009　·　复核脚本 `semantics.cjs`

**0.1.4 结果**　关闭动效后，等待或生成用空心标志，未读用实心标志。回归检查生成、停止、未读和已读之间的说明文字及收栏、窄窗提示。 [waiting.cjs](tests/waiting.cjs)

打开减少动效，留在首答并发一问。对比生成期间和完成后，卡片都是同一个实心蓝点，动画均为 `none`、不透明度均为 1。浏览器可访问树两次都只读出同一问题名。宽窗底部另有全局生成说明，无法在卡片上判断具体状态。

[圆点](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L118-L121)只靠呼吸动画区分状态，[减少动效](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L184)关闭动画，[卡片更新](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L796-L801)主要切换 CSS 类。

**复验**　关闭动效时仍能看出哪一问正在生成、哪一问已完成未读。可访问名称或描述提供等价信息，不打断当前输入。覆盖多个未读及选中生成中问题。

<a name="td-i20"></a>

### TD-I20 浅色模式的提问与查找提示字对比不足

**已验证**　·　TD-009、TD-008　·　复核脚本 `layout.cjs`

**0.1.4 结果**　查找和输入框的浅色提示字改为 #646d7d，白底对比度由 3.92∶1 提高到 5.22∶1，两个控件都通过浏览器计算样式检查。深色配色维持 5.65∶1。 [layout.cjs](tests/layout.cjs)

1200 × 760，取「查找问题」14 px 和「继续提问…」15 px 的实际占位文字与背景。浅色 `#798191` 对白底为 3.92∶1，低于审美中心普通文字 4.5∶1 参考值。深色 `#9ca4b4` 对 `#282b33` 为 5.65∶1。

[颜色变量](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L45-L53)与[占位文字](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L124-L130)共用次要色。问题限于这两处提示字。

**复验**　在实际浅色背景达到普通文字参考值，检查深色、聚焦和输入后层级。保留提示与已输入文字的差异，避免连带加重所有弱化图标。

## 维护与结案

- 同一根因出现更多触发路径，在原编号下补证。按[任务中心的优先级定义](TASK_CENTER.md#当前基线)调整影响级别，任务行只关联编号。换版本保留未结项，开头统计保留为首轮审查快照。
- 待修 → 已修待验 → 已验证。标注修复提交、实际环境、原路径和反例结果。若仍缺直接相关的实测，写明缺口。误报或重复项注明依据和去向。
