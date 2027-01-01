import './lib/netGuard.mjs'
import fs from 'fs'
import _ from 'lodash-es'
import assert from 'assert'
import { mock } from 'node:test'
import WDwdataTweq from '../src/WDwdataTweq.mjs'
import { dayStart, dayEnd, keysFolder, addUndo, restoreAll, cleanRoot, initFolders, seedCurrent, seedResult, funDownloadOf, run, readHash, runWiring } from './lib/runTools.mjs'
import genEq, { eq114115, eq114116 } from './lib/genEqs.mjs'


//規格(sgud/rule/rulebook.md第6節R-OPT-01～03):
//1. opt未給與null視為全部未給, 非一般物件即拒'invalid opt: must be a readable object'; 只讀自有屬性, 每鍵讀一次
//2. timeToleranceRemove、keyId、七個資料夾與五個處理函數給了而無效即reject 'invalid opt.<鍵>: must be <種類>', 未給(undefined與null)取預設
//3. useShowLog無效取預設true
//4. 次序: 必須參數→全部選項→資料夾重疊→建立資料夾; 任一檢測不過不建立任何資料夾, 不呼叫任何處理函數, 不送出任何請求
//不連外部網站: funDownload一律自訂或以fetch替身攔截
describe('options', function() {

    //fdRoot, 本檔測試資料夾
    let fdRoot = './test/_tmp/options'

    let msgOpt = 'invalid opt: must be a readable object'
    let msgOverlap = 'invalid working folders: they must not be the same or contain one another'
    let msgKey = (k, desc) => `invalid opt.${k}: must be ${desc}`

    let kpDefault = {
        fdTagRemove: './_tagRemove',
        fdDwAttime: './_dwAttime',
        fdDwCurrent: './_dwCurrent',
        fdResult: './_result',
        fdResultTemp: './_resultTemp',
        fdTaskCpActualSrc: './_taskCpActualSrc',
        fdTaskCpSrc: './_taskCpSrc',
    }

    let funKeys = ['funDownload', 'funGetCurrent', 'funAdd', 'funModify', 'funRemove']

    //numFetch, 本檔fetch替身被呼叫次數
    let numFetch = 0

    beforeEach(function() {
        numFetch = 0
        let fetchOri = globalThis.fetch
        globalThis.fetch = async() => {
            numFetch++
            throw new Error('unexpected external request in test')
        }
        addUndo(() => {
            globalThis.fetch = fetchOri
        })
    })

    afterEach(restoreAll)

    after(function() {
        cleanRoot(fdRoot)
    })

    //getFds, 於base內之各工作資料夾路徑(不建立)
    let getFds = (base) => {
        return _.fromPairs(_.map(keysFolder, (k) => [k, `${base}/${k}`]))
    }

    //call, 呼叫建構函數, 回傳拒絕訊息(未拒絕者等本輪結束後回傳null)
    let call = async(opt) => {
        let ev = null
        try {
            ev = await WDwdataTweq(dayStart, dayEnd, opt)
        }
        catch (err) {
            return err.message
        }
        await new Promise((resolve) => ev.on('end', resolve))
        return null
    }

    //base, 一組有效之選項: 工作資料夾全部不存在, funDownload回空清單
    let baseOpt = (tag, extra = {}) => {
        let base = `${fdRoot}/${tag}`
        fs.rmSync(base, { recursive: true, force: true })
        return { base, opt: { ...getFds(base), useShowLog: false, funDownload: async() => [], ...extra } }
    }

    //rejectsAll, 各值皆以msg拒絕且不建立任何資料夾、不呼叫任何處理函數
    let rejectsAll = async(tag, key, values, msg) => {
        let n = 0
        for (let v of values) {
            n++
            let numCalls = 0
            let funDownload = async() => {
                numCalls++
                return []
            }
            let { base, opt } = baseOpt(`${tag}/v${n}`, { funDownload })
            opt[key] = v
            let r = await call(opt)
            assert.strict.deepEqual([key, n, r, fs.existsSync(base), numCalls], [key, n, msg, false, 0])
        }
        assert.strict.deepEqual(numFetch, 0)
    }

    describe('opt本身', function() {

        it('test options: opt未給與null視為全部未給(以預設資料夾名稱執行), 非一般物件即拒且不建立任何資料夾', async function() {
            let cwd = process.cwd()
            let fdCwd = `${fdRoot}/cwd`
            fs.rmSync(fdCwd, { recursive: true, force: true })
            fs.mkdirSync(fdCwd, { recursive: true })
            //預設資料夾相對於行程之工作目錄, 故切至測試資料夾後呼叫; fetch替身使預設funDownload之查詢失敗(回null即取消本輪)
            let consoleLogOri = console.log
            console.log = () => {}
            addUndo(() => {
                console.log = consoleLogOri
                process.chdir(cwd)
            })
            process.chdir(fdCwd)

            let r = []
            for (let v of [undefined, null]) {
                r.push(await call(v))
            }
            assert.strict.deepEqual(r, [null, null])
            assert.strict.deepEqual(fs.readdirSync('.').sort(), _.map(_.omit(kpDefault, 'fdTagRemove'), (v) => v.slice(2)).sort())
            _.each(fs.readdirSync('.'), (name) => {
                fs.rmSync(name, { recursive: true, force: true })
            })

            let rs = []
            for (let v of [[], ['a'], 'x', 1, true, () => {}, new Map(), new Date(), Symbol('s')]) {
                rs.push(await call(v))
            }
            assert.strict.deepEqual(rs, rs.map(() => msgOpt))
            assert.strict.deepEqual(fs.readdirSync('.'), [])
        })

        it('test options: 不可讀取之opt(撤銷之Proxy)即拒且不建立任何資料夾', async function() {
            let { proxy, revoke } = Proxy.revocable({}, {})
            revoke()
            let msg = await call(proxy)
            assert.strict.deepEqual(msg, msgOpt)
        })

        it('test options: 原型不為Object.prototype或null之opt即拒, 不採用原型鏈上之值', async function() {
            for (let proto of [{ timeToleranceRemove: -1 }, { fdResult: './x' }, {}, Array.prototype]) {
                let { base, opt } = baseOpt('protoObj')
                let o = Object.assign(Object.create(proto), opt)
                assert.strict.deepEqual([await call(o), fs.existsSync(base)], [msgOpt, false])
            }
            //原型為null者視為一般物件
            let { base, opt } = baseOpt('protoNull')
            let o = Object.assign(Object.create(null), opt)
            assert.strict.deepEqual([await call(o), fs.existsSync(base)], [null, true])
        })

        it('test options: 一般物件自Object.prototype繼承之值不採用(只讀自有屬性)', async function() {
            let fdProto = `${fdRoot}/protoFolder`
            fs.rmSync(fdProto, { recursive: true, force: true })
            fs.mkdirSync(fdProto, { recursive: true })
            let cwd = process.cwd()
            let keys = { fdResult: './inheritedResult', timeToleranceRemove: -1, keyId: '', funRemove: 'x' }
            addUndo(() => {
                _.each(keys, (v, k) => {
                    delete Object.prototype[k]
                })
                process.chdir(cwd)
            })
            process.chdir(fdProto)
            _.each(keys, (v, k) => {
                //模擬原型污染, 結束後刪除
                // eslint-disable-next-line no-extend-native
                Object.defineProperty(Object.prototype, k, { value: v, configurable: true, writable: true })
            })
            let r = await call({ useShowLog: false, funDownload: async() => [] })
            _.each(keys, (v, k) => {
                delete Object.prototype[k]
            })
            assert.strict.deepEqual(r, null)
            assert.strict.deepEqual([fs.existsSync('./inheritedResult'), fs.existsSync(kpDefault.fdResult)], [false, true])
        })

        it('test options: 每鍵只讀一次, 以存取器提供之值以第一次讀得者為準', async function() {
            let { opt } = baseOpt('once')
            let reads = {}
            let o = {}
            _.each(opt, (v, k) => {
                Object.defineProperty(o, k, {
                    enumerable: true,
                    get: () => {
                        reads[k] = (reads[k] || 0) + 1
                        return v
                    },
                })
            })
            Object.defineProperty(o, 'timeToleranceRemove', {
                enumerable: true,
                get: () => {
                    reads.timeToleranceRemove = (reads.timeToleranceRemove || 0) + 1
                    return reads.timeToleranceRemove === 1 ? 0 : -1
                },
            })
            let keys = Object.keys(o) //不觸發存取器
            assert.strict.deepEqual(await call(o), null)
            assert.strict.deepEqual(reads, _.fromPairs(_.map(keys, (k) => [k, 1])))
        })

    })

    describe('timeToleranceRemove', function() {

        let desc = 'a non-negative integer'

        it('test options: 給了而非非負整數(含數字以外之字串、十六進位、小數、負數)即拒, 不靜默關閉防抖', async function() {
            let values = ['1h', '', ' ', -1, 1.5, 3600000.5, '-1', '1.5', '0x10', NaN, Infinity, -Infinity, true, false, [], [1], {}, () => {}, Symbol('s')]
            await rejectsAll('tolBad', 'timeToleranceRemove', values, msgKey('timeToleranceRemove', desc))
        })

        //effective, 以指定之timeToleranceRemove跑一輪: 前次數據eqA本次消失(另有eqB), 回傳fdTagRemove內之刪除tag(防抖啟用時新增tag以待容許時長, 不啟用時不建tag)
        //防抖只延後移除觸發任務紀錄(R-OPT-04): 不論有無啟用, 偵測到缺漏之當輪即呼叫funRemove而刪除結果
        let effective = async(tag, v) => {
            let fds = initFolders(`${fdRoot}/${tag}`)
            let eqA = genEq('http://127.0.0.1:1', eq114115)
            let eqB = genEq('http://127.0.0.1:1', eq114116)
            seedCurrent(fds, eqA)
            seedResult(fds, eqA.id)
            let r = await run(fds, { funDownload: funDownloadOf(fds, eqB), funAdd: async() => {}, timeToleranceRemove: v })
            assert.strict.deepEqual(r.res.success.remove, [eqA.id])
            assert.strict.deepEqual(fs.existsSync(`${fds.fdResult}/${eqA.id}`), false)
            return fs.readdirSync(fds.fdTagRemove)
        }

        it('test options: 有效值照收: 0與未給、null代表不使用防抖; 正整數與其數字字串代表啟用(新增刪除tag)', async function() {
            let id = genEq('http://127.0.0.1:1', eq114115).id
            let rs = []
            let n = 0
            for (let v of [undefined, null, 0, '0', 3600000, '3600000', ' 3600000 ']) {
                n++
                rs.push([String(v), await effective(`tolOk/v${n}`, v)])
            }
            assert.strict.deepEqual(rs, [
                ['undefined', []],
                ['null', []],
                ['0', []],
                ['0', []],
                ['3600000', [id]],
                ['3600000', [id]],
                [' 3600000 ', [id]],
            ])
        })

    })

    describe('keyId', function() {

        let desc = 'a non-empty string'

        it('test options: 給了而非非空白字串即拒, 不改用預設主鍵', async function() {
            let values = ['', ' ', '\t\n', 123, 0, true, false, [], ['id'], {}, () => {}, Symbol('s')]
            await rejectsAll('keyBad', 'keyId', values, msgKey('keyId', desc))
        })

        it('test options: 未給與null以id為主鍵, 有效字串照用', async function() {
            let rs = []
            let n = 0
            for (let v of [undefined, null, 'id', 'tag']) {
                n++
                let fds = initFolders(`${fdRoot}/keyOk/v${n}`)
                let eq = { ...genEq('http://127.0.0.1:1', eq114115), tag: 'T-1' }
                let r = await run(fds, {
                    keyId: v,
                    funDownload: funDownloadOf(fds, eq),
                    funAdd: async() => {},
                })
                rs.push(r.res.success.add)
            }
            let id = genEq('http://127.0.0.1:1', eq114115).id
            assert.strict.deepEqual(rs, [[id], [id], [id], ['T-1']])
        })

    })

    describe('資料夾選項', function() {

        let descAll = 'a non-empty string'

        it('test options: 七個資料夾給了而非非空白字串即拒, 不改用預設或在工作目錄建立', async function() {
            for (let k of keysFolder) {
                let values = ['', 123, 0, true, false, [], ['./x'], {}, () => {}, Symbol('s')]
                await rejectsAll(`fdBad/${k}`, k, values, msgKey(k, descAll))
                await rejectsAll(`fdBlank/${k}`, k, [' ', '\t', '\r\n'], msgKey(k, 'a non-blank string'))
            }
        })

        it('test options: 七個資料夾含NUL字元即拒', async function() {
            for (let k of keysFolder) {
                await rejectsAll(`fdNul/${k}`, k, ['./a\0b'], `invalid opt.${k}: must not contain a NUL character`)
            }
        })

        //名稱不能建立者(wsemi之winName, 只於Windows判定)於入口拒絕, 先於建立任何資料夾(R-OPT-02)
        let descName = 'must not contain a name that is reserved on Windows or ends with a dot or space'
        let descChar = 'must not contain a name with control characters or <>:"|?*'
        _.each([
            ['結尾為點', './a.', descName],
            ['結尾為空白', './a ', descName],
            ['為保留裝置名', './con', descName],
            ['之上層為保留裝置名', './nul/a', descName],
            ['含不允許之字元', './a<b', descChar],
            ['含冒號', './a:b', descChar],
            ['之上層含不允許之字元', './a?b/c', 'must not contain a parent folder name with control characters or <>:"|?*'],
        ], ([name, v, desc], i) => {
            it(`test options: 七個資料夾之名稱${name}時於Windows上即拒, 不建立任何資料夾`, async function() {
                if (process.platform !== 'win32') {
                    this.skip() //其他平台為合法名稱
                }
                for (let k of keysFolder) {
                    await rejectsAll(`fdName${i}/${k}`, k, [v], `invalid opt.${k}: ${desc}`)
                }
            })
        })

        it('test options: 尾端分隔之有效路徑照收, 未給與null取預設資料夾名稱', async function() {
            let { base, opt } = baseOpt('fdTrailing')
            for (let k of keysFolder) {
                opt[k] = `${opt[k]}/`
            }
            assert.strict.deepEqual(await call(opt), null)
            assert.strict.deepEqual(fs.readdirSync(base).sort(), _.without(keysFolder, 'fdTagRemove').sort())

            let cwd = process.cwd()
            let fdCwd = `${fdRoot}/fdDefault`
            fs.rmSync(fdCwd, { recursive: true, force: true })
            fs.mkdirSync(fdCwd, { recursive: true })
            addUndo(() => {
                process.chdir(cwd)
            })
            process.chdir(fdCwd)
            for (let v of [undefined, null]) {
                let o = { useShowLog: false, funDownload: async() => [] }
                for (let k of keysFolder) {
                    o[k] = v
                }
                assert.strict.deepEqual(await call(o), null)
                assert.strict.deepEqual(fs.readdirSync('.').sort(), _.map(_.omit(kpDefault, 'fdTagRemove'), (p) => p.slice(2)).sort())
            }
        })

    })

    describe('處理函數', function() {

        let desc = 'a function'

        //valuesBad, 拼錯或忘記匯出而得到之非函數值
        let valuesBad = ['', 'funAdd', 0, 1, true, false, [], {}, { call: () => {} }, Symbol('s')]

        it('test options: 五個處理函數給了而非函數即拒, 不改跑預設函數(不清空、不刪除、不連網)', async function() {
            for (let k of funKeys) {
                let n = 0
                for (let v of valuesBad) {
                    n++
                    let base = `${fdRoot}/funBad/${k}/v${n}`
                    let fds = initFolders(base)
                    fs.writeFileSync(`${fds.fdDwAttime}/keep.txt`, 'keep', 'utf8')
                    seedResult(fds, 'zzz')
                    fs.writeFileSync(`${fds.fdDwCurrent}/zzz.json`, JSON.stringify({ id: 'zzz', ml: 1 }), 'utf8')
                    let before = readHash(base)
                    let opt = { ...fds, useShowLog: false, funDownload: async() => [], [k]: v }
                    let r = await call(opt)
                    assert.strict.deepEqual([k, n, r, readHash(base)], [k, n, msgKey(k, desc), before])
                }
            }
            assert.strict.deepEqual(numFetch, 0)
        })

        it('test options: 未給與null用預設函數, 給函數即用該函數', async function() {
            //預設funRemove會刪除fdResult內之資料夾, 自訂funRemove只記錄
            let rs = []
            let n = 0
            for (let v of [undefined, null, 'custom']) {
                n++
                let fds = initFolders(`${fdRoot}/funOk/v${n}`)
                let eqA = genEq('http://127.0.0.1:1', eq114115)
                let eqB = genEq('http://127.0.0.1:1', eq114116)
                seedCurrent(fds, eqA)
                seedResult(fds, eqA.id)
                let calls = []
                let funRemove = v
                if (v === 'custom') {
                    funRemove = async(x) => {
                        calls.push(x.id)
                    }
                }
                let r = await run(fds, { funDownload: funDownloadOf(fds, eqB), funAdd: async() => {}, funRemove })
                rs.push({ remove: r.res.success.remove, result: fs.readdirSync(fds.fdResult), calls })
            }
            let id = genEq('http://127.0.0.1:1', eq114115).id
            assert.strict.deepEqual(rs, [
                { remove: [id], result: [], calls: [] },
                { remove: [id], result: [], calls: [] },
                { remove: [id], result: [id], calls: [id] },
            ])
        })

    })

    describe('useShowLog', function() {

        //logs, 以指定之useShowLog執行一輪, 回傳排程器之console.log輸出筆數是否大於0
        let logs = async(tag, v) => {
            let { opt } = baseOpt(`log/${tag}`)
            opt.useShowLog = v
            let n = 0
            let consoleLogOri = console.log
            console.log = () => {
                n++
            }
            try {
                assert.strict.deepEqual(await call(opt), null)
            }
            finally {
                console.log = consoleLogOri
            }
            return n > 0
        }

        it('test options: useShowLog僅原始布林false不輸出, 無效值取預設true而不拒絕', async function() {
            let rs = []
            let n = 0
            for (let v of [undefined, null, true, false, 0, 'false', 'x', {}]) {
                n++
                rs.push(await logs(`v${n}`, v))
            }
            assert.strict.deepEqual(rs, [true, true, true, false, true, true, true, true])
        })

        it('test options: opt.debug為true時, useShowLog無效之警告交opt.funLog, 帶套件標籤、種類說明與所用之預設值', async function() {
            let ms = []
            let { opt } = baseOpt('logDebug')
            let consoleLogOri = console.log
            console.log = () => {}
            addUndo(() => {
                console.log = consoleLogOri
            })
            assert.strict.deepEqual(await call({ ...opt, debug: true, funLog: (msg) => ms.push(msg), useShowLog: 'x' }), null)
            assert.strict.deepEqual(ms, ['[w-dwdata-tweq WDwdataTweq] invalid opt.useShowLog: must be a boolean, using default true'])
        })

    })

    describe('接線', function() {

        it('test options: 交給w-dwdata-builder之防抖時長未給與null為0、數字字串轉為數字, useShowLog未給與無效為true; 呼叫當下六個工作資料夾皆已建立', function() {
            let folders = _.without(keysFolder, 'fdTagRemove').sort()
            assert.strict.deepEqual(runWiring('builder', `${fdRoot}/wiring`), [
                { timeToleranceRemove: 0, useShowLog: true, folders },
                { timeToleranceRemove: 0, useShowLog: true, folders },
                { timeToleranceRemove: 3600000, useShowLog: false, folders },
            ])
        })

    })

    describe('srLog', function() {

        it('test options: srLog原值轉交, 未給與null代表不寫紀錄', async function() {
            let ms = []
            let srLog = {
                info: (v) => ms.push(['info', v]),
                warn: (v) => ms.push(['warn', v]),
                error: (v) => ms.push(['error', v]),
            }
            let { opt } = baseOpt('srLog')
            opt.srLog = srLog
            assert.strict.deepEqual(await call(opt), null)
            assert.ok(ms.length > 0, 'srLog應收到紀錄')
            for (let v of [undefined, null]) {
                let b = baseOpt(`srLogNone/${String(v)}`)
                b.opt.srLog = v
                assert.strict.deepEqual(await call(b.opt), null)
            }
        })

    })

    describe('次序', function() {

        it('test options: dayStart與dayEnd之檢查先於opt, 訊息為固定格式', async function() {
            let r = []
            for (let [a, b, o] of [
                ['2022/01/01', '2022-12-31', 'x'],
                ['2022-01-01', '2022-13-01', { timeToleranceRemove: -1 }],
                [undefined, undefined, []],
            ]) {
                r.push(await WDwdataTweq(a, b, o).then(() => null, (e) => e.message))
            }
            assert.strict.deepEqual(r, [
                'invalid dayStart: must be a valid day in YYYY-MM-DD',
                'invalid dayEnd: must be a valid day in YYYY-MM-DD',
                'invalid dayStart: must be a valid day in YYYY-MM-DD',
            ])
        })

        it('test options: 全部選項先於資料夾重疊檢查, 重疊檢查先於建立資料夾', async function() {
            //重疊且另一鍵無效: 回報選項錯誤; 選項有效而重疊: 回報重疊
            let { base, opt } = baseOpt('order')
            let o1 = { ...opt, fdDwAttime: opt.fdResult, funRemove: 'x' }
            let o2 = { ...opt, fdDwAttime: opt.fdResult }
            let r1 = await call(o1)
            let r2 = await call(o2)
            assert.strict.deepEqual([r1, r2, fs.existsSync(base)], ['invalid opt.funRemove: must be a function', msgOverlap, false])
        })

        it('test options: 無效選項不建立任何資料夾(含最後一個被檢查之鍵)', async function() {
            let { base, opt } = baseOpt('lastKey')
            opt.funRemove = 'x'
            let m = mock.method(fs, 'mkdirSync')
            let r = await call(opt)
            let n = m.mock.callCount()
            m.mock.restore()
            assert.strict.deepEqual([r, n, fs.existsSync(base)], ['invalid opt.funRemove: must be a function', 0, false])
        })

    })

})
