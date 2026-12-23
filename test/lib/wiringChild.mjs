import './netGuard.mjs'
/**
 * 子行程: 以記錄用替身取代下游函數, 於stdout輸出JSON供比對本套件交給下游之值(下游另有自己之預設與正規化, 只看最終結果分不出本套件給了什麼)
 *
 * 引數1為情境名, 引數2為情境之測試資料夾:
 * builder: 以w-dwdata-builder之替身(只記錄opt, 不建立資料夾不偵測)執行WDwdataTweq, 逐一輸出各組選項所交之值與呼叫當下已存在之資料夾
 * retry:   以wsemi之pmRetry之替身(只記錄opt, 不執行)執行downloadFile, 輸出所交之值
 */
import fs from 'fs'
import { registerHooks } from 'module'
import { dayStart, dayEnd, keysFolder } from './runTools.mjs'


//stubs, 被取代之模組與替身之原始碼
let stubs = {
    'w-dwdata-builder/src/WDwdataBuilder.mjs': `export default async(opt) => globalThis.wiring(opt)`,
    'wsemi/src/pmRetry.mjs': `export default async(fun, opt) => globalThis.wiring(opt)`,
}
registerHooks({
    resolve(specifier, context, next) {
        //另加查詢字串使替身不沿用已載入之原模組(runTools.mjs已載入src)
        if (stubs[specifier] !== undefined && String(context.parentURL).includes('?wiring')) {
            return { url: `wiring:${specifier}`, format: 'module', shortCircuit: true }
        }
        let r = next(specifier, context)
        if (String(context.parentURL).includes('?wiring') && specifier.startsWith('.')) {
            return { ...r, url: `${r.url}?wiring` }
        }
        return r
    },
    load(url, context, next) {
        if (url.startsWith('wiring:')) {
            return { format: 'module', source: stubs[url.slice('wiring:'.length)], shortCircuit: true }
        }
        return next(url, context)
    },
})


let base = process.argv[3]


let scenes = {

    builder: async() => {
        let { default: WDwdataTweq } = await import('../../src/WDwdataTweq.mjs?wiring')
        let rs = []
        for (let o of [{}, { timeToleranceRemove: null, useShowLog: 'x' }, { timeToleranceRemove: '3600000', useShowLog: false }]) {
            let fd = `${base}/v${rs.length}`
            let fds = Object.fromEntries(keysFolder.map((k) => [k, `${fd}/${k}`]))
            globalThis.wiring = (opt) => {
                rs.push({ timeToleranceRemove: opt.timeToleranceRemove, useShowLog: opt.useShowLog, folders: fs.readdirSync(fd).sort() })
            }
            await WDwdataTweq(dayStart, dayEnd, { ...fds, ...o })
        }
        return rs
    },

    retry: async() => {
        let { default: downloadFile } = await import('../../src/downloadFile.mjs?wiring')
        let r = null
        globalThis.wiring = (opt) => {
            r = opt
        }
        await downloadFile('http://127.0.0.1:1/a.png', `${base}/a.png`)
        return r
    },

}


let r = await scenes[process.argv[2]]()
fs.writeSync(1, JSON.stringify(r))
