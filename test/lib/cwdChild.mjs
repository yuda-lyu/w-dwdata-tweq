import './netGuard.mjs'
/**
 * 子行程: 於甲夾呼叫後立即切換工作目錄到乙夾, 待該輪結束後於stdout輸出{ result, errors }之JSON
 * 供unit-cwd執行: 工作目錄為整個行程共用, 不於測試行程內切換; 各處理函數皆為預設, 氣象署查詢為替身, 圖檔取自本機假伺服器
 *
 * 引數1為甲夾, 引數2為乙夾, 引數3為opt之JSON, 引數4為氣象署端回應各筆之[地震編號, 規模]之JSON
 */
import fs from 'fs'
import WDwdataTweq from '../../src/WDwdataTweq.mjs'
import fakeWebServer from './fakeWebServer.mjs'
import { getRow, useCwa } from './runTools.mjs'


let [, , fdA, fdB, optJson, rowsJson] = process.argv

let srv = await fakeWebServer()
useCwa(srv).rows = JSON.parse(rowsJson).map(([number, ml]) => getRow(number, ml))

process.chdir(fdA)
let pm = WDwdataTweq('2025-08-21', '2025-08-31', { ...JSON.parse(optJson), useShowLog: false })
process.chdir(fdB) //呼叫後立即切換, 先於套件之任何等待

let errors = []
let ev = await pm
ev.on('error', (msg) => {
    errors.push(msg)
})
let result = await new Promise((resolve) => {
    ev.on('end', resolve)
})
await srv.close()
fs.writeSync(1, JSON.stringify({ result, errors }))
