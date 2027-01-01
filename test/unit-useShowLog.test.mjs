import './lib/netGuard.mjs'
import fs from 'fs'
import util from 'util'
import _ from 'lodash-es'
import assert from 'assert/strict'
import downloadEqs from '../src/downloadEqs.mjs'
import downloadFile from '../src/downloadFile.mjs'
import downloadPics from '../src/downloadPics.mjs'
import fakeWebServer from './lib/fakeWebServer.mjs'
import { addUndo, restoreAll, cleanRoot, initFolders, readHash, seedCurrent, run, getRow, useCwa, resOf } from './lib/runTools.mjs'


//規格(sgud/rule/rulebook.md第6節R-NET-03、R-NET-04、R-NET-05):
//1. 預設下載流程之console輸出一律依useShowLog: 圖檔下載之函數, 原始布林false不輸出, 其餘視同預設true; 氣象署查詢之函數自己不輸出, 失敗由錯誤事件回報; 任何情形不輸出整份回應或整筆原始紀錄
//2. 非2xx之回應於放棄前取消其本文而不等待取消完成, 沒有本文或取消失敗者忽略, 不改變結果與訊息
//3. 氣象署之回應有data欄而不是陣列者以固定訊息(code為E_RESPONSE)取消本輪, 各資料夾不變; 沒有該欄、null與空陣列為無數據
//不連外部網站: fetch以替身回覆, 圖檔請求轉至本機假伺服器
describe('useShowLog', function() {

    //fdRoot, 本檔測試資料夾
    let fdRoot = './test/_tmp/useShowLog'

    let srvBad = null //一張圖檔回404

    before(async function() {
        srvBad = await fakeWebServer({ pathsMissing: ['/webdata/drawTrace/plotContour/2025/2025115a.png'] })
    })

    afterEach(restoreAll)

    after(async function() {
        await srvBad.close()
        cleanRoot(fdRoot)
    })

    //capture, 收集執行期間console各函數之輸出
    let capture = async(f) => {
        let logs = []
        let names = ['log', 'info', 'warn', 'error', 'debug']
        let oris = names.map((name) => console[name])
        names.forEach((name) => {
            console[name] = (...args) => logs.push(args)
        })
        try {
            let r = await f().then((v) => ({ value: v }), (err) => ({ err }))
            return { ...r, logs }
        }
        finally {
            names.forEach((name, i) => {
                console[name] = oris[i]
            })
        }
    }

    //fakeFetch, 以替身取代fetch, 回覆res()所產生之回應
    let fakeFetch = (res) => {
        let fetchOri = globalThis.fetch
        globalThis.fetch = async() => res()
        addUndo(() => {
            globalThis.fetch = fetchOri
        })
    }

    //fastRetry, 兩次嘗試之間之等待改為1毫秒
    let fastRetry = () => {
        let ori = globalThis.setTimeout
        globalThis.setTimeout = (f, ms, ...args) => ori(f, ms === 1000 ? 1 : ms, ...args)
        addUndo(() => {
            globalThis.setTimeout = ori
        })
    }

    //genRes, 狀態為status之回應, 其本文被取消時呼叫onCancel
    let genRes = (status, onCancel) => {
        return new Response(new ReadableStream({
            pull: (c) => c.enqueue(new Uint8Array(16)),
            cancel: onCancel,
        }, { highWaterMark: 0 }), { status })
    }

    //kpDownload, 各下載函數之呼叫, opt為傳入之設定(不給即省略該引數)
    let fdPic = `${fdRoot}/pic`
    let url = 'http://127.0.0.1:1/a.png'
    let eqPics = { urlPicEqReport: url, urlPicEqIntensity: url, urlPicEqPga: url, urlPicEqPgv: url }
    let kpDownload = {
        downloadFile: (...opt) => downloadFile(url, `${fdPic}/a.png`, ...opt),
        downloadPics: (...opt) => downloadPics(fdPic, eqPics, ...opt),
    }

    it('test useShowLog: 各圖檔下載函數於useShowLog為false時不輸出, 未給與其他值照常輸出, 回傳值或錯誤皆相同', async function() {
        fs.mkdirSync(fdPic, { recursive: true })
        fastRetry()
        let kpFail = {
            status: () => new Response('err', { status: 500 }),
            connection: () => {
                throw new TypeError('fetch failed')
            },
        }
        for (let [nameFail, res] of Object.entries(kpFail)) {
            fakeFetch(res)
            for (let [name, f] of Object.entries(kpDownload)) {
                let outs = []
                for (let opt of [[], [undefined], [null], [{}], [{ useShowLog: true }], [{ useShowLog: 'false' }], [{ useShowLog: false }]]) {
                    let r = await capture(() => f(...opt))
                    outs.push([r.value, _.get(r, 'err.message')])
                    let isOff = _.get(opt, '[0].useShowLog') === false
                    assert.deepEqual([nameFail, name, opt, r.logs.length], [nameFail, name, opt, isOff ? 0 : 3])
                }
                assert.deepEqual(_.uniqWith(outs, _.isEqual).length, 1, '結果不因useShowLog而異')
            }
        }
    })

    it('test useShowLog: 預設函數之氣象署查詢失敗時取消本輪並發1則error事件, 各資料夾不變; 為false者整輪不輸出至console, 為true者只由排程器輸出該錯誤', async function() {
        let kpFail = {
            http: [() => new Response('body-7788', { status: 503 }), 'failed to download data: unexpected http status', { code: 'E_HTTP', httpStatus: 503 }],
            json: [() => new Response('<html>body-7788</html>'), 'failed to download data: response is not valid json', { code: 'E_RESPONSE', httpStatus: 200 }],
            connection: [() => {
                throw new TypeError('fetch failed body-7788')
            }, 'failed to download data: connection failed', { code: 'E_NETWORK' }],
        }
        for (let [nameFail, [res, msg, props]] of Object.entries(kpFail)) {
            for (let useShowLog of [false, true]) {
                let base = `${fdRoot}/eqs-${nameFail}-${useShowLog}`
                let fds = initFolders(base)
                seedCurrent(fds, { id: '114115', ml: '5.1' })
                fs.writeFileSync(`${fds.fdDwAttime}/114115.json`, '{}', 'utf8')
                let before = readHash(base)
                fakeFetch(res)
                let r = await capture(() => run(fds, { useShowLog }))
                restoreAll()
                assert.deepEqual([nameFail, r.value.res], [nameFail, resOf({ msgCancel: 'error at proc-callfun-download' })])
                assert.deepEqual(r.value.evsAll.filter((v) => v.type !== 'info'), [{ type: 'error', event: 'proc-callfun-download', msg, ...props }])
                assert.deepEqual(readHash(base), before)
                //errs, 輸出至console之錯誤物件, 恰為排程器所輸出者
                let errs = _.flatten(r.logs).filter((v) => v instanceof Error).map((err) => ({ msg: err.message, ...err }))
                assert.deepEqual(errs, useShowLog ? [{ msg, ...props }] : [])
                assert.deepEqual(r.logs.length === 0, !useShowLog)
                assert.deepEqual(util.inspect([r.logs, r.value.evsAll], { depth: 9 }).includes('body-7788'), false)
            }
        }
    })

    it('test useShowLog: 預設函數之圖檔下載失敗時, 為false者整輪不輸出至console, 為true者每次嘗試輸出固定訊息, 皆不含原始紀錄', async function() {
        fastRetry()
        let cwa = useCwa(srvBad)
        cwa.rows = [getRow(115, '', 'LOCATION-TEXT')]
        let line = 'can not download file, status[404]'
        for (let [useShowLog, want] of [[false, []], [true, [line, line, line]]]) {
            let fds = initFolders(`${fdRoot}/pics-${useShowLog}`)
            let r = await capture(() => run(fds, { useShowLog }))
            assert.deepEqual(r.value.res.failed.map((v) => v.id), ['114115'])
            assert.deepEqual(r.logs.map((v) => v[0]).filter((v) => String(v).startsWith('can not')), want)
            assert.deepEqual(useShowLog || r.logs.length === 0, true)
            assert.ok(!JSON.stringify(r.logs).includes('LOCATION-TEXT'))
        }
    })

    it('test useShowLog: 非2xx之回應每次皆取消其本文, 取消失敗與沒有本文者不改變結果與訊息, 亦不成為未處理之rejection', async function() {
        fs.mkdirSync(fdPic, { recursive: true })
        fastRetry()
        let rejections = []
        let onRejection = (err) => {
            rejections.push(err.message)
        }
        process.on('unhandledRejection', onRejection)
        addUndo(() => {
            process.off('unhandledRejection', onRejection)
        })
        let num = 0
        let kpRes = {
            //計次於呼叫取消之當下: 取消須於返回或再次嘗試之前發出, 但不等待其完成
            normal: () => genRes(404, async() => {
                num++
                await new Promise((resolve) => setImmediate(resolve))
            }),
            cancelFail: () => genRes(404, () => {
                num++
                throw new Error('mock cancel failure')
            }),
            noBody: () => new Response(null, { status: 404 }),
        }
        for (let [k, res] of Object.entries(kpRes)) {
            fakeFetch(res)
            num = 0
            let r1 = await capture(() => downloadEqs('2025-08-01', '2025-08-31'))
            assert.deepEqual([k, num, r1.err.message, r1.logs], [k, k === 'noBody' ? 0 : 1, 'failed to download data: unexpected http status', []])
            num = 0
            let r2 = await capture(kpDownload.downloadFile)
            assert.deepEqual([k, num, r2.err.message, r2.logs.length], [k, k === 'noBody' ? 0 : 3, 'can not download file, status[404]: ', 3])
        }

        //未處理之rejection於微任務清空後才發出, 故等一次setImmediate
        await new Promise((resolve) => setImmediate(resolve))
        assert.deepEqual(rejections, [])
    })

    it('test useShowLog: 氣象署之回應有data欄而不是陣列時以固定訊息取消本輪, 不清空fdDwAttime, 各資料夾不變', async function() {
        for (let data of ['abc', '', { a: 1 }, 5, true]) {
            fakeFetch(() => new Response(JSON.stringify({ data })))
            let fds = initFolders(`${fdRoot}/data`)
            seedCurrent(fds, { id: '114115', ml: '5.1' })
            fs.writeFileSync(`${fds.fdDwAttime}/114115.json`, '{}', 'utf8')
            let before = readHash(`${fdRoot}/data`)
            let r = await run(fds)
            restoreAll()
            assert.deepEqual([data, r.res], [data, resOf({ msgCancel: 'error at proc-callfun-download' })])
            assert.deepEqual(r.evs[0], { type: 'error', event: 'proc-callfun-download', code: 'E_RESPONSE', msg: 'invalid downloaded data: must be an array' })
            assert.deepEqual(readHash(`${fdRoot}/data`), before)
        }
    })

    it('test useShowLog: 氣象署之回應沒有data欄、為null或空陣列時為無數據', async function() {
        for (let body of [{}, { data: null }, { data: [] }, null, []]) {
            fakeFetch(() => new Response(JSON.stringify(body)))
            let fds = initFolders(`${fdRoot}/noData`)
            let r = await run(fds)
            restoreAll()
            assert.deepEqual([body, r.res], [body, resOf({ msgCancel: 'no data' })])
        }
    })

})
