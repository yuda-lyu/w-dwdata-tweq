import get from 'lodash-es/get.js'
import pmRetry from 'wsemi/src/pmRetry.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import fsWriteBufferAtomic from 'wsemi/src/fsWriteBufferAtomic.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
import pm2resolve from 'wsemi/src/pm2resolve.mjs'


//MAX_ATTEMPTS, 最多嘗試次數(含首次)
let MAX_ATTEMPTS = 3


//DELAY_MS, 兩次嘗試之間之等待(ms)
let DELAY_MS = 1000


//TIMEOUT_MS, 單次嘗試之時限(ms), 含讀取回應本文
let TIMEOUT_MS = 60000


//hideUrl, fetch於網址不能解析或帶帳密時之錯誤訊息含完整網址(含查詢字串), 改固定訊息
let hideUrl = (err, url) => {
    if (String(get(err, 'message')).includes(String(url))) {
        return new Error('can not download file, invalid url')
    }
    return err
}


//attempt, 單次嘗試, 失敗時於console輸出一列固定訊息(useShowLog為true時)後拋錯: 有回應而沒有可用之內容者帶其原因, 其他帶錯誤類別與代碼(同downloadEqs)
let attempt = async (url, fp, useShowLog) => {

    //reason, 有回應而沒有可用內容之原因: 狀態碼(非2xx, 或規定沒有本文之204、205)或本文為0位元組
    let reason = ''

    try {

        //fetch, 逾時訊號亦涵蓋回應本文之讀取
        let res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })

        //check, fetch於非2xx時不拋錯, 須自行檢查; 不讀取之本文須取消使連線釋放, 不等待取消完成, 取消失敗不影響重試與錯誤之回報
        if (!res.ok || res.status === 204 || res.status === 205) {
            reason = `status[${res.status}]`
            pm2resolve(() => res.body?.cancel())()
            throw new Error(`can not download file, status[${res.status}]: ${res.statusText}`)
        }

        //buffer
        let arrayBuffer = await res.arrayBuffer()
        let buffer = Buffer.from(arrayBuffer)

        //check, 沒有內容者不寫檔
        if (buffer.length === 0) {
            reason = 'empty response'
            throw new Error('can not download file, empty response')
        }

        //writeFile, 原子寫入(同資料夾暫存檔再改名), 失敗時不留半份檔; 上層資料夾須已存在
        chkFsResult(fsWriteBufferAtomic(fp, buffer, { createParent: false }), 'failed to write file')

    }
    catch (err) {
        //不印原錯誤物件: 其堆疊帶本機路徑, 連線錯誤帶對端位址, 網址不能解析者帶完整網址
        if (useShowLog) {
            let brief = reason === '' ? ` ${getDiagBriefErr(err, { format: 'text', nested: ['cause'], types: ['DOMException'] })}` : `, ${reason}`
            console.log(`can not download file${brief}`)
        }
        throw hideUrl(err, url)
    }

}


//downloadFile, 下載url存為fp, 失敗最多嘗試MAX_ATTEMPTS次, 成功即返回; 全部失敗reject最後一次嘗試之錯誤; opt.useShowLog為false時不輸出至console, 其餘視同預設true
let downloadFile = async (url, fp, opt = {}) => {
    let useShowLog = get(opt, 'useShowLog') !== false
    await pmRetry(() => attempt(url, fp, useShowLog), { maxAttempts: MAX_ATTEMPTS, delayMs: DELAY_MS })
}


export default downloadFile
