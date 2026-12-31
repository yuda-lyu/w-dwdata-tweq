import './lib/netGuard.mjs'
import fs from 'fs'
import _ from 'lodash-es'
import assert from 'assert/strict'
import { eq114115, eq114116, eq114116m } from './lib/genEqs.mjs'
import { restoreAll, cleanRoot, mkJunction, mkOutside, isPath, isUnder, mockFail, initFolders, readTree, readHash, seedCurrent, funDownloadOf, run, runCapture, assertFixedErr, resOf, failedOf } from './lib/runTools.mjs'


//規格(sgud/rule/rulebook.md第3節R-FSE-10): 未給funGetCurrent時由w-dwdata-builder讀取fdDwCurrent
//1. 只取第1層名稱以.json結尾之一般檔案, 其他檔案與子資料夾略過而不記錄; 檔首標記去除一個
//2. 讀得到而內容不是JSON、不是一般物件、主鍵值不是非空字串或有限數字、主鍵值與檔名不符者視為沒有該項(本輪下載有該項時以新增重新處理), 每輪以srLog.warn記1筆固定訊息(不帶檔名與內容), 並由change事件(type為warn)送出同一筆
//3. 上列兩者於有差異而全部成功之輪(完全同步)自fdDwCurrent清除
//4. 讀取本身失敗(占用、無權限)或第1層有連結者取消本輪, 訊息固定, 系統錯誤碼設於code; 不得當成沒有該項
//5. srLog.warn之拋錯與reject不影響本輪
describe('current', function() {

    //fdRoot, 本檔測試資料夾
    let fdRoot = './test/_tmp/current'

    let idA = eq114115.id
    let idB = eq114116.id

    afterEach(restoreAll)

    after(function() {
        cleanRoot(fdRoot)
    })

    //warnInvalid, 有num個無效數據檔時之紀錄
    let warnInvalid = (num) => {
        return { event: 'read-data-from-current', num, msg: 'some data files in fdDwCurrent are not valid, their items are treated as missing' }
    }

    //runLog, 執行一輪(逐項處理函數只記錄呼叫, 其中idsFail所列者拋錯), 另回傳warns為read-data-from-current之紀錄, calls為所呼叫之處理函數
    let runLog = async(fds, eqs, opt = {}, idsFail = []) => {
        let calls = []
        let warns = []
        let f = (mode) => async(v) => {
            calls.push(`${mode}:${v.id}`)
            if (idsFail.includes(v.id)) {
                throw new Error('mock item failure')
            }
        }
        let r = await run(fds, {
            funDownload: funDownloadOf(fds, ...eqs),
            funAdd: f('add'),
            funModify: f('modify'),
            funRemove: f('remove'),
            srLog: {
                warn: (o) => {
                    if (o.event === 'read-data-from-current') {
                        warns.push(o)
                    }
                },
            },
            ...opt,
        })
        //change事件與srLog.warn之內容相同
        let warnsEv = r.evsAll.filter((v) => v.event === 'read-data-from-current')
        if (!Object.hasOwn(opt, 'srLog')) {
            assert.deepEqual(warnsEv, warns.map((v) => ({ type: 'warn', ...v })))
        }
        return { ...r, calls: calls.sort(), warns, warnsEv }
    }

    //write, 於fdDwCurrent內寫入一檔
    let write = (fds, fn, s) => {
        fs.writeFileSync(`${fds.fdDwCurrent}/${fn}`, s, 'utf8')
    }

    it('test current: 名稱不以.json結尾之檔案與子資料夾略過而不記錄, 前次數據照常比對, 沒有差異之輪留著, 全部成功之輪清除', async function() {
        let fds = initFolders(`${fdRoot}/others`)
        seedCurrent(fds, eq114115)
        write(fds, `${idA}.json.k3x9.tmp`, '{"id":"1141')
        write(fds, '0.tmp', 'x') //排序在數據檔之前
        write(fds, 'desktop.ini', '[.ShellClassInfo]')
        write(fds, 'note.JSON.bak', 'x')
        fs.mkdirSync(`${fds.fdDwCurrent}/sub.json`)
        write(fds, `sub.json/${idB}.json`, JSON.stringify(eq114116))
        let before = readHash(fds.fdDwCurrent)

        let r1 = await runLog(fds, [eq114115])
        assert.deepEqual(r1.res, resOf({ msgCancel: 'no difference', same: 1 }))
        assert.deepEqual([r1.calls, r1.warns], [[], []])
        assert.deepEqual(readHash(fds.fdDwCurrent), before)

        let r2 = await runLog(fds, [eq114115, eq114116])
        assert.deepEqual(r2.res, resOf({ add: [idB], same: 1 }))
        assert.deepEqual([r2.calls, r2.warns, r2.evs], [[`add:${idB}`], [], []])
        assert.deepEqual(readTree(fds.fdDwCurrent), [`${idA}.json`, `${idB}.json`])
    })

    //kpInvalid, 無效數據檔之各種內容(檔名皆為<idA>.json)
    let kpInvalid = {
        '空檔': '',
        '截斷': JSON.stringify(eq114115).slice(0, 40),
        '兩個檔首標記': `\ufeff\ufeff${JSON.stringify(eq114115)}`,
        'null': 'null',
        '陣列': JSON.stringify([eq114115]),
        '字串': JSON.stringify(idA),
        '沒有主鍵值': JSON.stringify({ ml: '5.1' }),
        '主鍵值為null': JSON.stringify({ id: null }),
        '主鍵值為物件': JSON.stringify({ id: { a: 1 } }),
        '主鍵值為陣列': JSON.stringify({ id: [idA] }),
        '主鍵值為他項': JSON.stringify({ ...eq114115, id: idB }),
        '主鍵值多一空白': JSON.stringify({ ...eq114115, id: `${idA} ` }),
    }
    _.each(_.keys(kpInvalid), (name, i) => {
        it(`test current: 數據檔內容無效(${name})時視為沒有該項, 以新增重新處理並記1筆, 全部成功後下輪無差異`, async function() {
            let fds = initFolders(`${fdRoot}/invalid-${i}`)
            seedCurrent(fds, eq114116)
            write(fds, `${idA}.json`, kpInvalid[name])

            let r1 = await runLog(fds, [eq114115, eq114116])
            assert.deepEqual(r1.res, resOf({ add: [idA], same: 1 }))
            assert.deepEqual(r1.warns, [warnInvalid(1)])
            assert.deepEqual(r1.current, { [idA]: eq114115.ml, [idB]: eq114116.ml })

            let r2 = await runLog(fds, [eq114115, eq114116])
            assert.deepEqual(r2.res, resOf({ msgCancel: 'no difference', same: 2 }))
            assert.deepEqual(r2.warns, [])
        })
    })

    it('test current: 檔名與主鍵值僅大小寫不同者為無效; 無效之檔有多個時合記1筆; 本輪下載無該項者不判為刪除', async function() {
        let fds = initFolders(`${fdRoot}/many`)
        seedCurrent(fds, eq114116)
        write(fds, 'abc.json', JSON.stringify({ id: 'ABC' }))
        write(fds, 'broken.json', '{')
        let r = await runLog(fds, [eq114116m])
        assert.deepEqual(r.res, resOf({ modify: [idB] }))
        assert.deepEqual([r.calls, r.warns], [[`modify:${idB}`], [warnInvalid(2)]])
        assert.deepEqual(readTree(fds.fdDwCurrent), [`${idB}.json`])
    })

    it('test current: 有項目失敗之輪不完全同步, 無效之檔留著且下輪再記1筆', async function() {
        let fds = initFolders(`${fdRoot}/partial`)
        write(fds, 'broken.json', '{')
        for (let i = 0; i < 2; i++) {
            let r = await runLog(fds, [eq114115], {}, [idA])
            assert.deepEqual(r.res, resOf({ failed: failedOf('add', idA) }))
            assert.deepEqual(r.warns, [warnInvalid(1)])
            assert.deepEqual(readTree(fds.fdDwCurrent), ['broken.json'])
        }
    })

    it('test current: 檔首有標記之數據檔、主鍵值為數字之數據檔照常讀取', async function() {
        let fds = initFolders(`${fdRoot}/bom`)
        let eqNum = { id: 5, ml: '5.5' }
        write(fds, `${idA}.json`, `\ufeff${JSON.stringify(eq114115)}`)
        write(fds, '5.json', JSON.stringify(eqNum))
        let r = await runLog(fds, [eq114115, eqNum])
        assert.deepEqual(r.res, resOf({ msgCancel: 'no difference', same: 2 }))
        assert.deepEqual(r.warns, [])
    })

    it('test current: 主鍵不是id時, 檔名與所指定之主鍵比對', async function() {
        let fds = initFolders(`${fdRoot}/keyTag`)
        let eq = { id: 'x', tag: 't1', ml: '5.5' }
        write(fds, 't1.json', JSON.stringify(eq))
        write(fds, 'x.json', JSON.stringify(eq))
        let r = await runLog(fds, [], { keyId: 'tag', funDownload: async() => [eq] })
        assert.deepEqual(r.res, resOf({ msgCancel: 'no difference', same: 1 }))
        assert.deepEqual(r.warns, [warnInvalid(1)])
    })

    //evsCancel, 取得前次數據失敗而取消本輪時預期之紀錄
    let evsCancel = (msg, code) => {
        return [
            { type: 'error', event: 'proc-callfun-getCurrent', ...(code === undefined ? {} : { code }), msg },
            { type: 'info', event: 'cancel-stage-main', msg: 'error at proc-callfun-getCurrent' },
            { type: 'info', event: 'cancel-stage-beforeEnd', msg: 'error at proc-callfun-getCurrent' },
        ]
    }

    //initFail, 前次數據為A與B, 本次下載為變更後之B(A判刪除), 供驗取消時不處理任何項
    let initFail = (tag) => {
        let fds = initFolders(`${fdRoot}/${tag}`)
        seedCurrent(fds, eq114115, eq114116)
        return fds
    }

    //assertCancel, 本輪取消, 不呼叫處理函數, fdDwCurrent不變
    let assertCancel = (fds, r, before, msg, code) => {
        assert.deepEqual(r.res, resOf({ msgCancel: 'error at proc-callfun-getCurrent' }))
        assert.deepEqual(r.evs, evsCancel(msg, code))
        assert.deepEqual([r.calls, r.warns], [[], []])
        assert.deepEqual(readHash(fds.fdDwCurrent), before)
    }

    it('test current: 數據檔讀取遭拒(占用)時取消本輪而不當成沒有該項, 訊息固定並帶code, 排除後照常', async function() {
        let fds = initFail('readFail')
        let before = readHash(fds.fdDwCurrent)
        let m = mockFail('readFileSync', `${fds.fdDwCurrent}/${idA}.json`, 'EBUSY')
        let r1 = await runLog(fds, [eq114116m])
        assert.ok(m.hit() >= 1, '替身須實際被呼叫')
        m.restore()
        assertCancel(fds, r1, before, 'failed to read fdDwCurrent', 'EBUSY')

        let r2 = await runLog(fds, [eq114116m])
        assert.deepEqual(r2.res, resOf({ modify: [idB], remove: [idA] }))
    })

    it('test current: 讀取遭拒之錯誤物件不帶路徑、主鍵值與原訊息', async function() {
        let fds = initFail('readErr')
        mockFail('readFileSync', `${fds.fdDwCurrent}/${idA}.json`, 'EACCES')
        let r = await runCapture(fds, { funDownload: funDownloadOf(fds, eq114116m) })
        assertFixedErr(r.errs, 'failed to read fdDwCurrent', 'EACCES', idA)
    })

    it('test current: 列舉fdDwCurrent遭拒時取消本輪, 訊息固定並帶code', async function() {
        let fds = initFail('listFail')
        let before = readHash(fds.fdDwCurrent)
        let m = mockFail('readdirSync', fds.fdDwCurrent, 'EACCES', 1) //只拒第1次, 結束後之讀取屬測試本身
        let r = await runLog(fds, [eq114116m])
        assert.deepEqual(m.hit(), 1, '替身須實際被呼叫')
        assertCancel(fds, r, before, 'failed to list fdDwCurrent', 'EACCES')
    })

    it('test current: 取狀態逐次遭拒時, 不是取消本輪(訊息固定並帶code)即是結果正確, 前次之項不因此判為沒有', async function() {
        let numHit = 0
        let msgs = []
        for (let i = 1; i <= 40; i++) {
            let fds = initFail(`scan/${i}`)
            let n = 0
            let isRead = (p) => isPath(p, fds.fdDwCurrent) || isUnder(p, fds.fdDwCurrent)
            let armed = false
            let m = mockFail('lstatSync', (p) => armed && isRead(p) && ++n === i, 'EACCES', 1)
            let r = await runLog(fds, [], {
                funDownload: async() => {
                    let eqs = await funDownloadOf(fds, eq114115, eq114116)()
                    armed = true //自此起為讀取前次數據
                    return eqs
                },
            })
            let hit = m.hit()
            m.restore()
            if (hit === 0) {
                break
            }
            numHit++
            assert.deepEqual([i, r.calls, r.warns], [i, [], []])
            assert.ok(['error at proc-callfun-getCurrent', 'no difference'].includes(r.res.msgCancel), `${i}: ${r.res.msgCancel}`)
            _.each(_.filter(r.evs, { type: 'error' }), (v) => {
                assert.deepEqual([i, v.code], [i, 'EACCES'])
                msgs.push(v.msg)
            })
        }
        assert.ok(numHit >= 2, '至少2次取狀態遭拒須實際發生')
        assert.deepEqual(_.difference(msgs, ['failed to list fdDwCurrent', 'failed to read fdDwCurrent']), [])
        assert.ok(msgs.includes('failed to read fdDwCurrent'), '取數據檔之狀態遭拒須實際發生')
    })

    it('test current: 第1層有連結時取消本輪, 訊息固定, 不呼叫處理函數, 連結與其目標不變; 移除後照常', async function() {
        for (let fn of ['alias', `${eq114115.id}9.json`]) {
            let fds = initFail(`link/${fn}`)
            let fdOut = mkOutside(`${fdRoot}/link/outside-${fn}`)
            mkJunction(fdOut, `${fds.fdDwCurrent}/${fn}`)
            let before = readHash(fds.fdDwCurrent)
            let r1 = await runLog(fds, [eq114116m])
            assertCancel(fds, r1, before, 'invalid fdDwCurrent: must not contain a symbolic link or junction')
            assert.deepEqual(readTree(fdOut), ['keep.txt'])

            restoreAll()
            let r2 = await runLog(fds, [eq114116m])
            assert.deepEqual(r2.res, resOf({ modify: [idB], remove: [idA] }))
        }
    })

    //kpWarn, srLog.warn之各種失效
    let kpWarn = {
        '同步拋錯': () => {
            throw new Error('mock srLog failure')
        },
        '回傳之Promise被reject': async() => {
            throw new Error('mock srLog failure')
        },
        '回傳之thenable被reject': () => {
            return { then: (resolve, reject) => reject(new Error('mock srLog failure')) }
        },
    }
    _.each(_.keys(kpWarn), (name, i) => {
        it(`test current: srLog.warn${name}時不影響本輪, 只於useShowLog為true時以固定訊息輸出`, async function() {
            let rejections = []
            let onRejection = (err) => rejections.push(err)
            process.on('unhandledRejection', onRejection)
            let consoleLogOri = console.log
            try {
                for (let useShowLog of [false, true]) {
                    let fds = initFolders(`${fdRoot}/warn-${i}-${useShowLog}`)
                    write(fds, 'broken.json', '{')
                    let logs = []
                    console.log = (...args) => logs.push(args)
                    let r = await runLog(fds, [eq114115], { useShowLog, srLog: { warn: kpWarn[name] } })
                    await new Promise((resolve) => setTimeout(resolve, 20)) //未處理之rejection於下一輪事件迴圈才回報
                    console.log = consoleLogOri
                    assert.deepEqual(r.res, resOf({ add: [idA] }))
                    assert.deepEqual(r.warnsEv, [{ type: 'warn', ...warnInvalid(1) }])
                    assert.deepEqual(logs, useShowLog ? [['srLog.warn failed']] : [])
                }
                assert.deepEqual(rejections, [])
            }
            finally {
                console.log = consoleLogOri
                process.off('unhandledRejection', onRejection)
            }
        })
    })

    it('test current: 未提供srLog或其warn不是函數時, 有無效之檔仍照常處理', async function() {
        for (let [i, srLog] of [undefined, null, {}, { warn: 'x' }].entries()) {
            let fds = initFolders(`${fdRoot}/noWarn-${i}`)
            write(fds, 'broken.json', '{')
            let r = await runLog(fds, [eq114115], { srLog })
            assert.deepEqual([i, r.res], [i, resOf({ add: [idA] })])
            assert.deepEqual([i, r.warnsEv], [i, [{ type: 'warn', ...warnInvalid(1) }]])
        }
    })

})
