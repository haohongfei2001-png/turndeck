# Turndeck 4

在 ChatGPT 网页里，按问题读回答。读到一半有了想法，可以先写几份草稿，选好一份发出去，再从原句继续读。

**当前为开发版，未发行、未上架。** 设计分支 `dev/4` 继承主线 [66df886](https://github.com/haohongfei2001-png/turndeck/commit/66df886a59035fb80ef0296c8ef6a61759779c09)。扩展只匹配 `https://chatgpt.com/*`，权限为 `storage`，使用网页原生对话，不需要 API 密钥。适配进度和验证范围见[任务中心](TASK_CENTER.md)。

## 阅读和提问

问题栏用浅底色和短线标出当前回答对应的问题。每份草稿有独立的编辑区，正文占完整行宽，附件、放大、删除和发送位于下方。新增与折叠入口留在稿组上方，写长问题时操作位置保持稳定。

- 首次点「按问题阅读」。选问题看对应回答，点展开只展开原问题。可以拖宽、收起问题栏，或查找本页已加载的问题和回答。新对话先用网站原生首问。
- 一份草稿只属于当前对话。用「＋」另写，单独编辑、撤销、删除。模型与工具沿用页面当前配置。普通追问直接追加在对话末尾，阅读位置不会替你指定引用。
- 在目标稿选文件、粘贴截图或拖入文件。稿内显示文件名、类型、大小和可用的图片预览，长名称保留后缀。材料先留在本页，点发送或按 Enter 才把该稿交给网页上传和提交。Shift+Enter 换行。上传和生成时可以继续写其他稿，下一稿必须手动发送。发送和回答完成都不替你切题。
- 主动使用网页引用时，选段落到最新可写稿。已有引用要先确认替换。原生引用无法核对时，在原稿重选或移除。暂不对隐藏回答模拟选段。
- 只有核对原文、材料和会话后才尝试提交。无法确认接收时先核对原对话，扩展不会自动补发。网站原生框原有内容保留，切换视图不搬稿。仅在「…」里明确返回原对话才改变分栏偏好。

登录态实际附件上传和回显仍待核验。分栏目前复用能安全识别的原生配置入口，语音听写等能力尚未完整适配。

## 恢复与隐私

普通对话的阅读位置在本机保留 30 天。能确认归属的未发稿默认保留在此浏览器，最后编辑后 7 天到期。恢复内容可包含正文和引用选段。文件、图片本体不写入恢复记录，刷新后须按提示补附或移除。临时稿仅在本页保留，访客与隐私窗口不按普通对话持久保存。打开其他页面不会把一份草稿合并到另一份。

在扩展选项里关闭保存，未改的旧稿按原期限保留。之后新建或改动的稿只留在当前页，重新开启也不会补存。清除恢复数据是独立操作，会影响此浏览器配置下所有账号。「未保存」只标记写入失败的稿，请先复制该稿。原生已接收但回显丢失空白等格式时，保留只读原文，可复制或移除，不能直接重发。不要把网页发送成功与额外操作已经执行混为一谈。

## 安装开发包

解压 `Turndeck-4.zip`，在 Chromium 浏览器扩展管理页打开开发者模式，加载直接含 `manifest.json` 的目录，再刷新 ChatGPT。原地升级时先另存重要内容，用新包的六个运行文件替换原目录中的对应文件，重新加载同一个扩展并刷新网页。另选目录可能改变扩展身份。

## 构建与复验

需要 Node.js 22 或更高版本。打包另需 Python 3，无需第三方 Python 包。

```sh
npm ci
npm run build
npx playwright install chromium
npm run package
```

构建后可直接加载 `extension` 目录，压缩包位于 `.local/Turndeck-4.zip`。macOS 上双击 `preview.command` 可在独立的 Chrome for Testing 中预览。浏览器配置保存在 `~/Library/Application Support/Turndeck/Preview`。测试新构建前请完全退出该测试浏览器再打开。

```sh
npm test
node tests/groups.cjs
node tests/persistence.cjs
node tests/options-appearance.cjs
node tests/daily.cjs
node tests/restart.cjs
node tests/activity.cjs
node tests/print.cjs
npm run perf
node tests/upgrade.cjs /absolute/path/to/old/extension
```

打印回归在 macOS 使用 Swift 和 PDFKit，在其他系统使用 pdftotext。回归使用临时浏览器配置、本地合成对话和请求拦截。可用 `CHROMIUM_PATH` 指定支持加载解压扩展的 Chromium 或 Chrome for Testing。升级测试使用旧版和当前构建的临时副本，两者都要有编译产物。在同一目录替换开发包时，会检查扩展身份、分栏偏好和两份未发稿的恢复。允许对比同一版本号下的两次不同构建，无需为测试升版。性能测试对照原生布局与分栏下的打开、切题、输入和拖宽。线上能力和实机体验的验证范围见[任务中心](TASK_CENTER.md)。

## 开发与设计

从[开发入口](AGENTS.md)开始。产品取舍和交互见[设计中心](DESIGN_CENTER.md)，视觉判断见[审美中心](AESTHETIC_CENTER.md)，性能判据见[性能与体验中心](PERFORMANCE_CENTER.md)。已复现的缺陷与复验条件见[问题中心](ISSUE_CENTER.md)。
