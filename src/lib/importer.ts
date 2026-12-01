import { Capacitor, type PluginListenerHandle } from '@capacitor/core'
import { InAppBrowser, ToolBarType } from '@capgo/capacitor-inappbrowser'
import { INJECT_SCRIPT, NUIST_JWXT_URL, type ImportMessage } from './nuist'

/**
 * 打开内置浏览器让用户登录教务系统，点击页面上的"导入课表"后回传数据。
 * resolve 时返回第一条 result/error 消息；用户直接关闭则 resolve(null)。
 */
export async function importFromJwxt(): Promise<ImportMessage | null> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('教务导入需要在安卓 App 中使用（浏览器预览中不可用），可以先用"粘贴数据"或手动添加。')
  }
  const handles: PluginListenerHandle[] = []
  const cleanup = () => handles.forEach((h) => h.remove())

  return new Promise<ImportMessage | null>((resolve) => {
    let done = false
    const finish = (v: ImportMessage | null) => {
      if (done) return
      done = true
      cleanup()
      resolve(v)
    }
    ;(async () => {
      handles.push(
        await InAppBrowser.addListener('browserPageLoaded', () => {
          InAppBrowser.executeScript({ code: INJECT_SCRIPT }).catch(() => {})
        }),
      )
      handles.push(
        await InAppBrowser.addListener('messageFromWebview', (e) => {
          const msg = (e.detail ?? (e.rawMessage ? JSON.parse(e.rawMessage) : null)) as ImportMessage | null
          if (!msg || (msg.type !== 'result' && msg.type !== 'error')) return
          if (msg.type === 'result') {
            InAppBrowser.close().catch(() => {})
            finish(msg)
          } else {
            // 出错时不关闭浏览器，让用户可以继续操作；但也把信息传回去
            finish(msg)
            InAppBrowser.close().catch(() => {})
          }
        }),
      )
      handles.push(await InAppBrowser.addListener('closeEvent', () => finish(null)))
      await InAppBrowser.openWebView({
        url: NUIST_JWXT_URL,
        title: '登录教务系统后点右下角导入',
        toolbarType: ToolBarType.NAVIGATION,
        isPresentAfterPageLoad: false,
      })
    })().catch((err) => {
      cleanup()
      if (!done) {
        done = true
        resolve({ type: 'error', message: String(err) })
      }
    })
  })
}
