import fs from 'node:fs'
import path from 'node:path'
import { ipcRenderer } from 'electron'

// 以流的形式通知外部
export function microAppBuild(
  macroAppPath: string,
  macroName: string,
  microAppPath: string,
  microName: string,
  events: any
) {
  return new Promise((resolve, reject) => {
    try {
      // 主应用与微应用的基础上下文。这里保留原有命名含义：
      // leftValue 表示主应用名，rightValue 表示微应用名。
      const leftValue = macroName
      const rightValue = microName
      const mainProjectPath = macroAppPath
      const subProjectPath = microAppPath

      // 正向构建依赖的关键目录与文件路径全部集中在这里，方便后续排查。
      const targetUniModulesPath = path.resolve(mainProjectPath, 'src/uni_modules')
      const targetSubUniModulesPath = path.resolve(subProjectPath, 'src/uni_modules')
      const targetPath = path.resolve(mainProjectPath, 'src/uni_modules', rightValue)
      const srcPath = path.resolve(subProjectPath, 'src')
      const pagesJsonPath = path.resolve(subProjectPath, 'src/pages.json')
      const mainPagesJsonPath = path.resolve(mainProjectPath, 'src/pages.json')
      const wxpmConfigPath = path.join(
        mainProjectPath,
        `./src/wxmp-global-config/subpack-route-map/${rightValue}.json`
      )

      console.log('[microAppBuild] 开始正向构建', {
        macroName,
        microName,
        mainProjectPath,
        subProjectPath,
        targetUniModulesPath,
        targetSubUniModulesPath,
        targetPath,
        srcPath,
        pagesJsonPath,
        mainPagesJsonPath,
        wxpmConfigPath
      })
      logBuildEvent(events, `[forward] 开始构建：${leftValue} <- ${rightValue}`)
      logBuildEvent(events, `[forward] 主应用目录：${mainProjectPath}`)
      logBuildEvent(events, `[forward] 微应用目录：${subProjectPath}`)

      // 保持原有前置校验规则不变：
      // 1. 主应用必须存在 src/uni_modules
      // 2. 微应用也必须存在 src/uni_modules
      // 第二条看起来比较严格，但它是当前项目既有约束，这次只做结构优化，不改业务判断。
      if (!fs.existsSync(targetUniModulesPath)) {
        throw new Error(`主应用${leftValue}不存在目标路径：${targetUniModulesPath}`)
      }
      if (!fs.existsSync(targetSubUniModulesPath)) {
        throw new Error(`子应用${rightValue}不存在目标路径：${targetSubUniModulesPath}`)
      }

      // 主应用中用于承接微应用代码的目录不存在时自动创建。
      ensureDirectoryExists(targetPath)
      logBuildEvent(events, `[forward] 微应用将被合并到：${targetPath}`)

      // 第一步：把微应用 src 整体复制到主应用 src/uni_modules/<微应用名> 下。
      // 后续再通过 deleteNonPagesFiles 做裁剪，只保留 pages 目录。
      logBuildEvent(events, '[forward] 开始复制微应用源码到主应用 uni_modules')
      copyFolder(srcPath, targetPath, rightValue, events)
      logBuildEvent(events, '[forward] 微应用源码复制完成')

      // 第二步：读取微应用 pages.json，并过滤掉已经带有 uni_modules 前缀的路径。
      // 这样写入主应用 subPackages 时，不会把已带前缀的页面重复注册进去。
      logBuildEvent(events, `[forward] 开始读取微应用 pages.json：${pagesJsonPath}`)
      const pagesJson = readJsonFileWithComments(pagesJsonPath)
      const wxmpFilterPath = `uni_modules/${rightValue}/`
      const filteredPages = Array.isArray(pagesJson.pages)
        ? pagesJson.pages.filter((item: any) => !item.path.includes(wxmpFilterPath))
        : []
      const subPagesPathAry = filteredPages.map((item: any) => item.path)
      logBuildEvent(events, `[forward] 过滤前 pages 数量：${pagesJson.pages?.length || 0}`)
      logBuildEvent(events, `[forward] 过滤后 pages 数量：${filteredPages.length}`)
      logBuildEvent(events, `[forward] 过滤前缀：${wxmpFilterPath}`)
      console.log('[microAppBuild] 微应用 pages 过滤结果', {
        totalPages: pagesJson.pages?.length || 0,
        filteredPagesCount: filteredPages.length,
        subPagesPathAry
      })

      // 第三步：把过滤后的页面 path 列表写入主应用的分包路由映射文件。
      // 这个文件通常给主应用的小程序路由配置体系使用。
      fs.writeFileSync(wxpmConfigPath, JSON.stringify(subPagesPathAry, null, 2))
      logBuildEvent(events, `[forward] 已写入分包路由映射：${wxpmConfigPath}`)

      // 第四步：把微应用 pages 组装成主应用 pages.json 中的 subPackages 条目。
      const subPackagesRoot = {
        root: `uni_modules/${rightValue}`,
        pages: filteredPages
      }
      logBuildEvent(events, `[forward] 开始更新主应用 pages.json：${mainPagesJsonPath}`)
      const mainPagesJson = readJsonFileWithComments(mainPagesJsonPath)
      upsertSubPackage(mainPagesJson, subPackagesRoot)
      fs.writeFileSync(mainPagesJsonPath, JSON.stringify(mainPagesJson, null, 2))
      logBuildEvent(events, `[forward] 主应用 pages.json 更新完成，分包 root：${subPackagesRoot.root}`)

      // 第五步：清理目标目录中 pages 之外的文件/目录。
      // 这是当前正向构建最重要的既有行为之一，不能改。
      logBuildEvent(events, '[forward] 开始清理非 pages 文件')
      deleteNonPagesFiles(targetPath, events, '[forward]')
      logBuildEvent(events, '[forward] 清理完成')

      logBuildEvent(events, `[forward] 构建完成：${rightValue}`)
      console.log('[microAppBuild] 正向构建完成')
      setTimeout(() => {
        resolve(true)
      }, 1000)
    } catch (error: any) {
      console.error('[microAppBuild] 正向构建失败:', error)
      logBuildEvent(events, `[forward] 构建失败：${error.message}`)
      reject(error)
    }
  })
}

export function reverseMicroAppBuild(
  macroAppPath: string,
  macroName: string,
  microAppPath: string,
  microName: string,
  events: any
) {
  return new Promise((resolve, reject) => {
    try {
      // 主应用项目根目录
      const mainProjectPath = macroAppPath
      // 微应用项目根目录
      const subProjectPath = microAppPath
      // 主应用 pages.json 中，当前微应用对应的分包 root
      const subPackageRoot = `uni_modules/${microName}`
      // 反向构建的源码目录：主应用内已经合并好的微应用代码目录
      const sourcePath = path.resolve(mainProjectPath, 'src/uni_modules', microName)
      // 反向构建的目标目录：微应用自己的 src 目录
      const targetPath = path.resolve(subProjectPath, 'src')
      // 主应用 pages.json，用于读取 subPackages 中当前微应用的 pages 配置
      const mainPagesJsonPath = path.resolve(mainProjectPath, 'src/pages.json')
      // 微应用 pages.json，用于精准替换顶层 pages 字段
      const subPagesJsonPath = path.resolve(subProjectPath, 'src/pages.json')

      // 这里把关键入口路径先打出来，后续出问题时可以直接定位是哪个主应用/微应用在执行
      console.log('[reverseMicroAppBuild] 开始反向构建', {
        macroName,
        microName,
        mainProjectPath,
        subProjectPath,
        subPackageRoot,
        sourcePath,
        targetPath,
        mainPagesJsonPath,
        subPagesJsonPath
      })
      logBuildEvent(events, `[reverse] 开始反向构建：${macroName} -> ${microName}`)
      logBuildEvent(events, `[reverse] 源目录：${sourcePath}`)
      logBuildEvent(events, `[reverse] 目标目录：${targetPath}`)

      // 这里的校验顺序尽量按“最可能先出问题的路径”来做，方便日志阅读
      if (!fs.existsSync(sourcePath)) {
        throw new Error(`主应用${macroName}不存在目标路径：${sourcePath}`)
      }
      if (!fs.existsSync(targetPath)) {
        throw new Error(`子应用${microName}不存在目标路径：${targetPath}`)
      }
      if (!fs.existsSync(mainPagesJsonPath)) {
        throw new Error(`主应用${macroName}不存在pages.json：${mainPagesJsonPath}`)
      }
      if (!fs.existsSync(subPagesJsonPath)) {
        throw new Error(`子应用${microName}不存在pages.json：${subPagesJsonPath}`)
      }

      // 第一步：把主应用 uni_modules 中当前微应用的代码覆盖回微应用自己的 src
      // 注意这里只做“同名覆盖”，不会删除微应用 src 中多余的文件
      logBuildEvent(events, '[reverse] 开始同步主应用中的微应用代码到微应用 src')
      reverseCopyFolder(sourcePath, targetPath, events)
      logBuildEvent(events, '[reverse] 代码同步完成，准备处理 pages.json')

      // 第二步：从主应用 pages.json 中解析出当前微应用分包下的 pages 配置
      const mainPagesJsonText = fs.readFileSync(mainPagesJsonPath, 'utf-8')
      console.log('[reverseMicroAppBuild] 主应用 pages.json 原始长度:', mainPagesJsonText.length)
      const mainPagesJson = JSON.parse(stripJsonComments(mainPagesJsonText))
      const subPackagePages = findSubPackagePagesByRoot(mainPagesJson, subPackageRoot)
      logBuildEvent(events, `[reverse] 命中分包：${subPackageRoot}`)
      logBuildEvent(events, `[reverse] pages 数量：${subPackagePages.length}`)
      console.log('[reverseMicroAppBuild] 命中的分包 pages 配置:', subPackagePages)

      // 第三步：读取微应用原始 pages.json 文本，只替换顶层 pages 段
      // 这里不能整文件 JSON.stringify，否则原有注释、顺序、格式都会丢失
      const subPagesJsonText = fs.readFileSync(subPagesJsonPath, 'utf-8')
      console.log('[reverseMicroAppBuild] 微应用 pages.json 原始长度:', subPagesJsonText.length)
      const nextSubPagesJsonText = replacePagesSectionPreserveFormat(subPagesJsonText, subPackagePages)
      fs.writeFileSync(subPagesJsonPath, nextSubPagesJsonText)
      logBuildEvent(events, `[reverse] pages.json 已替换：${subPagesJsonPath}`)
      console.log('[reverseMicroAppBuild] 微应用 pages.json 替换完成，新长度:', nextSubPagesJsonText.length)

      logBuildEvent(events, `[reverse] 反向构建完成：${microName}`)
      console.log('[reverseMicroAppBuild] 反向构建完成')
      setTimeout(() => {
        resolve(true)
      }, 1000)
    } catch (error: any) {
      // 同时输出浏览器控制台和页面日志弹窗，便于开发环境与打包环境都能排查
      console.error('[reverseMicroAppBuild] 反向构建失败:', error)
      logBuildEvent(events, `[reverse] 反向构建失败：${error.message}`)
      reject(error)
    }
  })
}

// 递归复制微应用源码到主应用 uni_modules 中。
// 这里故意不在复制阶段做“只保留 pages”的限制，因为当前旧逻辑是：
// 1. 先完整复制
// 2. 再在最后统一清理非 pages 文件
// 这样可以保持与历史行为一致。
function copyFolder(source: string, destination: string, rightValue: string, events: any) {
  try {
    const files = fs.readdirSync(source, { withFileTypes: true })
    console.log('[copyFolder] 开始扫描目录', { source, destination })
    files.forEach((element) => {
      const sourceFilePath = path.join(source, element.name)
      const destinationFilePath = path.join(destination, element.name)
      const isDirectory = fs.statSync(sourceFilePath).isDirectory()

      if (isDirectory) {
        // 对当前要同步的目录做“镜像覆盖”：
        // 先删掉目标下同名目录/文件，再把源目录完整复制进去。
        // 这样像 pages 目录里已被源目录删除的旧文件，也会从目标里一起消失。
        prepareMirrorDestination(destinationFilePath, events, '[forward]')
        logBuildEvent(events, `[forward] 同步目录：${destinationFilePath}`)
        copyFolder(sourceFilePath, destinationFilePath, rightValue, events)
      } else {
        // 文件仍然按“同名覆盖”处理。
        // 如果目标位置误存在同名目录，也先删除目录再写文件，避免 copyFileSync 报错。
        removeIfDirectory(destinationFilePath, events, '[forward]')
        fs.copyFileSync(sourceFilePath, destinationFilePath)
        if (shouldLogFileCopy(sourceFilePath)) {
          logBuildEvent(events, `[forward] 复制文件：${destinationFilePath}`)
        }

        // 当前旧逻辑中有一个很关键的隐式规则：
        // 如果复制到了 config/index.ts，就把其中的 PUSH_URL 改成主应用 uni_modules 路径前缀。
        // 这里保持逻辑不变，只把意图写清楚。
        if (destinationFilePath.includes('config/index.ts')) {
          let content = fs.readFileSync(destinationFilePath, 'utf-8')
          content = content.replace(
            "export const PUSH_URL = ''",
            `export const PUSH_URL = \'uni_modules/${rightValue}/\'`
          )
          fs.writeFileSync(destinationFilePath, content)
          logBuildEvent(events, `[forward] 已修正 PUSH_URL：${destinationFilePath}`)
          console.log('[copyFolder] config/index.ts 已替换 PUSH_URL', {
            destinationFilePath,
            microName: rightValue
          })
        }
      }
    })
  } catch (error) {
    console.error('[copyFolder] 文件夹读取错误:', error)
    throw error
  }
}

function reverseCopyFolder(source: string, destination: string, events: any) {
  // 反向构建的拷贝规则：
  // 1. 以主应用 src/uni_modules/<微应用名> 为源
  // 2. 以微应用 src 为目标
  // 3. 对源目录下存在的同名目录做镜像覆盖
  // 4. 不在源目录里的其他 src 子目录保持不动
  console.log('[reverseCopyFolder] 开始扫描目录', { source, destination })
  const files = fs.readdirSync(source, { withFileTypes: true })
  files.forEach((element) => {
    const sourceFilePath = path.join(source, element.name)
    const destinationFilePath = path.join(destination, element.name)
    if (element.isDirectory()) {
      // 例如 pages 目录：先删目标 src/pages，再把源 pages 整体复制过去。
      // 这样旧的页面文件不会残留，但 src 下不属于 pages 的其他目录不会被误删。
      prepareMirrorDestination(destinationFilePath, events, '[reverse]')
      logBuildEvent(events, `[reverse] 同步目录：${destinationFilePath}`)
      console.log('[reverseCopyFolder] 进入子目录', { sourceFilePath, destinationFilePath })
      reverseCopyFolder(sourceFilePath, destinationFilePath, events)
    } else {
      // 文件级别仍然做同名覆盖；如果目标位置误存在目录，则先删目录。
      removeIfDirectory(destinationFilePath, events, '[reverse]')
      fs.copyFileSync(sourceFilePath, destinationFilePath)
      logBuildEvent(events, `[reverse] 覆盖文件：${destinationFilePath}`)
      console.log('[reverseCopyFolder] 覆盖文件成功', { sourceFilePath, destinationFilePath })
    }
  })
}

function deleteNonPagesFiles(directory: string, events?: any, logPrefix = '[cleanup]') {
  // 正向构建在最后会把目标目录裁剪成“只保留 pages”的结构。
  // 这一步是现有功能的重要特征，所以这里仍然按照原规则执行：
  // 1. 根目录下如果是文件，且不在 /pages/ 下，删除
  // 2. 根目录下如果是目录，且目录名不是 pages，整目录删除
  console.log('[deleteNonPagesFiles] 开始清理目录', { directory, logPrefix })
  fs.readdirSync(directory).forEach((file) => {
    const filePath = path.join(directory, file)
    const stats = fs.statSync(filePath)

    if (stats.isFile() && !filePath.includes('/pages/')) {
      fs.unlinkSync(filePath)
      logBuildEvent(events, `${logPrefix} 删除文件：${filePath}`)
    } else if (stats.isDirectory() && file !== 'pages') {
      fs.rmSync(filePath, { recursive: true, force: true })
      logBuildEvent(events, `${logPrefix} 删除目录：${filePath}`)
    }
  })
}

function ensureDirectoryExists(directoryPath: string) {
  // 统一目录创建逻辑，避免在多个分支里重复判断。
  if (!fs.existsSync(directoryPath)) {
    fs.mkdirSync(directoryPath, { recursive: true })
  }
}

function prepareMirrorDestination(destinationPath: string, events?: any, logPrefix = '[mirror]') {
  // 目录级全覆盖的核心辅助函数：
  // 1. 如果目标位置是目录，整目录删除
  // 2. 如果目标位置是文件，先删除文件
  // 3. 最后重建为空目录
  // 这样当前要同步的这个目录会和源目录保持一致，不再残留旧文件。
  if (fs.existsSync(destinationPath)) {
    const stats = fs.statSync(destinationPath)
    if (stats.isDirectory()) {
      fs.rmSync(destinationPath, { recursive: true, force: true })
      logBuildEvent(events, `${logPrefix} 重置目录：${destinationPath}`)
    } else {
      fs.unlinkSync(destinationPath)
      logBuildEvent(events, `${logPrefix} 删除同名文件：${destinationPath}`)
    }
  }
  fs.mkdirSync(destinationPath, { recursive: true })
}

function removeIfDirectory(destinationPath: string, events?: any, logPrefix = '[mirror]') {
  // 当源是文件、目标却是目录时，必须先把目标目录删掉，才能写入文件。
  if (fs.existsSync(destinationPath) && fs.statSync(destinationPath).isDirectory()) {
    fs.rmSync(destinationPath, { recursive: true, force: true })
    logBuildEvent(events, `${logPrefix} 删除同名目录：${destinationPath}`)
  }
}

function logBuildEvent(events: any, message: string) {
  // 统一日志出口：
  // 1. 通过 Electron IPC 推送到页面日志弹窗
  // 2. 同时保留 events.emit，兼容当前已有的事件流
  console.log('[build-log]', message)
  ipcRenderer.send('eventLog', message)
  events?.emit?.('eventLogyuye', message)
}

function readJsonFileWithComments(filePath: string) {
  // 统一读取带注释的 JSON 文件：
  // 1. 先读原始文本
  // 2. 去除注释
  // 3. 再 JSON.parse
  // 这样正向构建和反向构建在解析 pages.json 时逻辑更一致。
  const content = fs.readFileSync(filePath, 'utf-8')
  console.log('[readJsonFileWithComments] 读取文件', {
    filePath,
    contentLength: content.length
  })
  return JSON.parse(stripJsonComments(content))
}

function upsertSubPackage(mainPagesJson: any, subPackageConfig: { root: string, pages: any[] }) {
  // 把微应用 pages 合并到主应用 pages.json 的 subPackages 中。
  // 保持原有策略：
  // 1. 已存在同 root 分包时，只覆盖 pages
  // 2. 不存在时追加新分包
  // 3. 原来没有 subPackages 时直接创建
  if (Array.isArray(mainPagesJson.subPackages)) {
    const index = mainPagesJson.subPackages.findIndex(
      (item: any) => item.root === subPackageConfig.root
    )
    if (index > -1) {
      mainPagesJson.subPackages[index].pages = subPackageConfig.pages
      console.log('[upsertSubPackage] 已覆盖已有分包 pages', {
        root: subPackageConfig.root,
        pagesCount: subPackageConfig.pages.length
      })
    } else {
      mainPagesJson.subPackages = [...mainPagesJson.subPackages, subPackageConfig]
      console.log('[upsertSubPackage] 已追加新分包', {
        root: subPackageConfig.root,
        pagesCount: subPackageConfig.pages.length
      })
    }
  } else {
    mainPagesJson.subPackages = [subPackageConfig]
    console.log('[upsertSubPackage] 主应用原本没有 subPackages，已创建', {
      root: subPackageConfig.root,
      pagesCount: subPackageConfig.pages.length
    })
  }
}

function shouldLogFileCopy(filePath: string) {
  // 文件复制日志不需要每个文件都打，否则页面日志会非常吵。
  // 这里保留对 pages 目录和 config/index.ts 的重点日志，方便调试核心构建产物。
  return filePath.includes('/pages/') || filePath.includes('config/index.ts')
}

function stripJsonComments(content: string) {
  // 目的：把 JSON 中的 // 注释 与 /* */ 注释去掉，便于后续 JSON.parse
  // 注意：这里只用于“解析”，不会把结果直接写回文件，所以不会破坏原始注释文本
  let result = ''
  let inString = false
  let escaped = false
  let inLineComment = false
  let inBlockComment = false

  for (let i = 0; i < content.length; i++) {
    const current = content[i]
    const next = content[i + 1]

    if (inLineComment) {
      if (current === '\n') {
        inLineComment = false
        result += current
      }
      continue
    }

    if (inBlockComment) {
      if (current === '*' && next === '/') {
        inBlockComment = false
        i++
      }
      continue
    }

    if (inString) {
      result += current
      if (escaped) {
        escaped = false
      } else if (current === '\\') {
        escaped = true
      } else if (current === '"') {
        inString = false
      }
      continue
    }

    if (current === '"') {
      inString = true
      result += current
      continue
    }

    if (current === '/' && next === '/') {
      inLineComment = true
      i++
      continue
    }

    if (current === '/' && next === '*') {
      inBlockComment = true
      i++
      continue
    }

    result += current
  }

  return result
}

function findSubPackagePagesByRoot(mainPagesJson: any, subPackageRoot: string) {
  // 从主应用 pages.json 的 subPackages 中定位当前微应用对应的分包
  // 例如：root === uni_modules/xxt-activity-uni
  const subPackages = Array.isArray(mainPagesJson?.subPackages) ? mainPagesJson.subPackages : []
  const targetPackage = subPackages.find((item: any) => item.root === subPackageRoot)
  if (!targetPackage) {
    throw new Error(`主应用pages.json中未找到分包：${subPackageRoot}`)
  }
  if (!Array.isArray(targetPackage.pages)) {
    throw new Error(`主应用分包${subPackageRoot}的pages配置无效`)
  }
  console.log('[findSubPackagePagesByRoot] 找到目标分包', {
    subPackageRoot,
    pagesCount: targetPackage.pages.length
  })
  return targetPackage.pages
}

function replacePagesSectionPreserveFormat(sourceText: string, nextPages: any[]) {
  // 这个函数是“精准替换 pages 字段”的核心：
  // 1. 在原始文本中找到顶层 pages 数组的起止位置
  // 2. 只替换这一个数组文本
  // 3. 其他所有文本全部原样保留
  const range = findTopLevelPagesRange(sourceText)
  if (!range) {
    throw new Error('子应用pages.json中未找到可替换的顶层 pages 配置')
  }

  // 读取原数组所在行的缩进，尽量让替换后的文本风格和原文件保持一致
  const indent = detectIndent(sourceText, range.arrayStart)
  const pagesText = JSON.stringify(nextPages, null, 2)
  const indentedPagesText = indentBlock(pagesText, indent)
  console.log('[replacePagesSectionPreserveFormat] pages 替换区间', {
    arrayStart: range.arrayStart,
    arrayEnd: range.arrayEnd,
    indentLength: indent.length,
    nextPagesCount: nextPages.length
  })
  return `${sourceText.slice(0, range.arrayStart)}${indentedPagesText}${sourceText.slice(range.arrayEnd + 1)}`
}

function findTopLevelPagesRange(sourceText: string) {
  // 这里不能简单正则替换，因为 pages.json 里除了顶层 pages 之外，
  // subPackages 下也可能出现 pages 字段。
  // 所以这里按字符流扫描，并结合对象/数组层级，只匹配“顶层对象下的 pages”。
  let objectDepth = 0
  let arrayDepth = 0
  let inString = false
  let escaped = false
  let inLineComment = false
  let inBlockComment = false

  for (let i = 0; i < sourceText.length; i++) {
    const current = sourceText[i]
    const next = sourceText[i + 1]

    if (inLineComment) {
      if (current === '\n') inLineComment = false
      continue
    }

    if (inBlockComment) {
      if (current === '*' && next === '/') {
        inBlockComment = false
        i++
      }
      continue
    }

    if (inString) {
      if (escaped) {
        escaped = false
      } else if (current === '\\') {
        escaped = true
      } else if (current === '"') {
        inString = false
      }
      continue
    }

    if (current === '/' && next === '/') {
      inLineComment = true
      i++
      continue
    }

    if (current === '/' && next === '*') {
      inBlockComment = true
      i++
      continue
    }

    if (current === '"') {
      const stringInfo = readJsonStringToken(sourceText, i)
      if (
        stringInfo.value === 'pages'
        && objectDepth === 1
        && arrayDepth === 0
      ) {
        let cursor = stringInfo.end + 1
        while (cursor < sourceText.length && /\s/.test(sourceText[cursor])) cursor++
        if (sourceText[cursor] !== ':') {
          i = stringInfo.end
          continue
        }
        cursor++
        while (cursor < sourceText.length && /\s/.test(sourceText[cursor])) cursor++
        if (sourceText[cursor] !== '[') {
          i = stringInfo.end
          continue
        }
        const arrayStart = cursor
        const arrayEnd = findMatchingBracket(sourceText, arrayStart)
        console.log('[findTopLevelPagesRange] 命中顶层 pages 数组', {
          arrayStart,
          arrayEnd
        })
        return { arrayStart, arrayEnd }
      }
      i = stringInfo.end
      continue
    }

    if (current === '{') objectDepth++
    else if (current === '}') objectDepth--
    else if (current === '[') arrayDepth++
    else if (current === ']') arrayDepth--
  }

  return null
}

function readJsonStringToken(sourceText: string, quoteIndex: number) {
  // 从指定的双引号位置开始，完整读出一个 JSON 字符串 token
  // 返回字符串内容和结束引号位置，供上层继续扫描使用
  let value = ''
  let escaped = false
  let i = quoteIndex + 1
  for (; i < sourceText.length; i++) {
    const current = sourceText[i]
    if (escaped) {
      value += current
      escaped = false
    } else if (current === '\\') {
      value += current
      escaped = true
    } else if (current === '"') {
      break
    } else {
      value += current
    }
  }
  return { value, end: i }
}

function findMatchingBracket(sourceText: string, startIndex: number) {
  // 已知 startIndex 指向一个 [ ，继续往后找到与之配对的 ]
  // 扫描时要跳过字符串和注释，避免误把内容里的中括号当成结构符号
  let depth = 0
  let inString = false
  let escaped = false
  let inLineComment = false
  let inBlockComment = false

  for (let i = startIndex; i < sourceText.length; i++) {
    const current = sourceText[i]
    const next = sourceText[i + 1]

    if (inLineComment) {
      if (current === '\n') inLineComment = false
      continue
    }

    if (inBlockComment) {
      if (current === '*' && next === '/') {
        inBlockComment = false
        i++
      }
      continue
    }

    if (inString) {
      if (escaped) {
        escaped = false
      } else if (current === '\\') {
        escaped = true
      } else if (current === '"') {
        inString = false
      }
      continue
    }

    if (current === '/' && next === '/') {
      inLineComment = true
      i++
      continue
    }

    if (current === '/' && next === '*') {
      inBlockComment = true
      i++
      continue
    }

    if (current === '"') {
      inString = true
      continue
    }

    if (current === '[') depth++
    if (current === ']') {
      depth--
      if (depth === 0) return i
    }
  }

  throw new Error('子应用pages.json中的 pages 数组括号未正确闭合')
}

function detectIndent(sourceText: string, arrayStart: number) {
  // 取出当前行前导空白，作为新 pages 数组除首行外的缩进基准
  const lineStart = sourceText.lastIndexOf('\n', arrayStart) + 1
  return sourceText.slice(lineStart, arrayStart).match(/^\s*/)?.[0] ?? ''
}

function indentBlock(content: string, indent: string) {
  // 只给第二行及之后补缩进，第一行保持 [
  // 这样能最大程度贴近原文件当前行的排版风格
  return content
    .split('\n')
    .map((line, index) => (index === 0 ? line : `${indent}${line}`))
    .join('\n')
}
// function build(macroAppPath: string, microAppPath: string) {
//   const args = process.argv.slice(2)
//   const addIndex = args.indexOf('add')

//   // 当前运行的路径
//   const __filename = fileURLToPath(import.meta.url)
//   const dirname = path.dirname(__filename)
//   let leftValue = ''
//   let rightValue = ''

//   if (addIndex === -1 || !args[addIndex - 1] || !args[addIndex + 1]) {
//     console.error('Error: Missing values around "add" parameter')
//   } else {
//     leftValue = args[addIndex - 1]
//     rightValue = args[addIndex + 1]

//     console.log('主工程:', leftValue)
//     console.log('子工程:', rightValue)
//     console.log('路径dirname:', dirname)
//     console.log('路径__filename:', __filename)
//     // 获取主工程的路径
//     const mainProjectPath = path.resolve(dirname, '../mainProject', leftValue)
//     const subProjectPath = path.resolve(dirname, '../subProject', rightValue)
//     console.log('mainProjectPath:', mainProjectPath)
//     console.log('subProjectPath:', subProjectPath)

//     // 主工程的目标路径
//     const targetPath = path.resolve(mainProjectPath, 'src/uni_modules', rightValue)
//     console.log('targetPath:', targetPath)
//     // 先删除目标路径上的所有文件在创建
//     // fs.rmSync(targetPath, { recursive: true, force: true })
//     // 如果目标路径不存在则创建他
//     if (!fs.existsSync(targetPath)) fs.mkdirSync(targetPath, { recursive: true })

//     // 子工程的需要拷贝文件的路径
//     const srcPath = path.resolve(subProjectPath, 'src')
//     copyFolder(srcPath, targetPath)

//     // 获取pages.json中的文件去赋值
//     const pagesJsonPath = path.resolve(subProjectPath, 'src/pages.json')
//     // 读取子工程的pages.json
//     const pagesJsonStr = fs.readFileSync(pagesJsonPath, 'utf-8')
//     // 消除注释
//     let pagesJson: any = pagesJsonStr.replace(/(\/\/\s*#.*?\n)/g, '')
//     pagesJson = JSON.parse(pagesJson)
//     // 小程序过滤路径
//     const wxmpFilterPath = `uni_modules/${rightValue}/`
//     // 过滤掉包含wxmpFilterPath
//     console.log('pagesJson:--', pagesJson.pages)
//     console.log('wxmpFilterPath:', wxmpFilterPath)
//     pagesJson.pages = pagesJson.pages.filter((item: any) => !item.path.includes(wxmpFilterPath))
//     console.log('pagesJson:', pagesJson.pages)
//     const subPagesPathAry = pagesJson.pages.map((item: any) => item.path)
//     // wxmpConfig 配置地址
//     const wxpmConfigPath = path.join(
//       mainProjectPath,
//       `./src/wxmp-global-config/subpack-route-map/${rightValue}.json`
//     )
//     // 在wxpmConfigPath 这个目录下 生成一个以rightValue 为名字的json文件，先判断是否存在
//     // 不存在则创建、存在则覆盖
//     fs.writeFileSync(wxpmConfigPath, JSON.stringify(subPagesPathAry, null, 2))
//     // if (!fs.existsSync(wxpmConfigPath)) {
//     //     // 不存在则创建、存在则删除
//     //     fs.writeFileSync(wxpmConfigPath, JSON.stringify(subPagesPathAry, null, 2));
//     // }
//     console.log('subPagesPathAry-----', subPagesPathAry)
//     const subPackagesRoot = {
//       root: `uni_modules/${rightValue}`,
//       pages: pagesJson.pages
//     }
//     // 获取主工程的pages.json文件
//     const mainPagesJsonPath = path.resolve(mainProjectPath, 'src/pages.json')
//     const mainPagesJson = JSON.parse(fs.readFileSync(mainPagesJsonPath, 'utf-8'))
//     if (mainPagesJson.subPackages) {
//       // 判断root 中是否存在 如果存在则覆盖
//       const index = mainPagesJson.subPackages.findIndex(
//         (item: any) => item.root === subPackagesRoot.root
//       )
//       if (index > -1) {
//         mainPagesJson.subPackages[index].pages = pagesJson.pages
//       } else {
//         mainPagesJson.subPackages = [...mainPagesJson.subPackages, subPackagesRoot]
//       }
//     } else {
//       mainPagesJson.subPackages = [subPackagesRoot]
//     }
//     console.log('mainPagesJson:', mainPagesJson)
//     // 写会到主工程的pages.json中
//     fs.writeFileSync(mainPagesJsonPath, JSON.stringify(mainPagesJson, null, 2))
//     // 删除除了pages文件夹下的所有文件
//     deleteNonPagesFiles(targetPath)
//   }
//   // 递归复制文件夹的函数
//   function copyFolder(source: string, destination: string) {
//     // 读取源文件夹中的所有内容
//     try {
//       const files = fs.readdirSync(source, { withFileTypes: true })
//       // 遍历源文件夹中的每个文件/文件夹
//       files.forEach((element) => {
//         // console.log('element:', element.name);
//         const sourceFilePath = path.join(source, element.name) // 源文件/文件夹路径
//         const destinationFilePath = path.join(destination, element.name) // 目标文件/文件夹路径
//         // console.log('sourceFilePath:', sourceFilePath);
//         // console.log('destinationFilePath:', destinationFilePath);
//         // 判断当前是文件夹还是文件
//         const isDirectory = fs.statSync(sourceFilePath).isDirectory()
//         // 只复制pages文件夹下的所有文件，如果不是pages文件夹下的文件则跳过不复置

//         if (isDirectory) {
//           console.log('是文件', sourceFilePath)
//           // 创建目标文件夹
//           if (!fs.existsSync(destinationFilePath))
//             fs.mkdirSync(destinationFilePath, { recursive: true })
//           // 递归调用，拷贝文件夹
//           copyFolder(sourceFilePath, destinationFilePath)
//         } else {
//           // 拷贝文件到指定路径
//           fs.copyFileSync(sourceFilePath, destinationFilePath)
//           // 判断destinationFilePath文件是不是包含config/index.ts
//           if (destinationFilePath.includes('config/index.ts')) {
//             // 如果是则替换成config/index.ts
//             let content = fs.readFileSync(destinationFilePath, 'utf-8')
//             // 将content中的内容export const PUSH_URL = ''; 替换成export const PUSH_URL = 'uni_modules/${rightValue}';
//             content = content.replace(
//               "export const PUSH_URL = ''",
//               `export const PUSH_URL = \'uni_modules/${rightValue}/\'`
//             )

//             console.log('config-content12223:', typeof content, content)
//             fs.writeFileSync(destinationFilePath, content)
//           }
//         }
//       })
//     } catch (error) {
//       if (error) {
//         console.error('文件夹读取错误:', error)
//       }
//     }
//   }

//   function deleteNonPagesFiles(directory: string) {
//     fs.readdirSync(directory).forEach((file) => {
//       const filePath = path.join(directory, file)
//       const stats = fs.statSync(filePath)
//       // console.log('deleteNonPagesFiles--', filePath, stats.isFile());

//       if (stats.isFile() && !filePath.includes('/pages/')) {
//         // 如果是文件且不在 pages 文件夹下，则删除
//         fs.unlinkSync(filePath)
//         console.log(`stats.isFile Deleted: ${filePath}`)
//       } else if (stats.isDirectory() && file !== 'pages') {
//         // 如果是文件夹，则递归删除其下的文件
//         fs.rmSync(filePath, { recursive: true, force: true })
//         console.log(`stats.isDirectory Deleted: ${filePath}`)
//       }
//     })
//   }
// }
