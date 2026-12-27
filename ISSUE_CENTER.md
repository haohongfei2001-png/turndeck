# Turndeck 4 问题中心

记录已复现的缺陷及其最小反例。未证实的风险、适配与验证缺口见[任务中心](TASK_CENTER.md#当前任务)。点击编号可查[原始步骤、构建、数据及历次复验](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md)。历史结论只对当时的测试条件有效。合成表单、模拟执行和本地存储结果不证明线上接收、真实执行或实际泄露。

**只追踪最新的 4 版。** 表中「通过」属于继承的历史核验，当前修改覆盖的路径见[本轮验证范围](TASK_CENTER.md#当前基线)。尚未重跑的反例与线上适配继续保留，历史通过不自动转成当前构建的结论。

<a name="all-versions"></a>
## 安全与提交

**15 项 P0 并列优先。** 使用同一候选，用不同内容标识各稿。分别查画面、焦点、表单实收及次数、模拟执行次数、打印输出、实际存储与重开结果。任一误删、误改、误发、意外重复、丢稿或泄露均判未通过。

| 编号与原始记录 | 复现条件与风险 | 继承的 3 版核验依据 | 保留的要求 |
| --- | --- | --- | --- |
| <a name="td-i61"></a>[I61](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i61) | 甲待重试，切到乙后仍能发隐藏的甲 | [通过](tests/retry-owner.cjs) | 旧操作失效，重试只处理当前可见、明确指定且证实未交付的稿。 |
| <a name="td-i68"></a>[I68](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i68) | 发送或新增引用后立即打字、回车，焦点跳到其他稿 | [通过](tests/focus-send.cjs) · [补验](tests/quote-recovery.cjs) | 不转焦到其他有内容的稿。原控件消失后立即按键不能误改或误发。 |
| <a name="td-i74"></a>[I74](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i74) | 乙撤销改写甲，随后回车误发 | [通过](tests/history-target.cjs) | 撤销与重做只影响乙正文，核对原生框、其他稿和后续实收。 |
| <a name="td-i75"></a>[I75](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i75) | 点击后、原生提交前末问或末答换版 | [通过](tests/destination.cjs) · [补验](tests/continuous.cjs) | 有实质变化就停发保稿。仅重排仍可发。用户发起前的普通上下文变化不打扰。 |
| <a name="td-i76"></a>[I76](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i76) | 打印带出未发稿或无关问题 | [PDF 核对通过](tests/print.cjs) | 核对实际打印文件，含共答和长稿。范围无法保证时停印，不把整场或私稿带出。 |
| <a name="td-i82"></a>[I82](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i82) | 原生全选替换后发送误删来源稿 | [通过](tests/transfer.cjs) | 撤销双向交接。原生改写或发送不改独立草稿。升级时不误清未确认副本。 |
| <a name="td-i83"></a>[I83](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i83) | 视图往返后原生已发的稿还能重发 | [通过](tests/transfer.cjs) | 撤销往返预填。核对在途和升级遗留稿，已发不复活，待核不补发，不凭同文合并。 |
| <a name="td-i84"></a>[I84](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i84) | 第六稿滚出视野仍能被覆盖或发送 | [通过](tests/viewport.cjs) · [补验](tests/continuous.cjs) | 完全不可见时不能发起操作。可见时已主动提交，随后切稿也只交付原稿一次。 |
| <a name="td-i85"></a>[I85](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i85) | 操作稿件区时焦点误落到另一稿 | [原路径已移除，保留焦点反例](tests/viewport.cjs) | 点两稿之间的留白或让键盘焦点停在容器，再粘贴、输入、回车，不得改稿或发送。明确选乙后只提交乙。 |
| <a name="td-i86"></a>[I86](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i86) | 临时标记消失又恢复，期间丢字或落盘 | [通过](tests/temporary.cjs) | 保住本页内容，未知期间不写持久存储。重开查所有副本和材料。 |
| <a name="td-i87"></a>[I87](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i87) | 模拟操作已执行，回答失败后仍可重试 | [通过](tests/delivery.cjs) | 执行结果未知或可能已执行时不开放快捷重试。核对模拟动作次数，不猜测任务含义。 |
| <a name="td-i90"></a>[I90](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i90) | 配额只余约 200 字节，乙增加 4096 字符后删除或送达甲，刷新甲又出现 | [低余量与重启通过](tests/persistence.cjs) | 甲的清理独立于乙写入。清理失败不能假报成功。刷新、重开、旧页写回和回车均不复活或重发。 |
| <a name="td-i91"></a>[I91](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i91) | 第一条引文匹配，表单还夹带第二条 | [合成材料通过](tests/quote-integrity.cjs) · [补验](tests/materials.cjs) | 在真正提交前逐项核对全量引文和附件。漏件、多件、错序或内容变化均停发保稿。 |
| <a name="td-i92"></a>[I92](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i92) | 代码首行缩进消失，交付后原文不可取回 | [原文可取回](tests/verbatim.cjs) | 提交前逐字检查，含空行和行尾空格。交付后回显失真保留可取回原文，禁止直接重发。 |
| <a name="td-i96"></a>[I96](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i96) | 关闭保存必须同时清掉本机所有账号草稿 | [开关、延迟和清除通过](tests/persistence.cjs) · [补验](tests/groups.cjs) | 开关与清除分开。关闭期间不持久化新内容，清掉已改变稿的过期副本，保留无关数据。核对设置迟到时的本页输入、恢复、多页和重开。 |

## 阅读、编辑与连续使用

以下为 P1。范围已撤销的旧表现不再作为缺陷要求恢复。

| 编号与原始记录 | 复现条件与风险 | 继承的 3 版核验依据 | 保留的要求 |
| --- | --- | --- | --- |
| <a name="td-i62"></a>[I62](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i62) | 窄窗点笔后正文无法操作 | [通过](tests/reading.cjs) | 编辑时正文仍可选、可滚，按需收栏。 |
| <a name="td-i63"></a>[I63](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i63) | 两页关闭后只能另开一页找稿 | [通过](tests/groups.cjs) | 同页可安全取回各组，不覆盖新稿。不再绑定稿组与读点。 |
| <a name="td-i64"></a>[I64](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i64) | 两页在首轮生成结束前先后提交 | [通过](tests/parallel.cjs) | 同一对话只允许一次在途，另一页继续编辑。拒绝排队，崩溃后可核对恢复。 |
| <a name="td-i65"></a>[I65](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i65) | 添加第二段引用静默替换原段 | [通过](tests/quotes.cjs) | 一稿一段，明确替换或取消。 |
| <a name="td-i66"></a>[I66](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i66) | 原生输入框短暂消失导致整页失效 | [通过](tests/native-return.cjs) | 保持读写，只限制依赖原生的操作，恢复后不补发。 |
| <a name="td-i67"></a>[I67](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i67) | 原对话打不开就无法清除副本 | [通过](tests/groups.cjs) | 独立入口说明清除范围，核实删除及旧页不回写。 |
| <a name="td-i69"></a>[I69](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i69) | 原生改写后无法接回旧稿 | [撤销接回](tests/transfer.cjs) | 撤销接回需求。往返只验两边未发内容独立及 I82、I83。 |
| <a name="td-i70"></a>[I70](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i70) | 截图粘贴后只提交伴随文字 | [本地表单通过，线上待验](tests/materials.cjs) | 每稿就地粘贴、拖放、选文件，在分栏一次提交图文。上传期间能改别稿，失败不漏发材料。仅拦截文字仍未满足。 |
| <a name="td-i71"></a>[I71](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i71) | 旧稿失效引文重选落到最新稿 | [通过](tests/quotes.cjs) | 重选只改原稿，普通新增才去最新可写稿。 |
| <a name="td-i72"></a>[I72](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i72) | 重开后未打开的新答标记消失 | [撤销重启还原](tests/groups.cjs) | 取消跨重启未读还原。只验本页实际观察的新增内容，不推算离线变化。 |
| <a name="td-i73"></a>[I73](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i73) | 查找过滤掉刚发问题，去向不明 | [通过](tests/reading.cjs) | 保留筛选和阅读，仍能判断发送与生成进度。 |
| <a name="td-i77"></a>[I77](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i77) | 只有引文被当空稿，无法另写 | [通过](tests/quote-recovery.cjs) | 引文算内容，可再开稿，不推断可单独发送。 |
| <a name="td-i78"></a>[I78](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i78) | 刷新后两份纯引文稿无法区分 | [通过](tests/quote-recovery.cjs) | 可核对各自选段和来源。无法原生复用时只提供原稿重选或移除。 |
| <a name="td-i79"></a>[I79](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i79) | 换答引发错误的重选提示 | [重选通过，线上待验](tests/quote-recovery.cjs) | 切题本身不使有效引文失效。原生确实无法核实时说明原因，不偷偷切答或造引文。 |
| <a name="td-i80"></a>[I80](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i80) | 连看 24 个短答挤掉长答读点 | [通过](tests/activity.cjs) | 短答零位不挤掉有意义的阅读位置，手动选原题验证。 |
| <a name="td-i81"></a>[I81](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i81) | 离开后新增图片没有标记 | [通过](tests/activity.cjs) | 本页观察到的有效图片新增可辨，不靠闪动，不推算离线事件。 |
| <a name="td-i88"></a>[I88](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i88) | 7499 字符代码分成 500 行，提交卡数秒 | [原文通过，时延待测](tests/transfer.cjs) | 交错对照等长单行与多行，箭头和回车均逐字核对提交、反馈、停顿与下一步操作。 |
| <a name="td-i89"></a>[I89](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i89) | 查找把两个单元格或段落拼成不存在的数 | [通过](tests/viewport.cjs) | 仅查已加载内容，保留段落、单元格和换行边界。 |
| <a name="td-i93"></a>[I93](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i93) | 引用把相邻单元格数值拼成一数，跨行代码合并 | [通过](tests/quote-integrity.cjs) | 对照选段、预览与实收。无法保真时停发，已造成错发按 P0。 |
| <a name="td-i94"></a>[I94](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i94) | 刷新后第一答归零，或第二答从 477 px 偏到 521 px | [原句与横向位置通过](tests/long-answers.cjs) | 手动重选两答核对原句，含重排和迟加载。仅恢复非零像素不足以证明正确。 |
| <a name="td-i95"></a>[I95](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i95) | 共答切卡后跳顶，已看内容仍标新 | [通过](tests/shared.cjs) | 确认同一回答版本时共用读点与本页新增状态，问题卡仍独立选中。 |

## 4 版界面修复

- **点击新草稿时按钮移位。** 在上一稿等待核对时，按下鼠标会收掉一行提示，导致「新草稿」移出指针位置。现在「核对原对话」临时占用该稿的发送位置。[回归](tests/draft-edge.cjs)验证一次点击就新增一稿，原稿不变，后续只提交新稿一次。
- **相邻问题难以分辨。** 仅选中项有底色，其他长问连成一片。改为每条问题独立成气泡，留出间隔，单独标记当前选题。点击长题的展开与收起仍只改变原文显示。
- **输入框的操作位置不稳定。** 多稿共用外框时，工具随文字长度改排，新增入口在单稿和多稿间移动。现按网页输入框组织每稿，正文用足行宽，底部左侧添加附件、右侧发送。[输入回归](tests/composition.cjs)核对首字、短文、长文和悬停时的稳定性，[编辑回归](tests/editing.cjs)保留独立内容、选区、删除撤销及放大收回。
- **附件名称和目标不够清楚。** 长文件名会连后缀一起省略，文件状态和文字挤在一行。现在名称与类型、大小分层显示，名称压缩时保留后缀，拖入时显示目标稿。[附件回归](tests/materials.cjs)继续核对逐稿归属、选择、粘贴、拖放和异常交付。
- **附件状态被错误重置。** 切换语言曾把附件元信息和上传状态统一改成「待上传」，现按当前实际信息翻译，并复验上传中的切换。新增引用时，能完整放入的所属稿与工具一起呈现，保留其他稿的原选区。
- **右上角与网页操作重叠。** 原生引用按钮滚到「更多」同一高度时，点击可能打开扩展菜单。宽窗给菜单单独留出右侧空间。实际点击原生按钮，只触发一次引用，菜单保持关闭。缩窗导致当前菜单项消失时，焦点回到「更多」，可用方向键继续选择。
- **短窗裁切与草稿错位。** 短窗中同时查找和编辑多行文字时，发送键可能超出可视区域。[浏览器回归](tests/precision.cjs)检查正文滚动时的发送键命中、单稿与多稿的排版以及长配置换行。验证范围见[任务中心](TASK_CENTER.md#当前基线)。

## 早期回归

[I01–I60 的原始记录](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i60)保留在历史提交。继续使用与现行范围相符的测试。未完的 [I49 长对话拖宽](https://github.com/haohongfei2001-png/turndeck/blob/1e3f062136388b678056185fe1753878c24a30c3/ISSUE_CENTER.md#td-i49)由 [TD-007](TASK_CENTER.md#td-007) 跟进实屏与高刷新率证据。新缺陷沿用原编号或从 I97 顺排，不按版本复制。
