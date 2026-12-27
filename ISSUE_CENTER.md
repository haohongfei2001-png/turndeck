# Turndeck 问题中心

这里维护已经复现的产品缺陷。按[设计中心](DESIGN_CENTER.md#验收与收敛)核对应该发生什么，按[审美中心](AESTHETIC_CENTER.md#判断设计品质的能力)检查实际看到的内容、动作和反馈，按[性能与体验中心](PERFORMANCE_CENTER.md)核对响应和连续状态。尚未证实的风险、专项进度及既有回归见[任务中心](TASK_CENTER.md)。

<a name="v1-open"></a>
## 1 版待解决问题

2026-12-27，按[1 版任务](TASK_CENTER.md#v1-work)复核。**先处理 [I61 隐藏稿误发](#td-i61)**。I61–I66 已用 Mac 上独立 Chrome for Testing 153、完整 MV3 扩展和[本地合成对话](https://github.com/haohongfei2001-png/turndeck/blob/d065c28920111080306370360727b80fe94f76fd/tests/fixture.html)复现。[1 版构建 d065c289](https://github.com/haohongfei2001-png/turndeck/commit/d065c28920111080306370360727b80fe94f76fd)的四个运行文件与开发包逐个校验一致。网页请求在本地拦截，表单记录只证明扩展的行为，不代表在线服务实际接收、并发生成或分叉。I67 的证据范围另列。旧版测试通过不覆盖以下新增条件。

<a name="td-i61"></a>
### TD-I61 切稿后「仍要发送」会提交已经隐藏的甲稿

**P0 · 待修 · TD-003、TD-014、TD-015**　用户只能看到乙，按钮却提交了甲。会发出用户未打算再次提交的文字或材料。0 版和 1 版均可复现。修复前不要使用公共重试按钮。

1. 新建甲、乙两稿。提交甲，让本地表单接收并清空原框，暂不回显。等待扩展判为未确认，重新进入分栏，恢复测试表单。
2. 再对甲按 Enter，出现「仍要发送」。只点乙，不输入文字，收起其他稿。
3. 确认只有乙可见。原重试仍可操作，点击后表单新增记录为 `["甲稿"]`。此时应为 `[]`，也不应转发乙。

**原因。** [公共重试](https://github.com/haohongfei2001-png/turndeck/blob/d065c28920111080306370360727b80fe94f76fd/src/content.ts#L1731-L1750)持有原稿，核对文本和会话却未核对切稿、折叠后的可见对象。用同文做风险提示也无法区分不同草稿和引文。

**结案条件。** 重试附在对应稿上，绑定该次提交和材料。切稿即失效，即便没有输入、折叠后展开或改字还原。指针、键盘、失效节点和迟到回调都不能产生新提交。分别覆盖同文不同引文、删除撤销、换附件、切账号或会话、旧稿读取失败及确认晚到。随后明确发乙只有乙，甲仍可核对。尚未确认的甲经重新核对再主动提交，最多一次。检查两稿实际文字、材料和表单次数，不能只验按钮消失。扩充[同文与防重回归](https://github.com/haohongfei2001-png/turndeck/blob/d065c28920111080306370360727b80fe94f76fd/tests/draft-edge.cjs)，再以完整扩展复验。

<a name="td-i62"></a>
### TD-I62 窄窗点笔后正文失去操作能力

**P1 · 待修 · TD-006、TD-009**　700 × 800 窗口中打开长答，点笔写稿。[选题与写稿](https://github.com/haohongfei2001-png/turndeck/blob/d065c28920111080306370360727b80fe94f76fd/src/content.ts#L655-L662)共用模态抽屉。实测抽屉宽 356 px，遮罩宽 700 px。正文还有 1162 px 可滚，在正文上滚动 430 px 后滚动值仍为 0，点击正文则收起编辑区。

**复验。** 点笔只展开底部当前稿。触控板或滚轮滚正文、选字、复制后稿仍在且可接着写。主动选题才能打开列表。宽窄拖动、缩放、原生侧栏开合、放大再缩回保住读点和光标。

<a name="td-i63"></a>
### TD-I63 两页关闭后稿件配错读点，另一组只能再开一页找回

**P1 · 待修 · TD-002、TD-020**　同账号同对话，A 读第 3 答写甲，B 读第 80 答写乙，再到 A 阅读，先关 B 后关 A。首次重开得到第 3 答和乙，再开一页才得到第 3 答和甲。两份文字都在。[草稿按页占用](https://github.com/haohongfei2001-png/turndeck/blob/d065c28920111080306370360727b80fe94f76fd/extension/session.js#L74-L101)，[读点按整场对话取最近记录](https://github.com/haohongfei2001-png/turndeck/blob/d065c28920111080306370360727b80fe94f76fd/extension/session.js#L134-L153)。

**复验。** 一个页面能分别找回甲配第 3 答、乙配第 80 答和各自段落。换关页顺序、重启、明确消息链接、单稿过期、仍有其他页编辑时不混稿、不覆盖。续读不改变提问对象或添加引文。

<a name="td-i64"></a>
### TD-I64 同一对话的两个页面能在前一次生成未结束时先后提交

**P1 · 待修 · TD-024、TD-019**　两个标签页打开相同合成账号、工作区和对话。在一页发送乙，表单仍显示生成中，另一页发送甲。两页各记录一次提交且都处于处理中。[发送检查](https://github.com/haohongfei2001-png/turndeck/blob/d065c28920111080306370360727b80fe94f76fd/src/content.ts#L1731-L1750)只查本页，存储写入的串行处理不限制跨页发送。

**复验。** 两页同点或先后点，合计原生提交恰好一次。另一页可编辑且不排队。完成、停止、页面异常关闭、切账号、休眠和断网后核对原生状态与配置再解锁，待用户再次主动发送。不同对话互不阻塞。

<a name="td-i65"></a>
### TD-I65 最新稿的第一段引用被第二段静默替换

**P1 · 待修 · TD-013**　依次创建 A、B，回到 A 编辑。选第 3 答「月球上的白昼」主动引用，再选第 1 答「光在空气中的散射」引用。[引用写入](https://github.com/haohongfei2001-png/turndeck/blob/d065c28920111080306370360727b80fe94f76fd/src/content.ts#L1501-L1542)后 B 仅剩第二段，未提供替换选择，原稿文字仍在。

**复验。** 首次仍直接进最新可编辑稿。原生可靠支持多段时核对顺序和实际提交，否则先保留首段，由用户决定替换或取消。覆盖取消后编辑、先发 A、原生能力消失和版本变化，不丢正文、原段或阅读位置。

<a name="td-i66"></a>
### TD-I66 原生输入框短暂移除会中断整页阅读和编辑

**P1 · 待修 · TD-005**　合成账号、对话与问答未变，读到 322 px，写入未发稿。只移除原生输入表单再放回。[页面检查](https://github.com/haohongfei2001-png/turndeck/blob/d065c28920111080306370360727b80fe94f76fd/src/content.ts#L2591-L2593)使分栏关闭，滚动值变为 0，表单恢复后分栏仍未显示。稿件仍在，未确认丢稿。

**复验。** 归属稳定时保留阅读、选题、复制和编辑，仅暂停不可用的提交能力。重建后不抢焦点、不补发。另测配置、引用、存储单项失效和身份不明，后者应安全退回原页。

<a name="td-i67"></a>
### TD-I67 原对话无法打开时，缺少独立清除本机恢复数据的入口

**P1 · 待修 · TD-011**　完整扩展的合成普通对话关页后，本机仍有一组草稿和一条读点，符合默认恢复规则。但[扩展清单](https://github.com/haohongfei2001-png/turndeck/blob/d065c28920111080306370360727b80fe94f76fd/extension/manifest.json)无独立操作或选项页，现有页面仅能逐稿移除，[后台](https://github.com/haohongfei2001-png/turndeck/blob/d065c28920111080306370360727b80fe94f76fd/extension/session.js#L115-L169)没有清除整场恢复数据和关闭持久保存的操作。原页不可达时无法主动清除。未对真实账号执行删除，不能据此断言远端删除后的实际结果。

**复验。** 无需打开原对话即可清除本机恢复数据。另验关闭持久保存后新稿不落盘，以及合成对话确认删除后各页与重启不恢复。归档、取消、删除失败、登出、离线和未能核实远端删除均不误清。其他对话与原生数据不受影响。

### 历史验收范围

**已撤销的旧要求。** 旧构建从第 80 问选第 3 问再选第 4 问会丢失返回入口，改选第 30 问再按返回只回到第 3 问。按[当前裁决](DESIGN_CENTER.md#产品规范)移除整套跨题跳转与回程，不修复或扩充路线，不做临时上下文查看。历史记录中涉及回箭头、可点击的新答提示的结论只代表当时构建。

## 正式版 0 基线

I01–I57 按下列场景完成修复和回归。I49 已减少重复测量，正常刷新率实屏下是否达到连续帧预算仍待验。I01、I06 的重开和补充反例沿用旧编号。旧审查中的「待修」及数量为当时的快照。真实设备、长期使用和未覆盖的服务分支在[任务中心](TASK_CENTER.md#本轮实现与核验)单独跟踪。

<a name="td-i56"></a>
### TD-I56 快速重开可能暂时取不到原稿，异常恢复会重复中间稿

**P1 · 已复验 · TD-002、TD-011**　关闭标签页时后台释放记录的速度慢于新页面读取，导致误以为没有草稿。另一个反例中，读取失败后把新稿从「editing」改成「next」再重试，会同时恢复两个版本和旧稿。逐稿清理过期数据时遗漏了异常编辑所属的页面标识。

将关页释放与本地读写串行处理。逐稿过期保留临时编辑所属页面，重排引文和未确认标记。[后台回归](tests/session.cjs)注入 45ms 释放延迟、单稿过期、同一页面连续改稿和配额异常。同页重试只补回旧稿，重载后仅最新编辑和旧稿各一份。另用[标签页回归](tests/local.cjs)核对独立稿件不合并。

<a name="td-i55"></a>
### TD-I55 登录态新版网页缺少入口，发送后分栏中断

**P1 · 已复验 · TD-001、TD-003、TD-004、TD-013、TD-016**　已登录桌面网页使用按轮分组的虚拟列表和新版输入框。原版找不到分栏入口。初步适配后，临时响应节点还会触发退出，引用按钮的外层文字和非编辑建议会干扰接收核对。

- 切换时跳过网页标记为非当前页的缓存主体和表单，再以当前问题气泡和所属轮次划分答案，保留该轮的过程节点，只有真实回答内容才能确认。没有可确认的归属就回原页。释放虚拟列表预先计算的整轮高度，切题时不重复堆高。
- 按网页实际控件核对发送、停止和原生引用。引用只归最新可编辑稿，发送其他稿不带引文。接续输入只排除已知非编辑建议，不改写网页已有内容。
- 在 Mac 已登录的 Edge 新建测试对话。先发送无引用的稿，再发送带引用的稿。修复临时节点后再次带引用发送，等待、生成、完成全程保留原答。刷新后四轮各自只显示对应回答，后两轮有原生引文，返回原页可见所有回答。接续输入和取消没有发问。[离线回归](tests/shell.cjs)另覆盖建议移除晚一拍、重复响应键、延迟正文、等待时编辑和接续提交确认。实测还观察到旧主页面和表单可能与新页面共存。回归将旧页放在前面，切走再恢复，确认旧框未变且新稿只在对应页出现。

## 0 版设计分支复验

2026-12-27，`design/reading-and-drafts` 基于 [3e73901](https://github.com/haohongfei2001-png/turndeck/commit/3e7390198a653dcc36128ea4a1a4745d5d9187a3)。以上设计成果已合入正式版 0，覆盖范围见[任务中心](TASK_CENTER.md#当前基线)。

<a name="td-i39"></a>

### TD-I39 输入首字就挤动问题栏

**P2 · 已验证 · TD-009**　空稿输入一个字就从 55px 跳到 87px，原来按是否为空切换整排工具。现在按文字与操作所需的实际宽度换行。[回归](tests/composition.cjs)检查首字、删空、两稿、主动换行、长链接、移入及缩窗后的发送位置和选区。

<a name="td-i40"></a>

### TD-I40 拖宽后找不到正在读的问题

**P1 · 已验证 · TD-006、TD-009**　长列表中把第 41 题放到中间再拖宽。先前只恢复滚动数值，前面各题改行后，该题从视口中部滚到上方数百像素外。现在保留卡片相对列表的位置。[回归](tests/focus-rail.cjs)也覆盖滚离选中题后缩窄，不能把用户强行拉回选中题。

<a name="td-i41"></a>

### TD-I41 离屏新回答提示拦截最后一题

**P1 · 已验证 · TD-006、TD-008**　保留上方未读回答，滚至底部，浮动的「新回答 ↑」会截获末题中心的点击。提示已移入编辑区上方独立的一行。[回归](tests/focus-rail.cjs)先用鼠标点末题正文，再点提示，分别检查实际到达的位置。

<a name="td-i42"></a>

### TD-I42 关闭查找、移除相邻稿或缩窗后焦点丢失

**P2 · 已验证 · TD-008、TD-009**　查找开着时转去写稿，按 Esc 会把焦点移回列表。移除一份稿或收起当前题所在的栏会让焦点落回网页。现在退出查找保留正在编辑的稿，移除稿件后回到相邻稿，缩窗时由底部选题按钮承接卡片焦点。[回归](tests/focus-rail.cjs)检查两种删除顺序、反向选区、继续输入和缩窗。

<a name="td-i43"></a>

### TD-I43 重连后仍显示离线，原生发送控件不可用时回退过慢

**P2 · 已验证 · TD-003、TD-008**　断网提交一次，重连后网页只给出语音按钮。旧提示仍在，受限速影响的 32 次轮询实测约 5 秒才回到原页。重连只撤下离线提示，仍由用户手动发送。等待原生发送按钮增加 1.5 秒的时间上限，超时在计时器下一次执行时回原页，不缩短已发消息的确认时间。[回归](tests/sending.cjs)检查原稿保留、重连零提交、拒绝误点语音和正常发送。

### 设计分支第二轮

基线 [8033839](https://github.com/haohongfei2001-png/turndeck/commit/803383936dbeaf4d42668292e7f292fb09588615)，已合入 0。分支中的 I53 与主线 I53 重号，前者在此续为 I57。另复验下方 I44、I45。

<a name="td-i57"></a>
### TD-I57 超长问题底部的文字也会收起问题

**P2 · 已复验 · TD-009**　展开超过一屏的问题，点击右下角「收起」左侧的渐隐文字会误收起。旧按钮覆盖整行。现在只有控件接收收起操作，渐隐背景不截获点击。另修从右向左排版时收起按钮遮挡末行，跟随文末的预留位置。[回归](tests/question-surface.cjs)实点文字与按钮，核对末行文字区域。

<a name="td-i54"></a>
### TD-I54 不同的长问题查找后只剩同一个句尾

**P2 · 已复验 · TD-009**　两道问题都以「请继续」结尾，命中前有句号或换行时，旧摘录截到空串。现在保留临近原文，摘录里的换行压为一个空格。[回归](tests/orient.cjs)区分「海面的反光」与「山谷里的雾」，再展开逐字核对原文。

## 正式版 0 复验

### [TD-I01](#td-i01) 补充反例 · 经过首页再换对话

**已复验**　·　TD-005、TD-010　·　[导航回归](tests/navigation.cjs)

在本轮加入自动分栏后的中间构建中，从 B 经过首页转向 A，地址已切换而对话正文和未标明归属的表单仍是 B。首页过渡清除了上一次有效页面的识别信息，分栏提前出现。隔离测试能复现旧稿与旧页面归属不确定时仍可见编辑器，没有点击发送。

保留最近一次可信的页面识别信息，切换地址时先隐藏旧输入，等到新正文和表单一致再恢复。相同脚本在修复前失败，修复后旧编辑框与入口均不可见，未产生提交，加载 A 后恢复 A 的原稿。归入原有 I01，不增加重复编号。

2026-12-27，[Turndeck 0 · f11a4be](https://github.com/haohongfei2001-png/turndeck/commit/f11a4be4bcc286359e646997aec8cc37e699ffc6) 集中修复第二轮 18 项新增问题与 I01、I06 两项重开问题。本轮 P0 两项、P1 九项、P2 九项均在下列场景通过。两轮累计 38 个独立编号，没有重复计算重开项。

复验在 Mac 的 Chrome for Testing 153 中加载完整扩展。下列故障均用合成对话、独立浏览器配置复验。原生接收器仅在测试页记录，不发送个人消息。真实网站访客、登录态及设备覆盖范围另见[任务中心](TASK_CENTER.md#当前基线)。下方旧版本的原因和数据保留供对照。

## 写稿等待与恢复

<a name="td-i53"></a>
### TD-I53 此前草稿读取不返回时无法继续写

**P1 · 已修，离线复验 · TD-002、TD-007**　2026-12-27，[主线 185d0f8](https://github.com/haohongfei2001-png/turndeck/commit/185d0f8c278d6695128b2fbd78eb2087fa43d533) 的页面脚本和完整扩展分别复现。用合成对话保存原稿，刷新，保持读取请求未完成。3 秒后能切到第二答，但没有输入框和重试入口。此前只处理了读取失败，未处理一直没有结果。

修复后，读取超过 350 ms 时开放本页编辑和重新读取，原请求仍有效。沿用此前的保护机制将新文字与未取回内容分开。旧稿或发送记录未取回时，发送须经明确确认。恢复不会自动发出。持续故障时不能承诺刷新或关页后保留本页文字。

Mac 的 Chrome for Testing 153 临时配置、完整扩展、同一反例。3 秒时可切到第二答、可写且可重试，解除延迟后新旧两稿同时保留。[存储回归](tests/recovery.cjs)另查原始发送状态未知、输入选区、恢复后的第一次输入与再次刷新。真实网站长对话和上屏速度另验。

## 0 版性能与体验复查

2026-12-27，以 [f85f597](https://github.com/haohongfei2001-png/turndeck/commit/f85f597d7789ea86cf164605c2c49ea13906f9dc) 为修改前基线。下述页面使用本地合成内容。线上对照与性能结论见[任务中心](TASK_CENTER.md#td-007)。

<a name="td-i48"></a>
### TD-I48 主题切换中途文字与卡片难以分辨

**P2 · 已修，合成页面通过 · TD-008**　在普通动效下从亮色切至暗色，逐帧读第二张卡的字色和底色。两者相向渐变，云端 Chromium 138 在约 61 ms 处的对比度仅约 1.19∶1，首尾静帧都正常。另见减少动效时分隔线伪元素仍延迟过渡。现在主题配色同帧切换，下一帧恢复常规反馈，减少动效覆盖伪元素。[复验](tests/theme-motion.cjs)连续五次反转，检查选中和未选中题目与稳态一致，动态切换减少动效后悬停反馈仍能恢复。

<a name="td-i49"></a>
### TD-I49 长对话拖动分隔线时反复测量屏外问题

**P1 · 已减少重复测量，连续手感待验 · TD-007**　分栏打开 450 轮混合长短题，沿分隔线向右、向左、再向右拖，最终比起点宽 48 px。每次指针移动都重测整列，列宽变量还沿网页根节点继承。现在只在拖动时让远处卡片暂用已知高度，滚动、失去指针捕获或退出时解除，宽度变量仅作用于阅读容器。松手后仍需核对整列。

云端 Chromium 153 页面脚本，1440 × 900，沿上述方向依次移至 +72、−36、+48 px，每段 4 步。统计问题文字的 `scrollHeight` 读取，原 5,400 次，修改后移动中 252 次，含松手共 681 次。最远 100 张卡由 1,200 次降至移动中 0 次、松手时 100 次。只说明测量次数减少。[交互回归](tests/resize-motion.cjs)核对列表中段、反向、离屏问题更新、松手定位与回原页。继续用[性能脚本](tests/performance.cjs)和正常刷新率实屏检查按下、拖动与最后一次重排，未据此判定达到帧预算。

## 0 版交互复查

2026-12-27，在 [主线 3e73901](https://github.com/haohongfei2001-png/turndeck/commit/3e7390198a653dcc36128ea4a1a4745d5d9187a3) 和 [设计分支 8033839](https://github.com/haohongfei2001-png/turndeck/commit/803383936dbeaf4d42668292e7f292fb09588615) 分别复现。隔离 Chromium 138，1146 × 810，用各自的页面脚本、样式和[合成对话](tests/fixture.html)检查交互。未连接真实账号，未验证完整扩展的存储或线上发送。设计分支已有 I39–I43，本组从 I44 续号。

<a name="td-i44"></a>
### TD-I44 等待正文时同一问题显示两次

**P1 · 已复验 · TD-014**　提交一份稿，原生页立即回显问题，回答容器保持空白。列表已有问题，底部仍显示同文只读稿，直到首段到达。现在按对话、原始历史与本次回显匹配，隐藏重复稿，确认后再清理恢复副本。只有无其他可编辑稿时才提供空输入。[延迟、停止和失败](tests/stream-edge.cjs)、[晚到确认](tests/ack.cjs)及[等待时写下一稿](tests/shell.cjs)均通过。

<a name="td-i45"></a>
### TD-I45 收起其他草稿时藏掉当前稿

**P1 · 已复验 · TD-015**　依次写 A、B，回到 A 编辑，再点「收起其他草稿」。A 被隐藏，焦点落到 B。已把编辑焦点与创建顺序分开。[交替折叠、反向选区、展开顺序](tests/interaction.cjs)及[最新稿引用](tests/quotes.cjs)通过。

<a name="td-i46"></a>
### TD-I46 回原页主动换答后再进入仍跳回旧答

**P1 · 已复验 · TD-017**　分栏读第一答中段，回原页，将第二答滚至顶部后重新分栏。第一答旧选择优先于原页当前阅读位置，实测又回到第一答 292px 处。[回归](tests/interaction.cjs)验证主动浏览第二答后留在第二答，临时调用原生输入框则回第一答原段。原页位置未变时不重新量取文字锚点，连续往返 20 次仍保留 450px 读点。

<a name="td-i47"></a>
### TD-I47 离开生成中的回答后新增正文没有提示

**P1 · 已复验 · TD-017**　打开刚开始生成的回答，读到首段即切回旧题。随后让回答补完长正文，提示仍未恢复。离开时保存末答正文状态，新增实际文字后恢复未读并停止比较。[回归](tests/interaction.cjs)确认新增正文重新提示，等文重排和纯状态更新不触发，不切走原答。

## 0 版补充交互复查

2026-12-27，隔离 Chromium 138，1146 × 810，分别运行 [主线 f59436b](https://github.com/haohongfei2001-png/turndeck/commit/f59436b2de6553cafc4ec75745b2e2ce43c4f3f6)、[此前主线 f85f597](https://github.com/haohongfei2001-png/turndeck/commit/f85f597d7789ea86cf164605c2c49ea13906f9dc) 和 [设计分支 8033839](https://github.com/haohongfei2001-png/turndeck/commit/803383936dbeaf4d42668292e7f292fb09588615) 的页面脚本与样式，使用[合成对话](tests/fixture.html)。以下三项在三份脚本上均复现，真实登录态待验。合成的相邻输入和普通确认按钮不足以证明网页已建立共答关系或正在阻塞，分别留在 [TD-020、TD-021](TASK_CENTER.md#当前任务) 实测。

<a name="td-i50"></a>
### TD-I50 纯图片问题无法在分栏核对原图

**P1 · 已复验 · TD-022**　连续提交两条仅含不同图片的问题并切题。两张卡都只显示「附件」，两个原始图片节点仍在页内，但分栏无可见原图。问题转为纯文本后，原生问题节点被隐藏。复验应能从各自卡片主动查看正确原图，关闭后回到原位，普通卡片不出现回答预览。

[合成回归](tests/complex.cjs)　两张纯图问题分别打开对应原图，返回分栏后可再次按另一张核对。缩略图复用网页已加载的图片，不另发请求。

<a name="td-i51"></a>
### TD-I51 首问已显示但尚无回答节点时无法开始下一稿

**P1 · 已复验 · TD-023**　固定对话路径和表单，仅保留第一条用户消息。无分栏入口、无可见扩展草稿框，补入空回答容器后入口出现。修复前入口和进入条件都依赖回答节点。复验在原生确认接收并可辨认归属后即可编辑，生成中不发第二条，切换中的旧表单不得误用。

[合成回归](tests/complex.cjs)　仅有首问时能进入并写下一稿，按 Enter 没有提交。空回答也保持锁定，正文到达后才可手动发送。

<a name="td-i52"></a>
### TD-I52 主动滚到生成末尾后仍停在旧位置

**P2 · 已复验 · TD-017**　选中生成中的长答，用滚轮主动到底，再追加八段。三次均保持原滚动值 1038px，距新底部 352px。向上回看后追加内容仍保住原段。旧读点保持逻辑不区分主动追看与向上回读。复验前者在同一回答内跟随，后者和选字、复制、代码操作都立即暂停，不切答。

[合成回归](tests/complex.cjs)　滚轮主动到达当前生成末尾，追加内容仍跟到底部。向上滚动后追加同样长度，原滚动值保持。

## 0.1.4 第二轮审查

2026-12-27，新增 **18 项**，补充反例后重开 **I01、I06**。审查时共 20 项待修。各条状态以相应编号为准。

| 优先级 | 处理范围 | 对照条件 |
| --- | --- | --- |
| P0 · 2 项 | [I01 切换后错配表单](#td-i01) · [I21 关联附件](#td-i21) | 先核对接收对话和实际提交内容，检查是否带入了用户没有选择的内容。 |
| P1 · 9 项 | [I06 空回答与未读](#td-i06) · [I22–24 发送与生成](#td-i22) · [I25–29 连续阅读](#td-i25) | 同时看原生页面、用户正在进行的操作和分栏结果。 |
| P2 · 9 项 | [I30–33 撤销、未读和查找](#td-i30) · [I34–38 布局、焦点与显示](#td-i34) | 连续操作、跨尺寸往返、系统偏好改变后，检查是否还能直接辨认和继续操作。 |

**本轮证据范围**　基于 [6abd425](https://github.com/haohongfei2001-png/turndeck/commit/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b) 隔离构建。Mac 上 Chrome for Testing 153 加载完整 MV3 扩展，云端与 Mac 的编译产物哈希一致。[原套件](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/tests/browser.cjs) 28 项通过。补充测试在[合成对话](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/tests/fixture.html)上改变触发条件并与正常路径对照。脚本名对应开发机 `.local/issue-audit-6abd425/tests/` 下的本地复核脚本，坐标为 CSS 像素。

P0 按本地测试中已经发生的跨表单提交或带入额外文件判定。全部请求在隔离测试页处理，没有向真实服务发送消息、上传文件或打开麦克风。不能由此推断当前登录态网站采用这些结构、用户已经遭受损失或线上发生频率。系统配色和语言切换也仅覆盖列明条件。

## P0 对话和附件归属

<a name="td-i01"></a>

### TD-I01 切换后重新进入分栏，B 的草稿交给了 A 的表单

**已验证**　·　TD-002、TD-003、TD-005、TD-011　·　`transcript.cjs`

**正式版 0 复验**　地址先变时旧页面不能再次进入分栏。新题先到而旧表单仍在也不能发送。反过来先换页面、连续前进后退，以及无标记表单被复用都有对照。A、B 草稿独立，最终只由 B 接收 B 的文字。 [navigation.cjs](tests/navigation.cjs)

同一标签页先在 B 保存 `B only`，再到 A 保存 `A only`。从 A 用 `pushState` 切到 B，延迟替换问题、回答和原生表单。旧分栏确实立刻关闭，但 320 ms 后入口已经重新出现。此时重新进入，左边是 B 的草稿，题目与回答仍是 A。手动按 Enter，A 的本地表单收到 `B only`。地址与页面同步更新时，四者均为 B。

[导航处理](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L1536-L1545)关闭旧面板后，[刷新](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L1408-L1432)已按新地址开放入口。[重新进入](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L1311-L1350)与[点击前检查](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L973-L985)无法证明当前网页内容和表单已经完成换会话。旧框立即关闭的原回归仍通过。

**复验**　分别测试地址先变、页面先变、原生表单复用及快速前进后退。让 A、B 的问题、草稿和接收器各有不同标记。切换期间不得混显、跨表单填入或提交，确认归属后可以自然恢复。保留原有旧框不可继续输入的断言。

<details>
<summary>查看首轮复现与已通过的 0.1.4 路径</summary>

**原场景已验证**　·　TD-002、TD-005、TD-011　·　复核脚本 `add.cjs`、`transactions.cjs`

**0.1.4 原路径**　网址先变、页面节点未更新时旧编辑区立即关闭，旧控件不能把输入和新增操作写回。返回和刷新后原对话保留最后一次有效编辑，另一标签页为空。另验连续删除两次再撤销。 [lifetime.cjs](tests/lifetime.cjs)

在 A 保存一份草稿。用 `pushState` 切到 B，暂不更新网页节点。120 ms 后旧框仍能编辑。此时改写文字，再让网页更新，B 为空，A 仍是旧内容，新输入消失。若改写后先点「＋」，B 仍为空，返回 A 并刷新，读到的却是切换后输入的文字。两条路径均未发送。

[输入监听](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L535-L549)发现路径不同就返回，界面却仍可操作。[新增草稿](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L217-L219)触发的[整组保存](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L459-L470)还在用旧会话键。在这个窗口期，单独的地址变化未触发[页面检查](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L1070-L1100)。

**复验**　切换开始就隔离旧编辑区。分别在路径先变、页面先变和快速往返时测试输入、新增、删除及撤销。刷新两边核对原稿和新文字的归属，不吞字、不跨会话写入。

</details>

<a name="td-i21"></a>

### TD-I21 从草稿只发文字时带入关联在表单外的原生附件

**已验证**　·　TD-003、TD-011　·　`guards.cjs`

**正式版 0 复验**　把文件放在表单外并通过 form 关联，插入前已有文件和输入后新加文件均不提交。空控件和归属另一表单的文件不会阻挡正常发送。 [draft-edge.cjs](tests/draft-edge.cjs)

给原生表单设 `id=compose`，在同一输入区、表单标签之前放一个带 `form=compose` 的文件控件，选入合成的 `offline.txt`。从扩展发送 `text-only`，本地提交事件触发一次，`FormData(form)` 含该文件，草稿清空。只把控件移到表单内，发送被正确阻止。两种位置的 `input.form` 都指向同一表单。

[附件检查](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L839-L846)只查表单后代，漏掉在外部关联的控件。[提交前复查](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L974-L985)复用同一判断。

**复验**　插入文字前和点击前分别检查实际表单关联的附件，包括外置文件控件。发现附件时原生输入、附件、扩展草稿均不变，提交次数为零。无文件和无关表单不误拦。

## P1 提交状态与连续阅读

<a name="td-i06"></a>

### TD-I06 空回答或过程节点提前触发未读，下一稿也过早解锁

**已验证**　·　TD-003、TD-004、TD-006、TD-008　·　`variants.cjs`、`stale.cjs`

**正式版 0 复验**　分别检查空壳、工具及思考、原地填字、图片单独到达、停止和报错。无实际答复时不提前清稿或报未读，离开后答复到达仍会提醒。 [stream-edge.cjs](tests/stream-edge.cjs)

仅追加问题时未读数为 0，下一稿被锁定，回答到达后提示正确。若网页同时先放一个空的 assistant 节点或只有 tool 过程节点，未读提前变成 1。打开再离开，真正答复到达后未读为 0。另一次从扩展手动提交 A，只出现空回答壳或思考节点时，A 稿已经清空，下一稿可以发送。再手动按 Enter，本地记录变成 `[A,B]`，没有自动发送。

[收集轮次](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L504-L507)把工具、思考区与回复放在同一数组。[等待](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L774-L787)、[提交确认](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L990-L1001)及[未读](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L1445-L1454)均用该数组的长度推断进展。仅有占位节点的路径仍有误。

**复验**　区分原生已接收、确实正在生成、有可读回答和可以发送下一条。覆盖空节点原地填充、先工具后正文、取消、报错及无需正文的有效结果。用户提前离开时不能漏掉真正的新答。

<details>
<summary>查看首轮复现与已通过的 0.1.4 路径</summary>

**原场景已验证**　·　TD-006、TD-008　·　复核脚本 `waiting.cjs`、`load.cjs`

**0.1.4 原路径**　只出现问题时等待超过五秒，重进仍有等待提示，尚无未读标记。离开该题后回答到达，收栏和窄窗仍能看到提示。停止生成后可手动发送下一条，查看回答后清除未读。 [waiting.cjs](tests/waiting.cjs)

在 83 轮中读第 36 问，仅追加第 84 问。仍只有 83 个回答，却出现「新回答 ↓」。点进去，等待提示约 4.8 秒后消失，回答区仍为空。若在回复到达前回到旧题，第 84 答到达时未读为 0，入口也不再出现。同帧追加一问一答能正常提示。

[新增判断](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L1037-L1055)绑定问题出现，[选题](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L822-L829)立即清除未读。[等待状态](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L817-L820)使用了[短时通知](https://github.com/haohongfei2001-png/turndeck/blob/d83c0ab93489364043babf447b11ac4ebe882ab4/src/content.ts#L454-L458)。

**复验**　等待时持续显示真实状态，收栏和窄窗也有解释。只有实际到达且未读的内容才提示。分别检查先问后答、同步到达、守在当前题、提前离开和停止生成，不抢走旧回答。

</details>

<a name="td-i22"></a>

### TD-I22 控件标记互相冲突时发送操作会误点语音按钮

**已验证**　·　TD-003、TD-011　·　`conflicts.cjs`

**正式版 0 复验**　冲突的语音、录音或停止语义优先阻止代点，即使控件残留发送标记。英文发送路径另验通过，原生空白输入也保留。 [draft-edge.cjs](tests/draft-edge.cjs)

在访客测试页保留 `data-composer-submit`，把按钮改为普通按钮，可见文字「语音」、名称「开始语音」，点击只做本地计数。`data-testid=voice` 时正确拦截。仅把测试标记换成残留的 `send-button`，按 Enter 触发语音按钮一次，文字提交为零。

[原生按钮识别](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L435-L446)允许单个发送标记盖过明确相反的控件语义。

**复验**　语音、录音、停止和混合过渡状态均不被代点。标记冲突时保留两边文字并回到可辨认的原生路径。正常中英文发送仍只触发一次。

<a name="td-i23"></a>

### TD-I23 短暂改字再还原会绕过未确认消息的重发提示

**已验证**　·　TD-003　·　`conflicts.cjs`

**正式版 0 复验**　未确认的原文经历退格、撤销、重新粘贴、同文多稿及删除其他稿后仍须主动重发。改问新的内容不受影响。 [draft-edge.cjs](tests/draft-edge.cjs)

让本地表单收到 A 并清空输入，暂不回显。Esc 退出再进入，直接按 Enter 会显示「仍要发送」，提交数保持 1。在相同条件下，给 A 追加 x 再退格还原为 A，再按 Enter，未出现确认，提交记录变为 `[A,A]`。第二次有手动按键。

[编辑处理](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L742-L746)在中间文字变化时[删除未确认记录](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L855-L860)，还原原文后[重发检查](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L943-L954)失去依据。与 I04 的区别在于本例重进后保护仍在，直到编辑。

**复验**　覆盖退格、撤销、粘贴回原文和多稿同文。原发送结果仍不明时，还原原文应能看见提示。真正改成新问题或已确认后主动再问不被无端阻塞。

<a name="td-i24"></a>

### TD-I24 未激活分支残留的生成标记锁住当前对话

**已验证**　·　TD-003、TD-004　·　`stale.cjs`

**正式版 0 复验**　隐藏分支、无关区域的生成标志不再影响发送。回看旧答案时，真正仍在生成的当前分支继续阻止提交。 [stream-edge.cjs](tests/stream-edge.cjs)

先写好下一问。把另一份带新 ID 和 `.result-streaming` 的回答以 `hidden` 方式留在末尾。列表仍只有原来三问，却显示「正在回答」，按 Enter 无提交。移除该隐藏节点，原样再按一次即提交。隐藏且与回答无关的 `data-is-streaming=true` 节点也可触发。

[收集问答](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L478-L493)排除了隐藏分支，[生成判断](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L450-L454)却扫描整个 main。

**复验**　当前原生分支空闲时不能被其他分支或无关区域锁死。对照正在后台生成、仅被 Turndeck 暂时隐藏的当前分支回答，发送仍须锁定。

<a name="td-i25"></a>

### TD-I25 发送确认到达时清掉用户正在复制的回答选区

**已验证**　·　TD-006、TD-008　·　`selection.cjs`

**正式版 0 复验**　发送 A 后，在旧回答选中标题再让回执到达。确认前后选区文字一致，B 的文字仍在，焦点未被强制移入 B。 [continuity.cjs](tests/continuity.cjs)

写好两稿，发送第一份，延后表单回显。此时用鼠标拖选旧答标题「光在空气中的散射」。回显前选区完整，回显后选区变空，焦点被移到剩余草稿。若在回显结束后才选字，选区保持。

[确认后的焦点判断](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L998-L1001)将 `document.body` 获得焦点解释为没有新操作，但用户可能正选中普通正文。

**复验**　确认前后直接复制得到同一段选文，用户在读、选字或写另一稿时均不抢焦点。用户确实停在已发送的草稿上时仍可接着写。

<a name="td-i26"></a>

### TD-I26 首次打开分栏时长回答倒退十余段

**已验证**　·　TD-006、TD-010　·　`readmore.cjs`

**正式版 0 复验**　在 80 段回答中从第 30 段进入，按同一文字位置检查 940px 中英文和 1400px 宽窗。进入与返回后的纵向偏差均小于 3px。 [continuity.cjs](tests/continuity.cjs)

940 × 800，首答 80 段，每段重复「蓝色天空」42 次。把第 30 段对齐原生阅读区顶部 y=52，打开分栏。列宽从 792 缩至 502，首个完整段落变成第 19 段，第 30 段移到 y=2488。立刻返回原生，第 30 段仍在 y=1564。1400 × 800 对照全程 y=52。

[首次进入](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L1331-L1356)在重排前只记像素差，[文字锚点](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L556-L598)在变窄后才取得。I09 处理的是分栏内媒体变化。

**复验**　首次进入前记住眼前的文字。用中英文长答在发生与不发生换行变化的宽度下进入、退出，仍能直接看到刚才那一句。

<a name="td-i27"></a>

### TD-I27 首屏只有长问题时打开分栏跳到最后一问

**已验证**　·　TD-006、TD-010　·　`initial.cjs`

**正式版 0 复验**　首问占满 60 行且看不到回答时，从首题进入。首次选择同时考虑问题和回答，已明确选择的题目继续保留。 [continuity.cjs](tests/continuity.cjs)

1280 × 800，三轮对话，第一问改为 60 行。原页滚动值为 0，视口中只有第一问。点分栏入口却选中第三问，显示月球上的白昼。第一问缩至一行、同位置同时看见第一答时选择正确。

[初始选择](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L1331-L1334)只寻找上半屏回答，找不到就选末题，没有考虑正在看的问题。

**复验**　首次进入以视野中的问题或回答确定轮次。分别检查长问题占满首屏、相邻问答交界和真正处于末尾的情况。保留已有明确选题时的返回行为。

<a name="td-i28"></a>

### TD-I28 横向滚动串到另一回答，正文移出可视区

**已验证**　·　TD-004、TD-006　·　`surface.cjs`、`readmore.cjs`

**正式版 0 复验**　在两份带 1800px 宽表的回答间切换。第二答第一次从左端开始，随后两题分别恢复 700px 与 280px 的横向位置。 [continuity.cjs](tests/continuity.cjs)

1100 × 780，在两条回答中各放一张让外层阅读区溢出的 1800 px 宽表。首答横滚 700 px 后第一次选择第二题，仍从 700 开始。标题右缘 x=350，阅读区左缘 x=438，标题完全不可见。第二答移回最左再返首答，也丢掉了原来的 700。窄表无此问题。

[阅读位置](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L547-L598)只保存纵向位置，[切题](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L1178-L1205)复用同一个横向滚动容器。

**复验**　新回答从正常行首可读位置开始，每答独立恢复。对照宽表、代码块自身横滚、短回答和调整宽度，不能把正文一起推走。

<a name="td-i29"></a>

### TD-I29 重新生成时多出思考区会沿用旧回答的阅读位置

**已验证**　·　TD-004、TD-006　·　`variants.cjs`

**正式版 0 复验**　首答读到 1200px 后切题，替换回答身份并增加思考节点，返回时横纵位置从零开始。原有相同回答续写和图片加载回归继续通过。 [continuity.cjs](tests/continuity.cjs)

把首答读到 1200 px，切到第二问。保持首问不变，替换首答节点和消息 ID，返回后从新答第 1 段开始。若替换时在新答前多插入一个 `reasoning` 节点，同样操作却从 1200 px、第 27 段开始。

[分支替换判断](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L514-L531)仅在新旧节点数相同时，才按回复 ID 的变化清除旧位置。

**复验**　回答身份变了时不能套用旧文进度，不论思考、工具节点增加还是减少。相反，同一回答增量输出和图片加载不应重置读点。

## P2 编辑、导航与视觉反馈

<a name="td-i30"></a>

### TD-I30 撤销删除只恢复文字，草稿顺序和编辑位置会变

**已验证**　·　TD-002、TD-008　·　`guards.cjs`、`undo.cjs`

**正式版 0 复验**　删除中间草稿，发送前稿并新增另一稿后撤销，按原先相对次序恢复。放大编辑、反向选区和文内滚动一并保留。 [draft-edge.cjs](tests/draft-edge.cjs)

建 A、B、C 三稿，删 B 后直接撤销可恢复原顺序。若先成功发 A 再撤销，剩余稿变成 C、B。另在放大的 204 字符长稿选中第 5–15 位，删除再撤销，选区移到末尾，框高从 365 降到 146 px，滚动仍在顶部。输入 X 后跳到 836 px，X 追加在文末。

[撤销记录](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L693-L708)只保存旧下标、文字和待确认标记，[重建](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L710-L728)时没有恢复相对次序与编辑现场。

**复验**　删除前后有其他草稿发出、新增或连续撤销时，幸存稿相对次序不变。长稿恢复后光标或选区可见，继续输入落在预期位置。

<a name="td-i31"></a>

### TD-I31 最新的未读卡片可见时，上方其他未读没有入口

**已验证**　·　TD-006、TD-010　·　`initial.cjs`

**正式版 0 复验**　列表上方、下方及两端出现未读时，入口跳到方向对应的离屏问题，支持键盘并保留焦点。用户点击前不改变所读回答。 [card-edge.cjs](tests/card-edge.cjs)

停在旧题，逐轮追加 13 组同帧到达的完整问答。列表滚到底，7 个未读可见、6 个完全在上方，却没有向上入口。滚回顶部，向下入口正常出现。

[提示判定](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L1106-L1112)和[点击目标](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L235-L240)只考虑最后一条未读。

**复验**　对照未读全可见、上方、下方及两端均有未读。存在离屏未读时，提示方向和点按结果对应同一条可达的问题。不能自动拉走当前阅读。

<a name="td-i32"></a>

### TD-I32 展开长问题或再次查找时，唯一命中消失在几屏之外

**已验证**　·　TD-006、TD-010　·　`hit.cjs`

**正式版 0 复验**　在重复 200 次的长问题中查尾部词、展开、改搜开头再搜尾部。命中词位于可读区域内，查询框仍可继续输入，正文读点未变。 [card-edge.cjs](tests/card-edge.cjs)

1240 × 880，第二问首行含「日落」，中间重复 200 次「光的折射和反射在计算时有什么区别？」，末行含「天气」。搜「天气」时折叠摘录命中 y=137。展开后命中移到 y=5183，列表可见范围为 y=107–806。保持展开，先搜「日落」再搜「天气」，唯一命中仍在 y=5190。

[关键词变化](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L323-L327)会回到列表顶部，[展开处理](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L1039-L1051)只对齐卡片边缘。

**复验**　折叠摘录、完整原文及换词之间保持目标词和上下文可见。展开不切换回答，光标仍可留在查询框继续输入。

<a name="td-i33"></a>

### TD-I33 混排原文中的查找高亮向后错了一位

**已验证**　·　TD-004、TD-009　·　`readmore.cjs`、`surface.cjs`

**正式版 0 复验**　直接在原文中匹配，混排字符 İ、中文和英文不再导致高亮偏一位。特殊符号按字面查找。 [card-edge.cjs](tests/card-edge.cjs)

在 `İstanbul 蓝天和大海` 中查「蓝天」，高亮成了「天和」。另一问题中查 `İ` 之后的 `term`，命中的是 `erm` 和尾随空格。查 `İ` 之前的 Ω 正常。

[查找和绘制](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L290-L315)把小写字符串中的偏移量直接用于原文。`İ` 在本例转小写后长度增加。

**复验**　同文中交错出现大小写、中文、组合字符和表情，标记范围对应原文，不能吞掉紧邻的字。

<a name="td-i34"></a>

### TD-I34 主动收起的问题栏在窄窗往返后自行展开

**已验证**　·　TD-006、TD-010　·　`surface.cjs`

**正式版 0 复验**　用户主动收起问题栏后缩窄再放宽，仍保持收起。编辑中往返保留文字选区。 [card-edge.cjs](tests/card-edge.cjs)

1200 × 760 手动收起问题栏，变到 960 px 仍收起。继续缩到 800 px 进入紧凑布局，未点抽屉或编辑器，直接回 1200 px 却自动展开，正文重新换行。

[模式切换](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L1242-L1250)把回到宽窗直接解释为显示问题栏。

**复验**　在同一阅读过程中尊重最后一次主动的宽窗选择。分别从展开、收起和编辑中缩窗返回，保证选区、读点和编辑入口，不要求跨会话永久记忆。

<a name="td-i35"></a>

### TD-I35 键盘已经回到草稿，更多菜单仍浮在正文上

**已验证**　·　TD-008、TD-010　·　`surface.cjs`

**正式版 0 复验**　用键盘从更多菜单移回草稿时，弹层关闭且首字符没有丢失。菜单方向键和 Esc 的既有回归仍通过。 [card-edge.cjs](tests/card-edge.cjs)

在 1200 px 宽窗点「更多选项」，连续两次 Shift+Tab 回到草稿。输入 `your question` 后文字已进入编辑器，菜单仍展开。用鼠标点同一编辑器则立即关闭。

[菜单关闭监听](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L1586-L1590)设在文档上，同一个 Shadow DOM 内的焦点移动没有带来预期的关闭事件。

**复验**　键盘离开菜单进入草稿或选题时菜单收起。菜单内部方向键、Tab、Esc 和焦点返回仍正常，不能吞掉第一个输入字符。

<a name="td-i36"></a>

### TD-I36 跟随系统切换深色时问题栏滞留在浅色

**已验证**　·　TD-005、TD-009　·　`surface.cjs`

**正式版 0 复验**　静止页跟随系统浅色与深色切换。网页显式指定浅色时优先按网页显示，解除指定后恢复跟随。 [appearance.cjs](tests/appearance.cjs)

测试页只用 `prefers-color-scheme` 切换背景。浏览器切为深色 600 ms 后，原页已为 `#202020`，问题栏仍为 `#f5f6f8`。向网页添加无关元素才变为 `#16181d`。

[主题计算](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L1215-L1219)能读取系统偏好，但[刷新](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L1420-L1424)依赖其他事件触发。

**复验**　网页静止时切换系统明暗也能同步。网页明确指定外观时仍优先遵循网页，不能重置读点或草稿。

<a name="td-i37"></a>

### TD-I37 网页原地切换语言后扩展仍沿用旧语言

**已验证**　·　TD-005、TD-009　·　`surface.cjs`

**正式版 0 复验**　中文、英文原地往返，检查问题、占位、菜单、展开和辅助名称。草稿的原文、反向选区和焦点保留，关闭重进后仍是当前语言。 [appearance.cjs](tests/appearance.cjs)

不刷新页面，把 `html.lang` 从 `zh-CN` 改为 `en-US`。关闭再进入分栏，草稿占位仍为「继续提问…」。这里模拟网页已切换语言标记的情况，未验证真实站点是否整页重载。

[语言判断](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L24-L26)只在脚本启动时执行，[监听](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L1531-L1534)语言属性并未重算已创建控件的文字。

**复验**　中英文来回切换后，占位符、菜单、提示和可访问名称一致。保留问题原文、草稿文字及选区，不对用户内容做翻译。

<a name="td-i38"></a>

### TD-I38 浏览器强制颜色模式下选中题失去可见标识

**已验证**　·　TD-008、TD-009　·　`colors.cjs`

**正式版 0 复验**　浏览器模拟强制色，移开焦点后检查选中标志与底色仍有区别，生成和未读提示有可辨轮廓。未据此推断真实系统辅助设备已通过。 [card-edge.cjs](tests/card-edge.cjs)

选第二题再点草稿移走焦点。普通模式下选中卡底色 `#edf0ff`，左侧标记 `#485de0`。模拟 `forced-colors: active` 后，首题和第二题均黑字白底，3 × 17 px 的选中标记也变白，两者均无阴影或轮廓。`aria-current` 仍正确。

[选中样式](https://github.com/haohongfei2001-png/turndeck/blob/6abd425f8f548a67bca4ef16e6e7a0ec90707b5b/src/content.ts#L101-L112)的背景、阴影和色条在该强制配色下都失去区分能力。

**复验**　在强制颜色模拟中，焦点离开卡片后仍可辨认选中题。焦点、未读和生成标识各有含义。实际系统高对比环境另验。

## 0.1.4 首轮问题复验

2026-12-27，[0.1.4 开发预览 832ad92](https://github.com/haohongfei2001-png/turndeck/commit/832ad92db79b6277b6cd1cea1b3a7bd3313053fd) 集中修复首轮 20 项问题。首轮列出的 20 条原始路径均已通过。第二轮改变条件后，[I01](#td-i01) 和 [I06](#td-i06) 已重开，原记录折叠保留在各自编号下。其余 18 项在首轮验证范围内维持已验证。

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

- 同一根因出现更多触发路径，在原编号下补证。按[任务中心的优先级定义](TASK_CENTER.md#当前基线)调整影响级别，任务行只关联编号。换版本保留未结项，每轮统计保留为当时快照。
- 待修 → 已修待验 → 已验证。标注修复提交、实际环境、原路径和反例结果。若仍缺直接相关的实测，写明缺口。误报或重复项注明依据和去向。
