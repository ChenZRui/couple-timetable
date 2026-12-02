import { Capacitor, type PluginListenerHandle } from '@capacitor/core'
import { InAppBrowser, ToolBarType } from '@capgo/capacitor-inappbrowser'
import { buildInjectScript, type ExtendedImportMessage, type SchoolConfig } from './adapters'
import { BUILTIN_SCHOOLS } from './schools'

/**
 * 打开内置浏览器让用户登录指定学校的教务系统，点击页面上的"导入课表"后回传数据。
 * resolve 时返回第一条 result/error 消息；用户直接关闭则 resolve(null)。
 */
export async function importFromJwxt(school: SchoolConfig = BUILTIN_SCHOOLS[0]): Promise<ExtendedImportMessage | null> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('教务导入需要在安卓 App 中使用（浏览器预览中不可用），可以先用"AI 截图导入"、"粘贴数据"或手动添加。')
  }
  const injectCode = buildInjectScript(school)
  const handles: PluginListenerHandle[] = []
  const cleanup = () => handles.forEach((h) => h.remove())

  return new Promise<ExtendedImportMessage | null>((resolve) => {
    let done = false
    const finish = (v: ExtendedImportMessage | null) => {
      if (done) return
      done = true
      cleanup()
      resolve(v)
    }
    ;(async () => {
      handles.push(
        await InAppBrowser.addListener('browserPageLoaded', () => {
          InAppBrowser.executeScript({ code: injectCode }).catch(() => {})
        }),
      )
      handles.push(
        await InAppBrowser.addListener('messageFromWebview', (e) => {
          const msg = (e.detail ?? (e.rawMessage ? JSON.parse(e.rawMessage) : null)) as ExtendedImportMessage | null
          if (!msg || (msg.type !== 'result' && msg.type !== 'error')) return
          InAppBrowser.close().catch(() => {})
          finish(msg)
        }),
      )
      handles.push(await InAppBrowser.addListener('closeEvent', () => finish(null)))
      await InAppBrowser.openWebView({
        url: school.url,
        title: `${school.shortName || school.name} · 登录后点右下角导入`,
        toolbarType: ToolBarType.NAVIGATION,
        isPresentAfterPageLoad: false,
      })
    })().catch((err) => {
      cleanup()
      if (!done) {
        done = true
        resolve({ type: 'error', adapter: school.adapter, message: String(err) })
      }
    })
  })
}
