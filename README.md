# Turndeck 11

在 ChatGPT 网页里，按问题读回答。读到一半想到下一问，随手写下，选一稿发出，接着读刚才那句话。

**11 版开发中，未发布、未上架。** 以下是[主线产品定义](DEVELOPMENT_CENTER.md#产品定义)。本次只更新规范，现有开发包仍有旧行为，实际验证范围见[当前基线](TASK_CENTER.md#当前基线)。请特别留意旧包的通知标题选项、单对话排版和仅本页草稿标记。

仅匹配 `https://chatgpt.com/*`，安装时仅需 `storage` 权限，主动开启桌面通知时才申请 `notifications`。提问沿用网页原生对话，无需 API 密钥。打开已有对话，点「按问题阅读」或从扩展图标进入分栏。新对话照常在 ChatGPT 写第一问。

## 等回答和继续工作

- 离开后，点扩展图标查看正在回答、有新答、需要确认或中断的对话。仅跟踪本次浏览器会话中已打开且可核实的普通对话。同一答只显示一次，点行查看，点铃铛只改这一答的提醒。
- 桌面和页内提醒都隐藏对话标题与内容，不替你切页。可暂停或恢复，恢复后不补发。未授权桌面通知时仍可使用页内提醒和工具栏标记。
- 从动态或提醒连续查看几条回答，一次返回最初工作的地方。原页有新操作时尊重你的最新选择。原标签关闭、身份变化或版本无法核实时不猜测落点。
- 弹窗和设置共用一份阅读方式、正文宽度与字号。在弹窗调整时当前分栏即时生效，其他分栏下次打开时采用。各对话仍分别记住阅读位置和草稿。暂停保存或清理单条对话的本机副本，在该对话弹窗的「…」操作。

## 阅读和提问

- 左边点问题，右边读对应回答。拖动分隔线调宽。短问完整显示，长问优先保留开头和自身结尾。「展开」只看全文，需要原生编辑或核对时在题内查看原问题。菜单「返回原对话」回到正在读的段落。
- 单篇和连续阅读共用同一份问题列表。在「…」查找已加载的问题与回答，网页和本机内容均可逐处定位。清空查找保留读点。点新回答提示可直接查看，再选原题接着读原句。
- 初始一稿，默认上限 3，可选 1、2、3、4。点「新草稿」总会另开一稿，空稿也占位，满额隐藏入口。上限只限制主动新建。调低上限、撤销删除和取回旧稿都保留已有内容。长稿在框内滚动，每稿独立编辑和撤销。
- 在哪一稿发，就能在哪里直接续写，不借用其他空稿。没继续写不多出空框。原文和续写各自保留，失败或取消不会合并。主动转去编辑另一稿、阅读或选字后不抢回焦点。
- 点目标稿左下角的加号选择文件，也可粘贴截图或拖入材料。点该稿右下角的发送箭头或按 Enter，才把这份稿交给网页上传并提交。Shift+Enter 换行，Mac 也可按 Option+Enter。设置中可将 Enter 改为换行，此时用发送箭头提交。输入法选词时回车不发送。同时粘贴文字和文件时，核对本稿的正文与材料。模型、推理档和工具配置共用。上传或生成时可以写下一稿，等上一问结束再手动发。上传时、附件就绪后等待网页允许发送时，都可以取消。网页仍保留且能逐一确认这些材料时，可以从原稿手动继续，无需重复上传。
- 每稿可直接用附件、听写和引用。文件库、应用、网页确认及原生已有内容共用一个按需打开的原生区域。网页和草稿各自保留原内容，有独立输入时可继续写，先核对占用再从草稿发送。
- 窄窗里的网页导航打开时，分栏会暂时隐藏。关掉导航后可继续写同一份草稿。打开网页文件预览时，分栏跟随会话区域缩放。全屏查看时暂时让出页面。退出预览后，在对话、输入与选择状态允许时恢复。
- 普通追问追加到当前对话末尾。主动引用回答时，选段进入最近选中或编辑的稿，引文短暂高亮。没有选过稿时才用最新建立的可写稿。已有引文时可替换或取消。原生引文无法核实时，在原稿重选或移除。
- 发送、完成和失败不替你切题。正常保存、补载与核验不打扰。无法确认送达时保留原稿，请核对原对话，扩展不会自动补发。

网页提供可识别的听写按钮时，点目标稿的麦克风即可听写。转写文字插在开始听写时的光标处，选过文字就替换选区。可以撤销，确认后自己发送。网页里另有输入时从原生操作区核对，归属不明时保留两边原文。

长对话可直接在问题栏上翻，右边只有一行也能用。连续阅读时也可以在右侧上翻。网页与本机并行准备已核实的问答。同版换来源时，指下问题、查找命中和阅读位置保持不变。网页限流、没有进展或无法确认入口时保留现有内容，不把超时当成到头。

可用能力随网页和账号而变。普通文件需登录。同名等长且修改时间相同的照片仍按实际内容和顺序核对。网页重建后核实身份与操作目标。若末轮未加载可继续写，补齐后手动发送。多个发送键、用途不明或目标变更时不代点，断网重连也不重发。

同一普通对话在另一页还在生成时，可以继续写，不能排队发送。关页后若上一问的结果仍不确定，先在原对话核对是否送达、是否仍在生成。确认已无任务进行后才可解除占用。解除本身不会提交或清稿。已经送达或无法确认时都不要重发。

若网页已有附件预览却没有送达提示，先核对原对话和原生输入。原对话已有该问题时不要再发。确认未提交、原稿和文件都在，且网页提示材料无法核实时，才移除原生框里属于本次操作的附件，回原稿核对后手动发送。无法确认就保留两边内容。

## 恢复与隐私

普通对话的阅读位置默认在本机保留 30 天。关闭「记住阅读位置」后停止保存与跨页恢复，旧记录按原期限过期。能确认归属的未发稿默认保留 7 天，从每稿最后一次编辑算起。副本可含正文和引用选段，附件只记待补数量，不保存名称和内容。刷新后逐稿补齐，或明确移除待补提示。第三版的旧稿只记录是否附过文件，升级后请自行核对原有件数。临时稿仅留在本页，访客与隐私窗口不按普通对话持久保存。

允许本机恢复的普通稿在提交前记录时间、上一轮标识和收到的问题标识，供退出浏览器后核对。核实完成或解除占用时移除，随草稿副本清除，最长保留 7 天。这条记录不含正文、附件名或正文摘要。纯文字的临时比对值仅留在浏览器会话中。暂停保存时不新增跨重启记录，已有副本仍可标为待核对。仅在本页的新稿没有跨重启保护。

**已发问答默认仅本次使用。** 在设置的「本机保存 → 已发问答」中单独选择「限额保存」或「长期保留」。限额按扩展记账的用量计算，优先腾出久未读取的副本。长期保留不设应用容量上限，仍受设备空间和浏览器数据管理影响。缩减容量前会说明影响。清理浏览器数据或卸载扩展可能移除副本。

仅为能够核实归属的私人对话保存已完成的问答及必要格式。不会下载附件原件。无法随文字保留的媒体或链接会标明需要在原对话中查看。更换账号、处于访客或临时对话、隐私窗口、共享范围或无法核实分支时，不展示私人副本。副本用于阅读，发送、停止、引用、附件与交互控件仍需网页确认。已发问答、未发稿和阅读位置可分别清除。工具栏只处理当前对话，设置页处理此浏览器配置内的全部账号。

在 ChatGPT 删除对话后，若网页没有提供可核实的删除回执，本机恢复副本可能仍在。删除当前聊天回到首页时，如果看到「清除此条…」，确认后只清该对话的本机草稿副本、阅读位置和已发问答。其他标签中还打开的稿件只留在原页，关页前请先复制。没有这个入口时，设置里的「清除数据」会影响所有账号，操作前请核对范围。

关闭未发稿保存后，未改的旧稿按原期限保留，停存期间编辑过的稿只留本页，删空再写也不会追存。从未使用的空框按第一次实际编辑时的保存资格处理。看到「仅本页」或「未保存」时，请在关页前另存需要的内容。网页已接收但回显丢失缩进等格式时，保留只读原文供复制或移除，不能直接重发。

## 安装开发包

1. 解压 `Turndeck-11.zip` 到固定目录。在 Edge 或 Chrome 扩展管理页打开开发者模式，选择「加载解压缩的扩展」，选直接含 `manifest.json` 的目录。只需本机存储与 chatgpt.com 网页访问。
2. 首次使用或更新后若已打开网页，先另存未发内容、引文和附件，再刷新 ChatGPT。没有连接时检查扩展已启用、网站访问已允许、页面是 chatgpt.com。如果弹窗提示页面变化，点「重新检查」后重新选择视图。设置没有收到确认时，先重读状态，切勿反复清除。其他网站不提供分栏，工具栏仍可打开设置。
3. 升级时先备份原目录和未发内容，将新包**全部文件及子目录**放到原路径，在管理页重新加载同一个扩展，再刷新网页。换目录或先卸载会丢失原身份或本机数据。
4. 想暂时退出，点「返回原对话」。要停用或移除，在浏览器扩展管理页操作，先另存需要的内容。卸载后无法从扩展找回本机副本。

同路径回退到上一个 11 版开发包前，请先核实没有发送或生成在进行，并另存未发内容。旧包不具备本次跨重启保护。若原来有长稿，旧包可能把它列为独立稿组，可从稿组入口分别取回。确认内容完整前不要清除副本或卸载扩展。

## 构建与复验

需要 Node.js 22 或更高版本。打包另需 Python 3，无需第三方 Python 包。

```sh
npm ci
npm run build
npx playwright install chromium
npm run package
```

构建后可直接加载 `extension` 目录，压缩包位于 `.local/Turndeck-11.zip`。macOS 上双击 `preview.command` 可在独立的 Chrome for Testing 中预览。浏览器配置保存在 `~/Library/Application Support/Turndeck/Preview`。测试新构建前请完全退出该测试浏览器再打开。

### 唯一开发线

[开发中心](DEVELOPMENT_CENTER.md#版本顶替与更新)统筹唯一主线。按[产品、工程与适配原则](DEVELOPMENT_CENTER.md#产品宪法)核对用户收益、维护成本和环境变化时的连续读写。[桌面适配目标](DEVELOPMENT_CENTER.md#裁决与设计裁量)与[同包实测范围](TASK_CENTER.md#当前基线)分列。[完整问答](src/archive.ts)与[独立存储](extension/history.js)已接入，[加载与保存](TASK_CENTER.md#问答加载与保存)仍未通过。

文档用 `npm run center:check`，仅换版运行 `npm run center:sync`。日常和候选按[开发规范](DEVELOPMENT_CENTER.md#开发规范)取证。完整集成不含全部[实机与专项](PERFORMANCE_CENTER.md#如何取得可信结果)。范围选择、随机故障与序列缩减以实际执行为准。

完整复验传上次解压的扩展目录，可加第二个目录作认可的视觉参考。均只读，不指向本次输出。

```sh
npm run verify -- /absolute/path/to/previous/extension
```

可用 `CHROMIUM_PATH` 指定支持加载扩展的 Chromium。Mac 缺 Playwright 浏览器且未指定时查找 Chrome for Testing。完整复验按[执行脚本](scripts/verify.cjs)和[用例登记](scripts/review.cjs)运行，打包后按[清单](scripts/runtime.json)核对字节，在独立配置实开工具栏、设置和网页，停用、启用并移除测试副本。失败返回非零，不产生通过凭据。

`node scripts/review.cjs` 用 `.local/verification.json` 核实实际执行及源码、测试、运行文件和包。输入变化旧凭据失效。按[账号实测](DEVELOPMENT_CENTER.md#账号实测)另取现场证据。「现场 I编号」写通过、部分或待验及范围，仅本包通过项移出待验清单。当前工具仍解析中心表格，须保留编号、优先级、链接和记录格式。工具演进时只依赖稳定字段，让文案或排版调整不影响无关测试，避免重复登记。

按[登记顺序](tests/focused.cjs)选择局部复验起点，如 `node tests/integration.cjs --continuation`。`--next-input`、`--next-transitions`、`--web-recovery`、`--durability` 也会执行后续各组。

运行 `node tests/workflow.cjs` 对照单题、短对话和长对话中的回看路径。用 `TD_ROUNDS=240 TD_DAILY_MINUTES=120 node tests/daily.cjs` 在隔离浏览器做两小时读写，使用本机合成内容。

下列命令按需选用，共用样本和断言。以用户可见结果和实际交付为准，内部计数只用于核实特定约束或定位。

```sh
npm test
npm run test:integration
node tests/groups.cjs
node tests/integration.cjs --history-scroll
node tests/history-store.cjs
node tests/history-options.cjs
node tests/history-archive.cjs --samples
node tests/history-archive.cjs --slow
node tests/history-resume.cjs race clear warm cold parallel --raw
node tests/history-scale.cjs --raw
node tests/history-scale.cjs 10000 --slow --raw
node tests/history-scale.cjs 10000 --stress --raw
node tests/history-capacity.cjs --million --raw
node tests/history-burst.cjs --raw
node tests/history-burst.cjs --fast-site --raw
node tests/history-timing.cjs --raw
node tests/history-pace.cjs --raw
node tests/history-pace.cjs --long --raw
node tests/history-pace.cjs --click-cadence --raw
node tests/history-pace.cjs --click-cadence --long --raw
node tests/persistence.cjs
node tests/draft-writes.cjs /absolute/path/to/previous/extension
node tests/flight-restart.cjs
node tests/options-appearance.cjs
node tests/installed.cjs .local/Turndeck-11.zip
node tests/daily.cjs
node tests/reentry.cjs
node tests/restart.cjs
node tests/activity.cjs
node tests/print.cjs
npm run perf
node tests/upgrade.cjs /absolute/path/to/old/extension
node tests/design.cjs /absolute/path/to/visual-baseline/extension
node tests/multiline.cjs
```

`npm test` 含浏览器与集成回归，后者可单跑。`npm run perf` 先核对[计时判定](tests/performance.test.cjs)，再用[合成对照](tests/performance.cjs)测打开、切题、输入和拖宽。

历史测试使用临时配置和合成问答。`--samples` 比较首次与重复点读，按点击处理结束时正文是否已经可用分组。`--slow` 在测试后台为每次正文读取另加 36 ms，仍走原存储事务。`history-timing` 对照无扩展、已装未开和分栏的分批供给。`history-pace` 先记录全部就绪时的实际输入时间，再固定轨迹回放。默认轮动到点击间隔为 92 ms，另测 `--click-cadence` 的 120 ms。两倍时分别为 46 和 60 ms。保留首轮、两倍和首次超速失败，漏点或供给迟到会单列。帧采样不能证明真实屏幕呈现或线上等待。

[历史复验](ISSUE_CENTER.md#11-版独立分支复验)另列本机重开、万轮点读和百万轮资料库。`history-resume` 可按名称单独运行。`history-scale` 默认按固定种子分别测五档，`--stress` 将每类目标增至 1,000 次。`history-capacity` 默认只建 1,000 轮，`--million` 增加临时百万轮库，须预留额外磁盘空间和时间。`history-burst` 验骤停和反向，默认每批等 80 ms，`--fast-site` 等 30 ms。任一轨迹未满足完整条件时返回非零，保留每次输入、改选与未完成的记录。

按[测试环境与窗口](DEVELOPMENT_CENTER.md#测试环境与窗口)优先在云端复验。常规测试默认无窗口。访客、工作流与计时脚本显式设置 `TD_HEADFUL=1`、安装脚本设置 `TD_VISIBLE=1` 才开窗。Mac 上的可见测试启动前检查副屏可用区域，启动后核对窗口边界。放不下就停止该项，保留规定视口。只有确需主屏且可以短时使用时，才为单次命令指定 `TD_SCREEN=primary`，不设为全局默认。

Mac 实屏计时专用的 `npm run perf:mac` 会请求后台启动临时启动器，浏览器仍会显示并可能取得焦点。它按对话长度轮换测量无扩展、已装未开和分栏状态，再交错测量单行与 500 行的提交。退出时清理临时启动器，测试页面只接收合成输入。若普通命令继承后台调度，即使窗口可见，帧回调和定时器也可能一起降频。对照[性能与体验中心](PERFORMANCE_CENTER.md#速度与稳定性)中的判据解读结果。

可选的 `npm run test:site` 会联网，在临时浏览器配置打开真实访客首页，核对两种宽度下原输入框是否可点、可编辑，分栏是否错误接管。若原生侧边栏遮住输入框，检查程序只在临时窗口关闭该侧栏。它不会登录、提交、上传或录音。默认无窗口运行。无窗口访问可能被网站拒绝，访问受阻和结构不匹配都会报告未验证。

局部回归默认用临时配置、合成数据与请求拦截。打印在 macOS 用 Swift 和 PDFKit，其他系统用 pdftotext。升级对照两个已编译的临时副本，允许同版不同构建。同目录替换后核对扩展身份、偏好、选题与读点、原生未发文字、两稿和附件归属。

视觉对照仅在同机两个测试窗口用软件光栅化，等各自连续两帧相同，比较七个场景的双倍截图，分查长问边界和其余像素。`TD_SHOTS` 指向临时目录可留原图核对省略、展开与相邻问题。120 轮对话往返 30 次核对原生还原、两稿及回收后的节点、监听器和堆。等长单行与 500 行提交交错测量。前台用 `TD_HEADFUL=1 node tests/multiline.cjs` 或 `TD_HEADFUL=1 npm run perf`。实测范围见[当前基线](TASK_CENTER.md#当前基线)。

## 开发与设计

[弹窗和设置](DESIGN_CENTER.md#浏览器入口与设置)的第五版原型、静态图和动效保留为视觉参考。交互和验收范围依现行定义。现有 `npm run test:preferences-design` 和 `npm run test:preferences` 分别复查原型与扩展，旧行为的专属断言在对应开发时同步调整。设计文件不进安装包。

从[开发入口](AGENTS.md)开始。产品取舍和交互见[设计中心](DESIGN_CENTER.md)，视觉判断见[审美中心](AESTHETIC_CENTER.md)，性能判据见[性能与体验中心](PERFORMANCE_CENTER.md)。已复现的缺陷与复验条件见[问题中心](ISSUE_CENTER.md)。

## 知识产权声明 | Intellectual Property Notice

**Copyright © 2026 Hongfei Hao. All Rights Reserved.**

本仓库公开用于作品展示、技术交流与学术研究，未采用开源许可证。公开展示不授予额外的使用权。

作者依法保留对其原创源代码、界面设计、视觉资产、交互设计的具体表达、技术文档及其他原创成果的全部相关权利。

除法律另有规定、GitHub 服务条款允许或已有有效授权外，未经作者事先书面许可，任何个人、团队、组织或企业，无论规模大小、是否营利，均不得：

- 复制、修改、移植、分发或重新包装上述受保护的成果。
- 通过人工或人工智能等方式，对上述成果进行实质性复制或复刻。
- 将上述成果全部或部分整合到其他产品、服务或商业项目中。
- 通过更换品牌、修改外观或重构代码等方式掩盖未经授权的复制和使用。

第三方内容的权利归原权利人所有，适用其各自的许可条款。作者欢迎交流与授权合作，并保留依法追究侵权责任的权利。

*我愿意公开自己的创造，也希望每一位创造者都能尊重他人为原创所付出的时间、思考与劳动。*

<details>
<summary>English · Public repository, no open-source license</summary>

This repository is public for demonstration, technical discussion and academic research. Publication grants no additional rights. Hongfei Hao reserves all rights to his original source code, interface designs, visual assets, creative expression of interactive features, technical documentation and other protected works.

Except as permitted by law, the GitHub Terms of Service or an existing valid license, individuals and organizations of any size, whether commercial or nonprofit, need the author’s prior written permission to copy, modify, port, distribute, repackage or substantially reproduce this work, including with AI tools, or to incorporate any part of it into another product, service or commercial project. Rebranding, visual changes or code refactoring do not excuse unauthorized copying or use.

Third-party materials remain subject to their respective licenses. The author welcomes inquiries about licensing and collaboration and reserves the right to pursue legal remedies for infringement.

</details>
