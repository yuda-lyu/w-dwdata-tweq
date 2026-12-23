import { blocked } from './netGuard.mjs'
/**
 * 子行程: 於套件複本之根目錄執行預設處理函數, 於stdout輸出JSON供unit-netGuard.test.mjs比對
 *
 * 須以--import載入netRecord.mjs, 並以複本之根為工作目錄; 引數為情境名:
 * net:    預設funDownload與預設funAdd各對氣象署送出請求, 另以http、https、tls、net連外部主機與本機
 * fresh:  未給opt執行一輪(預設資料夾皆不存在)
 * seeded: 未給opt執行一輪(預設資料夾皆已存在而內有前次成果), 氣象署查詢以替身回覆成功(即下載成功而清空、覆寫預設資料夾之情境)
 */
import fs from 'fs'
import net from 'net'
import tls from 'tls'
import http from 'http'
import https from 'https'
import WDwdataTweq from '../../src/WDwdataTweq.mjs'
import parseData from '../../src/parseData.mjs'
import { sent } from './netRecord.mjs'
import { dayStart, dayEnd, initFolders, funDownloadOf, run, getRow } from './runTools.mjs'


console.log = () => {} //stdout只供輸出結果

let setTimeoutOri = globalThis.setTimeout
globalThis.setTimeout = (f, ms, ...args) => setTimeoutOri(f, ms === 1000 ? 1 : ms, ...args) //縮短downloadFile兩次嘗試之間隔


//errOf, 連線物件之錯誤訊息
let errOf = (o) => new Promise((resolve) => {
    o.on('error', (err) => resolve(err.message))
})


let scenes = {

    net: async() => {

        //reqs, 程式所要求之網址, 記錄後原樣轉交守門
        let reqs = []
        let fetchGuard = globalThis.fetch
        globalThis.fetch = (url, o) => {
            reqs.push(String(url))
            return fetchGuard(url, o)
        }

        //預設funDownload: 查詢氣象署
        let r1 = await run(initFolders('./test/_tmp/child/download'))
        let reqsQuery = reqs.splice(0)

        //預設funAdd: 下載氣象署圖檔
        let fds = initFolders('./test/_tmp/child/pic')
        let r2 = await run(fds, { funDownload: funDownloadOf(fds, ...parseData({ data: [getRow(115)] })) })
        let reqsPic = reqs.splice(0)

        let download = { reqsQuery, reqsPic, cancel: r1.res.msgCancel, failed: r2.res.failed, blocked: { ...blocked }, sent: JSON.parse(JSON.stringify(sent)) }

        //外部主機
        let external = [
            await errOf(http.get('http://example.invalid/')),
            await errOf(https.get('https://example.invalid/')),
            await errOf(tls.connect(443, 'example.invalid')),
            await errOf(net.connect({ port: 80, host: '192.0.2.1' })),
        ]
        let numExternal = { blocked: blocked.connect, sent: sent.connect.length }

        //本機
        let local = [
            await errOf(http.get('http://127.0.0.1:1/')),
            await errOf(net.connect(1, 'localhost')),
            await fetchGuard('http://127.0.0.1:1/x').catch((err) => err.message),
            await fetchGuard('http://localhost:1/x').catch((err) => err.message),
        ]

        return { download, external, numExternal, local, sent }
    },

    fresh: async() => {
        let msg = ''
        try {
            let ev = await WDwdataTweq(dayStart, dayEnd)
            await new Promise((resolve) => ev.on('end', resolve))
        }
        catch (err) {
            msg = err.message
        }
        return { msg, numWrite: blocked.write }
    },

    seeded: async() => {
        globalThis.fetch = async(url) => {
            if (String(url).endsWith('/ajaxhandler')) {
                return new Response(JSON.stringify({ data: [getRow(116)] }))
            }
            throw new Error('no picture')
        }
        return scenes.fresh()
    },

}


let r = await scenes[process.argv[2]]()
fs.writeSync(1, JSON.stringify(r))
