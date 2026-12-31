import { nearest } from '@openagentui/core'

/** What the server says: on the console, and in answers of its API. */
export interface ServerWords {
  colon: string
  /** The two sorts of pages. */
  screen: string
  chat: string
  database: string
  embedded(dir: string): string
  platform: string
  sample(name: string): string
  model: string
  using(name: string, search: boolean): string
  noModel: string
  modelIs(name: string | null): string
  building: string
  rebuilding: string
  notBuilt(reason: string): string
  notStarted(reason: string): string
  running(port: number): string
  portTaken(port: number): string
  openAt(port: number): string
  onlyHere: string
  badForm: string
  badKey: string
  badAddress: string
  incomplete: string
  tooLong: string
  notConnected: string
  noAnswer: string
  test: { system: string; ask: string; search: string }
  /** What the history of a new screen begins with. */
  newScreen: string
  tooManyScreens(most: number): string
  tooManyPictures(most: number): string
  inUse: string
  nothingThere: string
}

const WORDS: Record<string, ServerWords> = {
  en: {
    colon: ': ',
    screen: 'Big screen',
    chat: 'Chat',
    database: 'Database',
    embedded: (dir) => `embedded (${dir})`,
    platform: 'Ontology platform',
    sample: (name) => `none yet, so all data is made up: ${name}`,
    model: 'Model',
    using: (name, search) => `${name}, ${search ? 'can search the web' : 'cannot search the web'}`,
    noModel: 'none yet. Open a page and press "Settings"',
    modelIs: (name) => (name ? `The model is now ${name}` : 'There is no model any more'),
    building: 'Building the page for the first time. This takes a few seconds …',
    rebuilding: 'The code has changed. Building the page again …',
    notBuilt: (reason) => `The page could not be built again, so the old one is used: ${reason}`,
    notStarted: (reason) => `Could not start: ${reason}`,
    running: (port) =>
      `It is running already: http://localhost:${port}. To start another one, give it a PORT and a DATA_DIR of its own`,
    portTaken: (port) => `Another program uses port ${port}. Choose another one with PORT`,
    openAt: (port) => `Open it at http://localhost:${port}. For another address, add that to ALLOWED_ORIGINS`,
    onlyHere: 'Settings can only be changed on the computer this runs on, at localhost or 127.0.0.1',
    badForm: 'Something in the form is not right',
    badKey: 'There is a space or another odd character in the key. Copy it again',
    badAddress: 'The address has to start with http:// or https://',
    incomplete: 'Something is still missing',
    tooLong: 'No answer after 45 seconds',
    notConnected: 'Could not connect',
    noAnswer: 'Connected, but the model did not answer',
    test: { system: 'This tests a connection. Answer with one word: yes', ask: 'Are you there?', search: 'news today' },
    newScreen: 'New screen',
    tooManyScreens: (most) => `There can be ${most} screens. Delete one first`,
    tooManyPictures: (most) => `A screen can keep ${most} pictures. Delete one first`,
    inUse: 'This screen is open somewhere. Close it there first',
    nothingThere: 'This is not there any more',
  },
  'zh-CN': {
    colon: '：',
    screen: '大屏',
    chat: '聊天',
    database: '数据库',
    embedded: (dir) => `内置（${dir}）`,
    platform: '本体平台',
    sample: (name) => `还没有接，用的是虚构的示例数据：${name}`,
    model: '模型',
    using: (name, search) => `${name}，${search ? '可以联网搜索' : '不能联网搜索'}`,
    noModel: '还没有配置。打开页面，点「配置」',
    modelIs: (name) => (name ? `模型换成了 ${name}` : '现在没有可用的模型'),
    building: '第一次启动，先构建页面，大约几秒…',
    rebuilding: '代码有变化，重新构建页面，大约几秒…',
    notBuilt: (reason) => `没能重新构建，先用原来的页面：${reason}`,
    notStarted: (reason) => `没能启动：${reason}`,
    running: (port) =>
      `已经在运行了：http://localhost:${port} 。要再开一个，用 PORT 和 DATA_DIR 另外指定端口和数据目录`,
    portTaken: (port) => `端口 ${port} 被别的程序占用了，用 PORT 换一个`,
    openAt: (port) => `请用 http://localhost:${port} 打开。要用别的地址，先写进 ALLOWED_ORIGINS`,
    onlyHere: '只能在运行它的这台电脑上修改配置，地址用 localhost 或 127.0.0.1',
    badForm: '填写的内容不对',
    badKey: '密钥里有空格或中文字符，请重新复制',
    badAddress: '地址要以 http:// 或 https:// 开头',
    incomplete: '还没有填完整',
    tooLong: '等了 45 秒还没有回答',
    notConnected: '没有连上',
    noAnswer: '连上了，但模型没有回答',
    test: { system: '这是一次连接测试。只回答一个字：好', ask: '在吗？', search: '今天的新闻' },
    newScreen: '新的屏幕',
    tooManyScreens: (most) => `最多 ${most} 块屏，先删掉一块`,
    tooManyPictures: (most) => `一块屏最多存 ${most} 张画面，先删掉一张`,
    inUse: '这块屏正在别处开着，先在那边关掉',
    nothingThere: '已经不在了',
  },
}

export const LANGUAGES = Object.keys(WORDS)
export const serverWords = (language: string): ServerWords => WORDS[nearest(LANGUAGES, language)!]
