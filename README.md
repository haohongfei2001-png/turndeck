# Turndeck 12

在 ChatGPT 网页里，按问题读回答。读到一半想到下一问，随手写下，选一稿发出，接着读刚才那句话。

**12 版开发中，未发布、未上架。** 沿用已合入的历史阅读与多稿编辑。原生读写独立可用，分栏失效时放回原页面。见[产品定义](DEVELOPMENT_CENTER.md#产品定义)和[当前基线](TASK_CENTER.md#当前基线)。

仅匹配 `https://chatgpt.com/*`，安装仅需 `storage` 权限，主动开启桌面通知才申请 `notifications`。沿用网页提问，无需 API 密钥。新对话先在 ChatGPT 写第一问。已有对话在网页或扩展弹窗点「进入分栏」。能核实访问权限与问答归属时，输入框暂不可用也能进来读、查找和复制。

## 等回答和继续工作

- 离开后，点扩展图标查看正在回答、有新答、需要确认或中断的对话。仅跟踪本次浏览器会话中已打开且可核实的普通对话。同一答只显示一次，点行查看，点铃铛只改这一答的提醒。
- 桌面和页内提醒隐藏对话标题与内容，不替你切页。可暂停或恢复，恢复不补发。可在通知权限旁测试桌面通知。未授权仍可用页内提醒和工具栏标记。
- 从动态或提醒连续查看几条回答，一次返回最初工作的地方。原页有新操作时尊重你的最新选择。原标签关闭、身份变化或版本无法核实时不猜测落点。
- 在扩展弹窗统一调整或复原单篇与连续阅读、正文宽度和字号。当前分栏即时生效，其他分栏下次打开采用。各对话分别记住读点与草稿。暂停保存或清理单条对话的副本，用该对话弹窗的「…」。

## 阅读和提问

- 点左侧问题，右侧读对应回答。拖分隔线调栏宽。短问完整显示，长问保留开头和自身结尾。「展开」只看全文，原生编辑或核对可从题内看原问题。Esc 只收起最上层临时界面。要退出分栏，选「返回原对话」，接着读当前段落。
- 两种阅读方式共用一份列表。在「…」逐处查找已加载的问题和回答，包括本机内容。清空查找保留读点。点新答提示可直接查看，再选原题接着读原句。
- 初始一稿，默认上限 3，可选 1、2、3、4。点「新草稿」总会另建，满额隐藏入口。空框只在本页占位，重开不恢复空框排列。调低上限、撤销和取回不丢内容。长稿框内滚动，各稿独立编辑和撤销。
- 在哪一稿发，就在哪里续写。不借空稿，不多添框。失败或取消保留原稿和续写，主动转去编辑别稿、阅读或选字后不抢焦点。
- 每稿左下角加号选文件，也可粘贴截图、混贴文字和文件或拖入材料。点右下角箭头或按 Enter 才上传并提交该稿。Shift+Enter 或 Mac 的 Option+Enter 换行。设置里可改用 Enter 换行、箭头提交。选词不发送。模型、推理档和工具配置共用。上传或生成时能写下一稿，等上一问结束再手动发。上传中或等待网页允许发送时均能取消。材料仍在网页且能逐一核实时，可从原稿手动继续，无须重传。
- 附件、听写和引用都在本稿操作。文件库、应用、网页确认及原生已有内容共用一个按需打开的区域。两边内容独立，仍能写稿，发送前先核对原生占用。
- 窄窗的网页导航和全屏预览会暂时隐藏分栏，侧边预览让分栏随可用空间缩放。退出后，确认还是同一对话且没有新选择，就能接着读写。
- 普通追问追加到当前对话末尾。主动引用回答时，选段进入最近选中或编辑的稿，引文短暂高亮。没有选过稿时才用最新建立的可写稿。已有引文时可替换或取消。原生引文无法核实时，在原稿重选或移除。
- 发送、完成和失败都不切题。已在原页主动阅读、滚动、选字或输入时，本次不再自动打开分栏。下次仍沿用你明确选择的视图。

网页支持听写时，点该稿麦克风，转写结果插入开始听写时的光标处，或替换当时的选区。可以撤销，由你发送。归属不明时保留两边原文。

长对话可直接在问题栏上翻，右边只有一行也能用。连续阅读时也可以在右侧上翻。网页与本机并行准备已核实的问答。同版换来源时，指下问题、查找命中和阅读位置保持不变。网页限流、没有进展或无法确认入口时保留现有内容，不把超时当成到头。

可用能力随网页和账号而变。普通文件需登录。同名等长且修改时间相同的照片仍核对内容与顺序。网页重建后核实身份和目标。末轮缺失仍可写，补齐后手动发送。多个发送键、用途不明或目标改变时不代点。

上一问关页后结果不明，重开、重连或有新进展时会自动核实。仍有疑问就在上一问或原稿处核对，不必先点下一稿的发送键。其他页仍在生成时可以继续写，不排队。确认已无任务才可解除占用。解除不代表送达或失败，不会清稿或提交。已经送达或无法确认时都不要重发。

若网页已有附件预览却没有送达提示，先核对原对话和原生输入。原对话已有该问题时不要再发。确认未提交、原稿和文件都在，且网页提示材料无法核实时，才移除原生框里属于本次操作的附件，回原稿核对后手动发送。无法确认就保留两边内容。

## 恢复与隐私

设置中的「恢复阅读与输入默认值」只重置打开方式、阅读起点、回车行为和草稿上限，保留排版、提醒、隐私和已有内容。

普通对话的阅读位置默认在本机保留 30 天。关闭「记住阅读位置」停止保存与跨页恢复，旧记录按原期限过期。能核实归属的未发稿默认保留 7 天，从每稿最后一次编辑算起。副本可含正文与引用选段，附件只记待补件数，不存名称与内容。刷新后按稿补齐或明确移除待补提示。第三版旧稿只记是否附过文件，升级后请核对件数。临时稿、访客与隐私窗口的输入只留本页。

允许恢复的普通稿在提交前记录占用时间与上一轮标识，收到问题标识后补记，供重启后核对。占用记录核实完成或解除时移除，也随草稿副本清除，最长保留 7 天，不含正文、附件名或正文摘要。解除占用后，送达仍不明的原稿按原资格和期限保留待核。纯文字的临时比对值仅留在浏览器会话中。暂停保存时不新增跨重启记录，已有副本仍可标为待核对。仅在本页的新稿没有跨重启保护。

**已发问答默认仅本次使用。** 在设置的「本机保存 → 已发问答」中单独选择「限额保存」或「长期保留」。限额按扩展记账的用量计算，优先腾出久未读取的副本。长期保留不设应用容量上限，仍受设备空间和浏览器数据管理影响。缩减容量前会说明影响。清理浏览器数据或卸载扩展可能移除副本。

仅为能够核实归属的私人对话保存已完成的问答及必要格式。不会下载附件原件。无法随文字保留的媒体或链接会标明需要在原对话中查看。更换账号、处于访客或临时对话、隐私窗口、共享范围或无法核实分支时，不展示私人副本。副本用于阅读，发送、停止、引用、附件与交互控件仍需网页确认。已发问答、未发稿和阅读位置可分别清除。工具栏只处理当前对话，设置页处理此浏览器配置内的全部账号。

在 ChatGPT 删除对话后，若网页没有提供可核实的删除回执，本机恢复副本可能仍在。删除当前聊天回到首页时，如果看到「清除此条…」，确认后只清该对话的本机草稿副本、阅读位置和已发问答。其他标签中还打开的稿件只留在原页，关页前请先复制。没有这个入口时，设置里的「清除数据」会影响所有账号，操作前请核对范围。

关闭未发稿保存后，未改的旧稿按原期限保留，停存期间编辑过的稿只留本页，删空再写也不追存。新空框首次实际编辑时决定保存资格。「仅本页」或「未保存」的内容请在关页前另存。已送达但回显丢失缩进等格式时，可核对、复制或移除只读原文。它不占草稿名额，不接收引用，也不能重发。

## 安装开发包

1. 解压 `Turndeck-12.zip` 到固定目录。在 Edge 或 Chrome 扩展管理页打开开发者模式，选择「加载解压缩的扩展」，选直接含 `manifest.json` 的目录。只需本机存储与 chatgpt.com 网页访问。
2. 扩展尚未连接时可继续使用原生网页，排版与设置仍可单独调节。安装前已开的页面可在下次打开时加载扩展。没有连接时检查扩展已启用、网站访问已允许、页面是 chatgpt.com。如果弹窗提示页面变化，点「重新检查」后重新选择视图。设置没有收到确认时，先重读状态，切勿反复清除。其他网站不提供分栏，工具栏仍可打开设置。
3. 升级时先备份原目录和未发内容，将新包**全部文件及子目录**放到原路径，在管理页重新加载同一个扩展，再刷新网页。换目录或先卸载会丢失原身份或本机数据。
4. 想暂时退出，点「返回原对话」。要停用或移除，在浏览器扩展管理页操作，先另存需要的内容。卸载后无法从扩展找回本机副本。

需要回退到 11 版开发包时，请先核实没有发送或生成在进行，并另存未发内容。回退到 `e218ea509e69` 时，重叠核对可能使上一问继续占用。基线包 `3d2a16b6e8eb` 已有跨重启保护，缺少本轮主动核实和增量传稿。更早的版本可能无法保护在途请求，或将长稿列为独立稿组，可从稿组入口分别取回。确认内容完整前不要清除副本或卸载扩展。

## 构建与复验

需要 Node.js 22 或更高版本。打包另需 Python 3，无需第三方 Python 包。

```sh
npm ci
npm run build
npx playwright install chromium
npm run package
```

构建后可直接加载 `extension` 目录，压缩包位于 `.local/Turndeck-12.zip`。macOS 上双击 `preview.command` 可在独立的 Chrome for Testing 中预览。浏览器配置保存在 `~/Library/Application Support/Turndeck/Preview`。测试新构建前请完全退出该测试浏览器再打开。

### 唯一开发线

[开发中心](DEVELOPMENT_CENTER.md#版本顶替与更新)统筹唯一主线。按[产品、工程与适配原则](DEVELOPMENT_CENTER.md#产品宪法)核对用户收益、维护成本和环境变化时的连续读写。[桌面适配目标](DEVELOPMENT_CENTER.md#裁决与设计裁量)与[同包实测范围](TASK_CENTER.md#当前基线)分列。[完整问答](src/archive.ts)与[独立存储](extension/history.js)已接入，[加载与保存](TASK_CENTER.md#问答加载与保存)仍未通过。

文档用 `npm run center:check`，仅换版运行 `npm run center:sync`。日常和候选按[开发规范](DEVELOPMENT_CENTER.md#开发规范)取证。完整集成不含全部[实机与专项](PERFORMANCE_CENTER.md#如何取得可信结果)。范围选择、随机故障与序列缩减以实际执行为准。

完整复验传上次解压的扩展目录，可加第二个目录作认可的视觉参考。均只读，不指向本次输出。

```sh
npm run verify -- /absolute/path/to/previous/extension
```

Mac 自动化进程下若原生空白页也持续约 200 毫秒一帧，用 `npm run verify:mac -- /absolute/path/to/previous/extension`。它复用本项目的临时启动器，在独立调度下无窗口执行同一个完整复验，不改变时限、用例或浏览器帧率。与原进程结果分列，不抵消慢帧失败，不计作实屏。

可用 `CHROMIUM_PATH` 指定支持加载扩展的 Chromium。Mac 缺 Playwright 浏览器且未指定时查找 Chrome for Testing。完整复验按[执行脚本](scripts/verify.cjs)和[用例登记](scripts/review.cjs)运行，打包后按[清单](scripts/runtime.json)核对字节，在独立配置实开工具栏、设置和网页，停用、启用并移除测试副本。独立套件失败后保留原错误并继续其他套件，构建或输入变化立即停止。任何失败返回非零，不产生通过凭据。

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
node tests/history-resume.cjs writer late race clear warm cold parallel --raw
node tests/history-edge.cjs --repeat=8 --raw
node tests/history-edge.cjs --tight --repeat=4 --raw
node tests/history-replay.cjs --raw
node tests/history-scale.cjs --raw
node tests/history-scale.cjs 10000 --slow --raw
node tests/history-scale.cjs 10000 --stress --raw
node tests/history-capacity.cjs --million --raw
node tests/history-burst.cjs --raw
node tests/history-burst.cjs --fast-site --raw
node tests/history-timing.cjs --raw
node tests/history-timing.cjs --absolute --raw
node tests/history-timing.cjs --absolute --separate-mount --raw
node tests/history-pace.cjs --raw
node tests/history-pace.cjs --long --raw
node tests/history-pace.cjs --click-cadence --raw
node tests/history-pace.cjs --click-cadence --long --raw
node tests/persistence.cjs
node tests/draft-writes.cjs /absolute/path/to/previous/extension
node tests/flight-restart.cjs
node tests/options-appearance.cjs
node tests/installed.cjs .local/Turndeck-12.zip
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

历史测试使用临时配置和合成问答。`--samples` 比较首次与重复点读，按点击处理结束时正文是否已经可用分组。`--slow` 在测试后台为每次正文读取另加 36 ms，仍走原存储事务。`history-timing` 对照无扩展、已装未开和分栏的分批供给。`--absolute` 固定输入时刻，`--separate-mount` 在同一批中逐条插入。分开记录输入产生和派发后的耗时。`history-pace` 先记录全部就绪时的实际输入时间，再固定轨迹回放。默认轮动到点击间隔为 92 ms，另测 `--click-cadence` 的 120 ms。两倍时分别为 46 和 60 ms。保留首轮、两倍和首次超速失败，漏点或供给迟到会单列。帧采样不能证明真实屏幕呈现或线上等待。

[历史复验](ISSUE_CENTER.md#11-版独立分支复验)另列本机重开、万轮点读和百万轮资料库。`history-resume` 可按名称单独运行。`writer` 和 `late` 挂起测试草稿读取，分别验预览按时与迟到。`history-edge` 核对滚动当次的真实按钮、空隙和冲突，`--tight` 加压至 9–16 ms。同时比较滚轮产生和送达相对按下的顺序、实际位移与落点。改选时单列点击处理耗时、下一次改选前的取样帧数和正确可读帧数，仍按原定时刻和实际改选中较早者截止，必须连续两帧。`history-replay` 在本机保存 528 轮，重开后在末答生成中上翻、反向改选、续写，再重开核对下一键。`history-scale` 默认按固定种子分别测五档，`--stress` 将每类目标增至 1,000 次。`history-capacity` 默认只建 1,000 轮，`--million` 增加临时百万轮库，须预留额外磁盘空间和时间。`history-burst` 验骤停和反向，默认每批等 80 ms，`--fast-site` 等 30 ms。任一轨迹未满足完整条件时返回非零，保留每次输入、改选与未完成的记录。

按[测试环境与窗口](DEVELOPMENT_CENTER.md#测试环境与窗口)执行。常规回归、安装、历史回放和 `npm run perf:mac` 默认无窗口。旧环境变量 `TD_HEADFUL`、`TD_VISIBLE` 不再开窗，`TD_SCREEN=primary` 不能放行主屏。`preview.command` 是手动预览入口，DC 自动验收不用它。

访客、工作流、安装、计时与历史回放确需实屏时，单次命令加 `--visible`，例如 `npm run perf:mac -- --visible` 或 `node tests/history-replay.cjs --visible`。Mac 启动前要求至少 5 秒没有本机输入，副屏可用区域须容纳原视口及浏览器边框。启动后核对边界，检测到用户接手或显示布局改变时关闭隔离测试，不自动重试。系统启动浏览器时仍可能短暂改变焦点。后台结果和实屏结果分列。

`npm run perf:mac` 在后台启动临时启动器。它按对话长度轮换测量无扩展、已装未开和分栏状态，再交错测量单行与 500 行的提交。退出时清理临时启动器，测试页面只接收合成输入。若普通命令继承后台调度，即使窗口可见，帧回调和定时器也可能一起降频。对照[性能与体验中心](PERFORMANCE_CENTER.md#速度与稳定性)中的判据解读结果。

可选的 `npm run test:site` 会联网，在临时浏览器配置打开真实访客首页，核对两种宽度下原输入框是否可点、可编辑，分栏是否错误接管。若原生侧边栏遮住输入框，检查程序只在临时窗口关闭该侧栏。它不会登录、提交、上传或录音。默认无窗口运行。无窗口访问可能被网站拒绝，访问受阻和结构不匹配都会报告未验证。

局部回归默认用临时配置、合成数据与请求拦截。打印在 macOS 用 Swift 和 PDFKit，其他系统用 pdftotext。升级对照两个已编译的临时副本，允许同版不同构建。同目录替换后核对扩展身份、偏好、选题与读点、原生未发文字、两稿和附件归属。

视觉对照仅在同机两个测试窗口用软件光栅化，等各自连续两帧相同，比较七个场景的双倍截图，分查长问边界和其余像素。`TD_SHOTS` 指向临时目录可留原图核对省略、展开与相邻问题。120 轮对话往返 30 次核对原生还原、两稿及回收后的节点、监听器和堆。等长单行与 500 行提交交错测量。实测范围见[当前基线](TASK_CENTER.md#当前基线)。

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
