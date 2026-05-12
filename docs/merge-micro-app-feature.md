# 微应用合并功能说明

本文档用于帮助后续 LLM 或开发者理解“主应用 + 微应用”登记、编辑与构建合并能力。核心代码位于：

- [src/views/merge-micro-app/MergeMicroAppView.vue](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/views/merge-micro-app/MergeMicroAppView.vue)
- [src/views/merge-micro-app/components/AddMaMicroAppDialog.vue](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/views/merge-micro-app/components/AddMaMicroAppDialog.vue)
- [src/utils/build.ts](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/utils/build.ts)
- [src/background.ts](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/background.ts)

## 1. 功能目标

这个功能不是“在线运行微应用”，而是一个本地桌面工具，用来：

1. 维护主应用与微应用目录清单。
2. 选择一个主应用，再把某个微应用“合并”到主应用里。
3. 合并时自动改写主应用的分包配置和部分微应用配置。
4. 让主应用可以通过 `uni_modules/<微应用名>` 的方式引用微应用页面。

从实现上看，这更接近“本地文件系统改写器”，而不是纯前端页面。

## 2. 页面入口与组成

路由入口在 [src/router/modules/merge-micro.ts](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/router/modules/merge-micro.ts:3)，页面组件为 `MergeMicroAppView`。

页面由两部分组成：

1. 树表格：展示主应用及其 children 微应用列表。
2. 弹窗：用于选择项目目录，支持创建/编辑主应用与微应用。

页面中每行数据通过 `type` 区分：

- `type === 0`：主应用
- `type === 1`：微应用

## 3. 本地数据模型

`MergeMicroAppView.vue` 中的 `macroAppAry` 是整个页面的核心状态，初始化时从 `localStorage` 中读取 `macroAppAry` 键值，见 [MergeMicroAppView.vue:117](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/views/merge-micro-app/MergeMicroAppView.vue:117)。

当前实际结构可以概括为：

```ts
type MacroAppItem = {
  id: number
  name: string
  path: string
  type: 0
  children: MicroAppItem[]
}

type MicroAppItem = {
  id: number
  parentId: number
  name: string
  path: string
  type: 1
}
```

说明：

- `name` 不是手填，而是由所选目录路径的最后一段截取生成，见 [MergeMicroAppView.vue:206](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/views/merge-micro-app/MergeMicroAppView.vue:206)。
- 页面没有单独后端存储，所有登记信息只保存在浏览器 `localStorage` 中。
- `children` 用于让 Element Plus 表格直接展示树形结构。

## 4. 页面行为流程

### 4.1 创建/编辑主应用

相关代码：

- 创建入口 [MergeMicroAppView.vue:89](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/views/merge-micro-app/MergeMicroAppView.vue:89)
- 编辑入口 [MergeMicroAppView.vue:136](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/views/merge-micro-app/MergeMicroAppView.vue:136)
- 提交处理 [MergeMicroAppView.vue:204](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/views/merge-micro-app/MergeMicroAppView.vue:204)

流程：

1. 点击“创建主应用”或“编辑主应用”。
2. 打开 `AddMaMicroAppDialog`，并通过 `createEiteAppType` 标识当前模式。
3. 弹窗中点击“选择文件”，通过 Electron IPC 让主进程弹出目录选择器。
4. 选择完成后，目录路径回传到渲染进程表单中。
5. 点击确定后，父组件 `clickSure` 根据 `type` 写入或更新 `macroAppAry`。
6. 最终把最新结果持久化到 `localStorage`。

### 4.2 添加/编辑微应用

相关代码：

- 添加入口 [MergeMicroAppView.vue:143](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/views/merge-micro-app/MergeMicroAppView.vue:143)
- 编辑入口 [MergeMicroAppView.vue:166](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/views/merge-micro-app/MergeMicroAppView.vue:166)
- 提交处理 [MergeMicroAppView.vue:227](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/views/merge-micro-app/MergeMicroAppView.vue:227)

与主应用不同的点：

- 微应用创建时必须挂到某个主应用下，因此会带上 `mainUrl`。
- 保存时会写入 `parentId`，用于后续根据主应用定位所属关系。
- 编辑微应用时，会先根据 `parentId` 找到所属主应用，再用旧路径 `dialogUrl.value` 查找并替换原条目。

### 4.3 删除主应用/微应用

相关代码：

- 删除主应用 [MergeMicroAppView.vue:150](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/views/merge-micro-app/MergeMicroAppView.vue:150)
- 删除微应用 [MergeMicroAppView.vue:158](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/views/merge-micro-app/MergeMicroAppView.vue:158)

说明：

- 删除仅影响本工具保存的列表，不会删除磁盘上的真实项目目录。
- 删除后会立即同步回 `localStorage`。

### 4.4 构建微应用

这是最核心的动作，入口在 [MergeMicroAppView.vue:176](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/views/merge-micro-app/MergeMicroAppView.vue:176)。

流程：

1. 从微应用记录里取出 `parentId`。
2. 用 `parentId` 找到所属主应用。
3. 调用 `microAppBuild(macroObj.path, macroObj.name, obj.path, obj.name, events)`。
4. 构建期间开启表格 loading。
5. 成功后提示“构建成功”，失败则展示错误消息。

## 5. 弹窗与 Electron IPC 原理

### 5.1 目录选择流程

渲染进程弹窗代码在 [AddMaMicroAppDialog.vue:96](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/views/merge-micro-app/components/AddMaMicroAppDialog.vue:96)：

1. 点击“选择文件”。
2. 发送 `ipcRenderer.send('openFolderDialog')`。
3. Electron 主进程监听 `openFolderDialog`，调用 `dialog.showOpenDialog({ properties: ['openDirectory'] })`，见 [background.ts:29](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/background.ts:29)。
4. 主进程将结果通过 `folderPathChange` 回传。
5. 弹窗组件收到后写入 `numberValidateForm.url`，见 [AddMaMicroAppDialog.vue:99](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/views/merge-micro-app/components/AddMaMicroAppDialog.vue:99)。

### 5.2 构建日志回传

构建日志不是通过 HTTP 或 WebSocket，而是直接走 Electron IPC：

1. `build.ts` 中使用 `ipcRenderer.send('eventLog', message)` 发送日志，见 [build.ts:30](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/utils/build.ts:30)。
2. 主进程监听 `eventLog`，再原样 `event.sender.send('eventLogVueProcess', message)` 回传，见 [background.ts:36](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/background.ts:36)。
3. 页面在 `onMounted` 里监听 `eventLogVueProcess`，收到后打开日志弹窗并追加日志内容，见 [MergeMicroAppView.vue:129](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/views/merge-micro-app/MergeMicroAppView.vue:129)。

补充：

- 页面里还创建了一个 `EventEmitter` 并传给 `microAppBuild`，见 [MergeMicroAppView.vue:86](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/views/merge-micro-app/MergeMicroAppView.vue:86)。
- 但当前真正被页面显示的日志主要来自 Electron IPC，`events.on('eventLogyuye')` 只是打印，没有参与 UI 展示，见 [MergeMicroAppView.vue:121](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/views/merge-micro-app/MergeMicroAppView.vue:121)。

## 6. `microAppBuild` 的真实工作原理

`microAppBuild` 是整个功能的核心，位于 [build.ts:6](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/utils/build.ts:6)。

它的目标是把“子工程/微应用”的 `src` 内容迁移到“主工程”的 `src/uni_modules/<微应用名>` 下，并同步改写主应用分包配置。

### 6.1 入参含义

```ts
microAppBuild(
  macroAppPath, // 主应用项目根目录
  macroName,    // 主应用名称，仅用于日志/报错文本
  microAppPath, // 微应用项目根目录
  microName,    // 微应用名称，也是最终 uni_modules 子目录名
  events        // 当前未充分利用，主要还是 IPC 在工作
)
```

内部变量映射：

- `mainProjectPath = macroAppPath`
- `subProjectPath = microAppPath`
- `rightValue = microName`

### 6.2 前置校验

见 [build.ts:19](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/utils/build.ts:19)。

函数会校验：

- 主应用是否存在 `src/uni_modules`
- 微应用是否存在 `src/uni_modules`

如果任一不存在，则直接 `reject`。

这说明当前实现隐含了一个前提：主应用和微应用都必须是统一目录结构的项目，且都必须已经有 `src/uni_modules` 目录。

### 6.3 复制微应用源码到主应用

见 [build.ts:28](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/utils/build.ts:28) 和 [build.ts:100](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/utils/build.ts:100)。

核心行为：

1. 目标目录是 `主应用/src/uni_modules/<微应用名>`。
2. 如果目录不存在则创建。
3. 从 `微应用/src` 开始递归复制到目标目录。

注意：

- `copyFolder` 实际会先把整个 `src` 都复制过去。
- 注释里写了“只复制 pages 文件夹下的所有文件”，但代码并没有在复制阶段做过滤。
- 真正的过滤发生在复制完成后的 `deleteNonPagesFiles` 阶段。

### 6.4 定向改写 `config/index.ts`

见 [build.ts:123](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/utils/build.ts:123)。

如果复制出的目标文件路径中包含 `config/index.ts`，会进行字符串替换：

```ts
export const PUSH_URL = ''
```

替换成：

```ts
export const PUSH_URL = 'uni_modules/<微应用名>/'
```

这个改写说明微应用内部存在依赖 `PUSH_URL` 的路由/跳转逻辑，构建后它需要知道自己被挂载到了 `uni_modules/<微应用名>/` 这个前缀下。

### 6.5 读取并过滤微应用 `pages.json`

见 [build.ts:41](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/utils/build.ts:41)。

处理步骤：

1. 读取 `微应用/src/pages.json`。
2. 先用正则去掉 `// #...` 形式的注释。
3. `JSON.parse` 成对象。
4. 过滤掉 `path` 中已包含 `uni_modules/<微应用名>/` 的页面。

过滤逻辑见 [build.ts:49](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/utils/build.ts:49) 和 [build.ts:53](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/utils/build.ts:53)。

推断原因：

- 避免已经带有目标前缀的路径重复参与合并。
- 说明项目里可能存在部分页面路径已经按分包形式写过，当前逻辑会把它们排除掉。

### 6.6 生成主应用的子包路由映射文件

见 [build.ts:54](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/utils/build.ts:54)。

函数会提取过滤后页面的 `path` 列表，然后写入：

```text
主应用/src/wxmp-global-config/subpack-route-map/<微应用名>.json
```

写入内容是一个字符串数组，例如：

```json
[
  "pages/a/index",
  "pages/b/index"
]
```

这个文件看起来是给主应用的小程序分包路由配置体系使用的。

注意：

- 当前代码直接 `writeFileSync`，没有提前确保 `src/wxmp-global-config/subpack-route-map` 目录存在。
- 如果主应用缺少该目录，构建会直接抛错。

### 6.7 合并主应用 `pages.json` 的 `subPackages`

见 [build.ts:68](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/utils/build.ts:68)。

构造出的分包对象为：

```ts
{
  root: `uni_modules/<微应用名>`,
  pages: pagesJson.pages
}
```

之后读取主应用 `src/pages.json`，按以下规则处理：

1. 如果主应用已有 `subPackages`：
   - 若其中已存在同名 `root`，则覆盖该分包的 `pages`。
   - 否则追加一个新分包。
2. 如果主应用没有 `subPackages`：
   - 直接创建为单元素数组。

最后把新结果写回主应用 `src/pages.json`。

这一步是主应用真正“识别”该微应用页面的关键。

### 6.8 清理非页面资源

见 [build.ts:91](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/utils/build.ts:91) 和 [build.ts:144](/Users/yuye/YeahWork/xxt/前端H5项目/桌面应用/vue3_electron_app/src/utils/build.ts:144)。

复制完成后会执行 `deleteNonPagesFiles(targetPath)`，规则是：

- 目标目录根下如果是文件，且路径不含 `/pages/`，删除。
- 目标目录根下如果是目录，且目录名不是 `pages`，整个递归删除。

结果上会把 `主应用/src/uni_modules/<微应用名>` 清理成“只保留 `pages` 目录”的状态。

这意味着：

- `config/index.ts` 虽然会被改写，但如果它不在 `pages` 目录下，最终仍会被删除。
- 微应用 `src` 下除了 `pages` 以外的目录基本都不会保留下来。
- 如果某些页面依赖公共组件、静态资源、hooks、store、config、utils 等目录，当前实现可能导致构建后运行异常。

## 7. 端到端功能流程

下面用一条完整链路描述“添加并构建一个微应用”：

```mermaid
flowchart TD
  A["用户进入微应用列表页"] --> B["页面从 localStorage 读取 macroAppAry"]
  B --> C["用户创建主应用或给主应用添加微应用"]
  C --> D["弹窗通过 IPC 打开系统目录选择器"]
  D --> E["目录路径回填到弹窗表单"]
  E --> F["点击确定后更新 macroAppAry 并写回 localStorage"]
  F --> G["用户在某个微应用行点击 构建"]
  G --> H["根据 parentId 找到所属主应用"]
  H --> I["调用 microAppBuild(主应用路径, 微应用路径, 微应用名)"]
  I --> J["复制微应用 src 到 主应用/src/uni_modules/微应用名"]
  J --> K["解析微应用 pages.json 并生成路由数组"]
  K --> L["写入主应用 wxmp-global-config/subpack-route-map/微应用名.json"]
  L --> M["更新主应用 src/pages.json 的 subPackages"]
  M --> N["清理目标目录，仅保留 pages 目录"]
  N --> O["通过 IPC 推送构建日志到页面"]
  O --> P["页面显示构建日志与成功/失败提示"]
```

## 8. 扩展时必须知道的隐含约束

如果后续要让 LLM 在此基础上继续开发，请优先关注以下约束：

### 8.1 当前是“路径登记工具”，不是项目扫描器

- 页面不会自动扫描磁盘上的项目。
- 主应用和微应用关系完全依赖 `localStorage` 中记录的数据。
- 如果用户改了真实目录名或移动了目录，页面内记录不会自动同步。

### 8.2 构建对目录结构有强依赖

默认假设主应用和微应用至少包含：

- `src/uni_modules`
- `src/pages.json`

主应用还默认需要：

- `src/wxmp-global-config/subpack-route-map`

如果要提升鲁棒性，通常应补充目录存在校验与自动创建逻辑。

### 8.3 目前构建是“覆盖式同步”，不是增量合并

- 如果主应用 `pages.json` 中已有同名分包，会直接用微应用最新 `pages` 覆盖。
- 目标目录不会先完全清空，但复制后又会大范围删掉非 `pages` 内容。
- 这更像一次“重新投放当前微应用页面产物”。

### 8.4 资源裁剪逻辑非常激进

`deleteNonPagesFiles` 会删除 `pages` 目录以外几乎所有内容，这是当前最需要警惕的地方。

如果后续新增需求涉及：

- 保留 `components`
- 保留 `static`
- 保留 `config`
- 保留 `utils`
- 保留 `uni_modules` 内嵌依赖

那么必须先重构清理逻辑，否则很容易出现“构建成功但运行失败”。

### 8.5 `EventEmitter` 现在基本是冗余通道

虽然 `microAppBuild` 接收了 `events`，也调用了 `events.emit('eventLogyuye', ...)`，但页面没有把它真正用于日志展示。

如果后续要统一日志体系，可以考虑二选一：

1. 全部改为直接在渲染进程内回调/事件总线处理。
2. 全部统一走 Electron IPC。

## 9. 给后续 LLM 的改造建议

如果未来要在此功能上加新能力，建议按下面顺序理解和落点：

1. 先区分“列表管理改动”还是“构建链路改动”。
2. 只改页面交互时，主要看 `MergeMicroAppView.vue` 与 `AddMaMicroAppDialog.vue`。
3. 只改文件合并规则时，主要看 `microAppBuild`、`copyFolder`、`deleteNonPagesFiles`。
4. 涉及选择目录或日志回显时，同时看 `background.ts` 的 IPC 通道。
5. 涉及主应用最终运行效果时，重点关注 `src/pages.json` 与 `wxmp-global-config/subpack-route-map/*.json` 的生成规则。

比较常见的新需求及建议切入点：

- 新增“构建前校验”：扩展 `microAppBuild` 的前置检查。
- 新增“保留更多目录”：改 `deleteNonPagesFiles` 或改为白名单复制。
- 新增“批量构建”：在 `MergeMicroAppView.vue` 增加循环调度，并设计日志归属。
- 新增“构建预览/差异确认”：在真正写文件前，把计划改动先整理成内存结构。
- 新增“更可靠的项目元数据”：把 `localStorage` 迁移到本地文件或数据库。

## 10. 当前实现中的风险与可改进点

下面这些点不是本次改动内容，但后续开发时很值得优先评估：

1. `build.ts` 直接在渲染进程里使用 `fs` 和 `ipcRenderer`，依赖 `nodeIntegration: true` 与 `contextIsolation: false`，安全性较弱。
2. `deleteNonPagesFiles` 与 `copyFolder` 的注释和实际行为不一致，容易误导维护者。
3. `config/index.ts` 先被改写后可能又被删除，逻辑存在自相矛盾的风险。
4. `pages.json` 注释清理只处理了 `// #...` 这一种格式，兼容性有限。
5. 页面监听 `ipcRenderer.on(...)` 没有在卸载时解绑，长期看可能产生重复监听问题。
6. `macroAppAry` 相关类型全部是 `any`，后续扩展时很容易引入结构性错误。

## 11. 一句话总结

这个功能的本质是：通过 Electron 桌面端选择本地项目目录，把“微应用项目的页面产物”同步到“主应用的 `src/uni_modules/<微应用名>` 目录”，同时改写主应用的分包路由配置，使主应用能够把该微应用当作一个子包来使用。
