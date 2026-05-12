<template>
  <div class="micro-app-bg">
    <div class="top-action-row">
      <el-button type="primary" size="default" @click="createMacroApp">创建主应用</el-button>
      <div class="config-action-row">
        <el-input
          v-model="configSavePath"
          class="config-path-input"
          placeholder="请选择配置保存路径"
          readonly
        />
        <el-popover
          placement="bottom"
          :width="360"
          trigger="hover"
        >
          <template #reference>
            <el-icon class="config-help-icon"><InfoFilled /></el-icon>
          </template>
          <div class="config-help-content">
            <div>1. 先点击“选择路径”，选择一个用于保存配置文件的文件夹。</div>
            <div>2. 点击“导出”后，当前已配置的主应用和微应用列表会生成一个 `merge-micro-app-config.json` 文件，保存到上面选择的文件夹中。</div>
            <div>3. 点击“导入”后，选择之前导出的 json 配置文件，程序会自动恢复主应用和微应用配置，并保存到 localStorage 中。</div>
            <div>4. 这个功能适合在程序更新、重装或者更换电脑后，快速恢复已经配置好的主应用和微应用。</div>
          </div>
        </el-popover>
        <el-button type="info" size="default" @click="selectConfigSavePath">选择路径</el-button>
        <el-button type="success" size="default" @click="exportMicroAppConfig">导出</el-button>
        <el-button type="warning" size="default" @click="importMicroAppConfig">导入</el-button>
      </div>
    </div>
    <el-table
      class="micro-app-table"
      :data="macroAppAry"
      style="width: 100%; margin-bottom: 20px"
      row-key="id"
      border
      default-expand-all
      v-loading="loading"
    >
      <el-table-column prop="name" label="应用名称" />
      <el-table-column prop="path" label="应用地址" />
      <el-table-column fixed="right" label="操作">
        <template #default="scope">
          <!-- 主应用按钮 -->
          <el-button v-if="scope.row.type == 0"  type="primary" size="small" @click="editMacroApp(scope.row)">编辑主应用</el-button>
          <el-button v-if="scope.row.type == 0"  type="primary" size="small" @click="addMicroApp(scope.row)">添加微应用</el-button>
          <el-popconfirm
            v-if="scope.row.type == 0"
            confirm-button-text="确定"
            cancel-button-text="取消"
            :icon="InfoFilled"
            icon-color="#626AEF"
            title="确定删除主应用?"
            @confirm="deleteMacroApp(scope.row)"
          >
            <template #reference>
              <el-button  type="danger" size="small">删除主应用</el-button>
            </template>
          </el-popconfirm>
          <!-- 微应用按钮 -->
          <el-button v-if="scope.row.type == 1"  type="success" size="small" @click="editMicroApp(scope.row)">编辑微应用</el-button>
          <el-popconfirm
            v-if="scope.row.type == 1"
            confirm-button-text="确定"
            cancel-button-text="取消"
            :icon="InfoFilled"
            icon-color="#626AEF"
            title="确定删除微应用?"
            @confirm="deleteMicroApp(scope.row)"
          >
            <template #reference>
              <el-button  type="danger" plain size="small" >删除微应用</el-button>
            </template>
          </el-popconfirm>
          <el-button v-if="scope.row.type == 1"  type="primary" size="small" @click="buildMicroApp(scope.row)">构建</el-button>
          <el-button v-if="scope.row.type == 1"  type="warning" size="small" @click="reverseBuildMicroApp(scope.row)">反向构建</el-button>
        </template>
      </el-table-column>
    </el-table>
  </div>
  <AddMaMicroAppDialog
    v-model:dialogVisible="dialogVisible"
    :dialog-url="dialogUrl"
    :main-url="mainUrl"
    :create-eite-app-type="createEiteAppType"
    :title="titleName"
    @click-sure="clickSure"
  />
  <el-dialog
    v-model="logVisible"
    title="构建日志"
    width="500"
  >
  <div class="log-container">
    <div v-for="(item, index) in logTestAry" :key="index"><strong style="font-weight: bold;">{{`${index + 1}、`}}</strong>{{ item }}<br></div>
  </div>
  </el-dialog>
</template>

<script setup lang="ts">
import fs from 'node:fs'
import path from 'node:path'
import { id } from 'element-plus/es/locale';
import { InfoFilled } from '@element-plus/icons-vue'
import AddMaMicroAppDialog from './components/AddMaMicroAppDialog.vue'
import { microAppBuild, reverseMicroAppBuild } from '@/utils/build'
import { EventEmitter } from 'node:events'
import { ipcRenderer } from 'electron'
const LOCAL_STORAGE_MACRO_APP_KEY = 'macroAppAry'
const LOCAL_STORAGE_CONFIG_SAVE_PATH_KEY = 'mergeMicroAppConfigSavePath'
const EXPORT_FILE_NAME = 'merge-micro-app-config.json'
const dialogVisible = ref(false)
const loading = ref(false)
// 创建主应用或者微应用 0 创建主应用 1 添加微应用 2 编辑主应用 3 编辑微应用
const createEiteAppType = ref(0)
const dialogUrl = ref('')
const mainUrl = ref('')
const macroAppAry = ref([])
// 配置导出目录，单独持久化到 localStorage，方便程序重装后快速恢复导入导出能力
const configSavePath = ref('')
const events = new EventEmitter()
const logVisible = ref(false)
const logTestAry = ref([])
// 打开“创建主应用”弹窗，并重置当前编辑上下文
const createMacroApp = () => {
  dialogVisible.value = true
  dialogUrl.value = ''
  mainUrl.value = ''
  createEiteAppType.value = 0
}
// 根据当前弹窗模式，动态返回标题文本
const titleName = computed(() => {
  const obj = {
    0: '创建主应用',
    1: '创建微应用',
    2: '编辑主应用',
    3: '编辑微应用'
  }
  return obj[createEiteAppType.value]
})
// 主应用和微应用对象结构，内部存储的是地址path
// const obj = [
//   {
//     name: '主应用',
//     path: '',
//     children: [
//       {
//         name: '微应用',
//         path: ''
//       }
//     ]
//   }
// ]
onMounted(() => {
  // 存储在storeRage中
  const obj = JSON.parse(localStorage.getItem(LOCAL_STORAGE_MACRO_APP_KEY) || '[]')
  macroAppAry.value = obj
  configSavePath.value = localStorage.getItem(LOCAL_STORAGE_CONFIG_SAVE_PATH_KEY) || ''
  console.log('初始化 macroAppAry---', macroAppAry.value)
  console.log('初始化 configSavePath---', configSavePath.value)
  events.on('eventLogyuye', (data: any) => {
    console.log('传递过来的信息---eventLogyuye---', data)
    // logVisible.value = true
    // logTestAry.value.push(data)
  })
  console.log('eventLog---event--', events)
  // EventEmitter 监听
  // 使用ipc管道，接收主进程传递过来的文件夹路径
  ipcRenderer.on('eventLogVueProcess', (event, message) => {
    console.log('传递过来的信息----eventLogVueProcess---', message)
    logVisible.value = true
    logTestAry.value.push(message)
  })
  // 单独监听“配置导出目录”选择结果，避免和原有主应用/微应用目录选择串用同一个事件
  ipcRenderer.on('configFolderPathChange', (event, message) => {
    const folderPath = message ? message[0] : ''
    if (!folderPath) return
    configSavePath.value = folderPath
    localStorage.setItem(LOCAL_STORAGE_CONFIG_SAVE_PATH_KEY, folderPath)
    console.log('配置保存路径已更新---', folderPath)
  })
  // 单独监听“配置导入文件”选择结果，拿到 json 文件路径后立即执行导入
  ipcRenderer.on('configJsonFilePathChange', (event, message) => {
    const filePath = message ? message[0] : ''
    if (!filePath) return
    console.log('准备导入配置文件---', filePath)
    handleImportConfigFile(filePath)
  })
})

// 统一保存主应用/微应用配置到 localStorage，避免多处重复写 key
const saveMacroAppAryToLocalStorage = () => {
  localStorage.setItem(LOCAL_STORAGE_MACRO_APP_KEY, JSON.stringify(macroAppAry.value))
}

// 选择“配置导出目录”
const selectConfigSavePath = () => {
  console.log('selectConfigSavePath---')
  ipcRenderer.send('openConfigFolderDialog')
}

// 导出当前主应用/微应用配置到选定目录
const exportMicroAppConfig = () => {
  try {
    if (!configSavePath.value) {
      ElMessage.error('请先选择配置保存路径')
      return
    }
    if (!fs.existsSync(configSavePath.value)) {
      ElMessage.error('配置保存路径不存在，请重新选择')
      return
    }

    const exportFilePath = path.join(configSavePath.value, EXPORT_FILE_NAME)
    const exportConfig = {
      version: '1.0.1',
      exportedAt: new Date().toISOString(),
      configSavePath: configSavePath.value,
      macroAppAry: macroAppAry.value
    }
    fs.writeFileSync(exportFilePath, JSON.stringify(exportConfig, null, 2), 'utf-8')
    console.log('导出配置成功---', exportFilePath, exportConfig)
    ElMessage({
      message: `导出成功：${exportFilePath}`,
      type: 'success',
      duration: 5000
    })
  } catch (error: any) {
    console.error('导出配置失败---', error)
    ElMessage({
      message: error.message || '导出配置失败',
      type: 'error',
      plain: true,
      showClose: true,
      duration: 6000
    })
  }
}

// 打开 json 文件选择器，真正导入逻辑放在 handleImportConfigFile 中
const importMicroAppConfig = () => {
  console.log('importMicroAppConfig---')
  ipcRenderer.send('openConfigJsonFileDialog')
}

// 读取并校验导入文件，成功后更新页面数据并持久化
const handleImportConfigFile = (filePath: string) => {
  try {
    if (path.extname(filePath).toLowerCase() !== '.json') {
      throw new Error('导入文件必须是 json 格式')
    }

    const fileContent = fs.readFileSync(filePath, 'utf-8')
    console.log('导入配置文件内容长度---', fileContent.length)
    const importConfig = JSON.parse(fileContent)
    validateImportConfig(importConfig)

    macroAppAry.value = importConfig.macroAppAry
    saveMacroAppAryToLocalStorage()

    // 如果导入文件中包含导出目录，则一并恢复，方便程序重装后继续使用同一配置目录
    if (importConfig.configSavePath && typeof importConfig.configSavePath === 'string') {
      configSavePath.value = importConfig.configSavePath
      localStorage.setItem(LOCAL_STORAGE_CONFIG_SAVE_PATH_KEY, importConfig.configSavePath)
    }

    console.log('导入配置成功---', importConfig)
    ElMessage({
      message: '导入成功',
      type: 'success',
      duration: 4000
    })
  } catch (error: any) {
    console.error('导入配置失败---', error)
    ElMessage({
      message: error.message || '导入配置失败',
      type: 'error',
      plain: true,
      showClose: true,
      duration: 6000
    })
  }
}

// 校验导入文件结构，至少要符合导出规则里的 macroAppAry 数组结构
const validateImportConfig = (importConfig: any) => {
  if (!importConfig || typeof importConfig !== 'object') {
    throw new Error('导入配置内容无效')
  }
  if (!Array.isArray(importConfig.macroAppAry)) {
    throw new Error('导入配置缺少 macroAppAry 数组')
  }
}

const editMacroApp = (obj: any) => {
  console.log('editMacroApp---', obj)
  // 编辑主应用时，dialogUrl 和 mainUrl 都指向主应用自身路径
  dialogVisible.value = true
  dialogUrl.value = obj.path
  mainUrl.value = obj.path
  createEiteAppType.value = 2
}
const addMicroApp = (obj: any) => {
  // 添加微应用时，不预填微应用路径，但要带上所属主应用路径
  dialogVisible.value = true
  dialogUrl.value = ''
  mainUrl.value = obj.path
  createEiteAppType.value = 1
  console.log('addMicroApp---', obj)
}
const deleteMacroApp = (obj: any) => {
  console.log('deleteMacroApp---', obj)
  const index = macroAppAry.value.findIndex((item: any) => item.path === obj.path)
  if (index > -1) {
    macroAppAry.value.splice(index, 1)
    saveMacroAppAryToLocalStorage()
  }
}
const deleteMicroApp = (obj: any) => {
  console.log('deleteMicroApp---', obj)
  const index = macroAppAry.value.findIndex((item: any) => item.id === obj.parentId)
  if (index > -1) {
    macroAppAry.value[index].children = macroAppAry.value[index].children.filter((item: any) => item.path !== obj.path)
    saveMacroAppAryToLocalStorage()
  }
}
const editMicroApp = (obj: any) => {
  console.log('editMicroApp---', obj)
  const {parentId, id} = obj
  // 编辑微应用时，先根据 parentId 找到所属主应用
  const macroObj = macroAppAry.value.find((item: any) => item.id === parentId)
  if(!macroObj) return
  dialogVisible.value = true
  dialogUrl.value = obj.path
  mainUrl.value = macroObj.path
  createEiteAppType.value = 3
}
const buildMicroApp = async (obj: any) => {
  console.log('buildMicroApp---', obj)
  const {parentId, id} = obj
  // 正向构建时，微应用只是子节点，所以需要先回查它所属的主应用
  const macroObj = macroAppAry.value.find((item: any) => item.id === parentId)
  if(!macroObj) return
  loading.value = true
  // 每次新的构建前先清空日志，避免和上一次内容混在一起
  logTestAry.value = []
  console.log('准备正向构建---', {
    macroName: macroObj.name,
    macroPath: macroObj.path,
    microName: obj.name,
    microPath: obj.path
  })
  try {
    await microAppBuild(macroObj.path, macroObj.name, obj.path, obj.name, events)
    ElMessage({
      message: '构建成功',
      type: 'success',
    })
    loading.value = false
  } catch (error) {
    loading.value = false
    console.log('error---', error)
    ElMessage({
      message: error.message,
      type: 'error',
      plain: true,
      showClose: true,
      duration:6000
    })
  }
}
// 反向构建：
// 1. 以主应用 src/uni_modules/<微应用名> 为源
// 2. 覆盖回微应用自己的 src
// 3. 再从主应用 pages.json 对应分包中提取 pages，精准替换微应用顶层 pages
const reverseBuildMicroApp = async (obj: any) => {
  console.log('reverseBuildMicroApp---', obj)
  const { parentId } = obj
  // 和正向构建一样，需要先通过 parentId 找到当前微应用对应的主应用
  const macroObj = macroAppAry.value.find((item: any) => item.id === parentId)
  if (!macroObj) return
  loading.value = true
  // 反向构建开始前清空旧日志，让当前这次操作更容易阅读
  logTestAry.value = []
  console.log('准备反向构建---', {
    macroName: macroObj.name,
    macroPath: macroObj.path,
    microName: obj.name,
    microPath: obj.path
  })
  try {
    await reverseMicroAppBuild(macroObj.path, macroObj.name, obj.path, obj.name, events)
    ElMessage({
      message: '反向构建成功',
      type: 'success',
    })
    loading.value = false
  } catch (error) {
    loading.value = false
    console.log('reverse error---', error)
    ElMessage({
      message: error.message,
      type: 'error',
      plain: true,
      showClose: true,
      duration: 6000
    })
  }
}
const confirm = (obj: any) => {
  console.log('confirm---', obj)
}
const clickSure = (obj: any) => {
  console.log('clickSure---', obj)
  const { url, mainUrl, type } = obj
  // 约定使用目录最后一段作为主应用/微应用名称
  const name = url.split('/').pop()
  // 0 创建主应用 1 创建微应用 2 编辑主应用 3 编辑微应用
  switch (type) {
    case 0:
      {
        // 先判断是否有主应用
        const mainIndex = macroAppAry.value.findIndex((item: any) => item.path === url)
        if (mainIndex > -1) {
          ElMessage.error('该主应用已存在')
          return
        }
        macroAppAry.value.push({
          id: Date.now(),
          name,
          path: url,
          type: 0,
          children: []
        })
      }
      break
    case 1:
      {
        const mainIndex = macroAppAry.value.findIndex((item: any) => item.path === mainUrl)
        if (mainIndex > -1) {
          const microIndex = macroAppAry.value[mainIndex].children.findIndex(
            (item: any) => item.path === url
          )
          if (microIndex > -1) {
            ElMessage.error('该微应用已存在')
            return
          }
          macroAppAry.value[mainIndex].children.push({
            id: Date.now(),
            parentId: macroAppAry.value[mainIndex].id,
            name,
            path: url,
            type: 1
          })
        }
      }
      break
    case 2:
      {
        const mainIndex = macroAppAry.value.findIndex((item: any) => item.path === mainUrl)
        if (mainIndex > -1) {
          const mainObj = macroAppAry.value[mainIndex]
          mainObj.name = name
          mainObj.path = url
          macroAppAry.value.splice(mainIndex, 1, mainObj)
        }
      }
      break
    case 3:
      {
        const mainIndex = macroAppAry.value.findIndex((item: any) => item.path === mainUrl)
        if (mainIndex > -1) {
          const microIndex = macroAppAry.value[mainIndex].children.findIndex(
            (item: any) => item.path === dialogUrl.value
          )
          if (microIndex > -1) {
            const microObj = macroAppAry.value[mainIndex].children[microIndex]
            microObj.name = name
            microObj.path = url
            macroAppAry.value[mainIndex].children.splice(microIndex, 1, microObj)
          }
        }
      }
      break
  }
  saveMacroAppAryToLocalStorage()
  console.log('macroAppAry---', macroAppAry.value)
}
</script>

<script lang="ts">
export default {
  name: 'MergeMicroApp'
}
</script>

<style scoped lang="scss">
.micro-app-bg {
  height: 95vh;
}
.top-action-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}
.config-action-row {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  flex: 1;
}
.config-path-input {
  max-width: 420px;
}
.config-help-icon {
  flex-shrink: 0;
  font-size: 18px;
  color: var(--el-color-info);
  cursor: pointer;
}
.config-help-content {
  line-height: 1.8;
  font-size: 13px;
  color: #606266;
}
.micro-app-table {
  :deep(.el-table__row--level-1) {
    --el-table-tr-bg-color: var(--el-color-success-light-9);
  }
}
.log-container{
  max-height: 500px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: flex-start;
  overflow: auto;
  div {
    margin-top: 8px;
  }
}
</style>
