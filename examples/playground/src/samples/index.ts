import * as en from './en.ts'
import type { Samples } from './shared.ts'
import * as zhCN from './zh-CN.ts'

export const SAMPLES: Record<string, Samples> = { en, 'zh-CN': zhCN }
export type { Sample, Samples } from './shared.ts'
