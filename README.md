# Turndeck 4

在 ChatGPT 网页里，按问题读回答。读到一半想到下一问，随手写下，选一稿发出，接着读刚才那句话。

**开发版，未发布、未上架。** 仅匹配 `https://chatgpt.com/*`，使用 `storage` 权限和网页原生对话，无需 API 密钥。[任务中心](TASK_CENTER.md#当前基线)记录已验证的范围。

## 阅读和提问

- 新对话照常在 ChatGPT 写第一问。点「按问题阅读」进入分栏，左边每条消息气泡对应一个已发问题。选中后右侧出现标记，正文显示这一问的回答。长问题可单独展开。把指针移到选中问题上或用键盘聚焦，点左侧的「查看原问题」可临时回到原文。拖动分隔线调整宽度。在「…」里查找已加载的问题和回答、收起问题栏或返回原对话。
- 在草稿里直接写。想再记一问，点带书写图标的「新草稿」。每稿独立编辑、撤销和删除。长稿在原宽度内增高，放不下时滚动查看。点另一题不会改变正在编辑的稿件。
- 点目标稿左下角的加号选择文件，也可粘贴截图或拖入材料。点该稿右下角的发送箭头或按 Enter，才把这份稿交给网页上传并提交。Shift+Enter 换行。同时粘贴文字和文件时，核对本稿的正文与材料。模型、推理档和工具配置共用。上传或生成时可以写下一稿，等上一问结束再手动发。如果在上传中取消发送，且网页仍保留匹配的材料，可以从原稿手动继续，无需重复上传。
- 普通追问追加到当前对话末尾。主动引用网页内容时，选段进入最新可写稿。已有引文时可替换或取消。原生引文无法核实时，在原稿重选或移除。
- 发送、完成和失败都不替你切题。无法确认送达时先核对原对话，扩展不会自动补发。原生框已有内容会保留，不会与任何草稿合并。

网页提供可识别的听写按钮时，点目标稿的麦克风即可听写。转写文字插在开始听写时的光标处，选过文字就替换选区。可以撤销，确认后自己发送。若网页里另有输入或无法确认归属，请在原对话核对。

可用能力随网页和账号而变。实测访客页可听写、添加照片和切换网页搜索，普通文件需登录。登录页已核对文字与文件共同送达、菜单位置和中文输入。不同页面的验证范围见[任务中心](TASK_CENTER.md#当前基线)。

## 恢复与隐私

普通对话的阅读位置在本机保留 30 天。能确认归属的未发稿默认保留 7 天，从每稿最后一次编辑算起。副本可含正文和引用选段，附件只记待补数量，不保存名称和内容。刷新后逐稿补齐，或明确移除待补提示。第三版的旧稿只记录是否附过文件，升级后请自行核对原有件数。临时稿仅留在本页，访客与隐私窗口不按普通对话持久保存。

关闭保存后，未改的旧稿按原期限保留，新建或改动的稿只留在当前页，重开保存也不会追存。清除恢复数据是独立操作，影响当前浏览器配置下所有账号。某稿标记「未保存」时请先复制该稿。原生已接收但回显丢失缩进等格式时，保留只读原文供复制或移除，不能直接重发。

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

按改动范围选用以下检查。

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
node tests/design.cjs /absolute/path/to/visual-baseline/extension
node tests/multiline.cjs
```

打印回归在 macOS 使用 Swift 和 PDFKit，在其他系统使用 pdftotext。回归使用临时浏览器配置、本地合成对话和请求拦截。可用 `CHROMIUM_PATH` 指定支持加载解压扩展的 Chromium 或 Chrome for Testing。升级测试使用旧版和当前构建的临时副本，两者都要有编译产物。在同一目录替换开发包时，检查扩展身份、分栏偏好、选题与读点、原生未发文字、两份草稿及附件标记的归属。允许对比同一版本号下的两次不同构建，无需为测试升版。视觉对照使用同机已编译的参考目录，逐张比较七个场景的双倍分辨率截图。多行提交复验交错测量等长单行和 500 行稿件。可用 `TD_HEADFUL=1 node tests/multiline.cjs` 和 `TD_HEADFUL=1 npm run perf` 打开前台测试窗口。性能测试对照原生布局与分栏下的打开、切题、输入和拖宽。线上能力和实机体验的验证范围见[任务中心](TASK_CENTER.md)。

## 开发与设计

从[开发入口](AGENTS.md)开始。产品取舍和交互见[设计中心](DESIGN_CENTER.md)，视觉判断见[审美中心](AESTHETIC_CENTER.md)，性能判据见[性能与体验中心](PERFORMANCE_CENTER.md)。已复现的缺陷与复验条件见[问题中心](ISSUE_CENTER.md)。
