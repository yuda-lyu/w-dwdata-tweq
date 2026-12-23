import get from 'lodash-es/get.js'
import pmRetry from 'wsemi/src/pmRetry.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import fsWriteBufferAtomic from 'wsemi/src/fsWriteBufferAtomic.mjs'


//MAX_ATTEMPTS, 最多嘗試次數(含首次)
let MAX_ATTEMPTS = 3


//DELAY_MS, 兩次嘗試之間之等待(ms)
let DELAY_MS = 1000


//TIMEOUT_MS, 單次嘗試之時限(ms), 含讀取回應本文
let TIMEOUT_MS = 60000


let core = async (url, fp) => {

    //fetch, 逾時訊號亦涵蓋回應本文之讀取
    let res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })

    //check
    if (!res.ok) {
        throw new Error(`can not download file, status[${res.status}]: ${res.statusText}`)
    }

    //buffer
    let arrayBuffer = await res.arrayBuffer()
    let buffer = Buffer.from(arrayBuffer)

    //writeFile, 原子寫入(同資料夾暫存檔再改名), 失敗時不留半份檔; 上層資料夾須已存在
    chkFsResult(fsWriteBufferAtomic(fp, buffer, { createParent: false }), 'failed to write file')

}


//hideUrl, fetch於網址不能解析或帶帳密時之錯誤訊息含完整網址(含查詢字串), 改固定訊息
let hideUrl = (err, url) => {
    if (String(get(err, 'message')).includes(String(url))) {
        return new Error('can not download file, invalid url')
    }
    return err
}


let attempt = async (url, fp) => {
    try {
        await core(url, fp)
    }
    catch (err) {
        let errHide = hideUrl(err, url)
        console.log(errHide)
        throw errHide
    }
}


//downloadFile, 下載url存為fp, 失敗最多嘗試MAX_ATTEMPTS次, 成功即返回; 全部失敗reject最後一次嘗試之錯誤
let downloadFile = async (url, fp) => {
    await pmRetry(() => attempt(url, fp), { maxAttempts: MAX_ATTEMPTS, delayMs: DELAY_MS })
}


export default downloadFile
