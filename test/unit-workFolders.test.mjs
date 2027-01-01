import './lib/netGuard.mjs'
import fs from 'fs'
import path from 'path'
import util from 'util'
import _ from 'lodash-es'
import assert from 'assert'
import WDwdataTweq from '../src/WDwdataTweq.mjs'
import { dayStart, dayEnd, keysFolder, addUndo, restoreAll, cleanRoot, mkJunction, mkMountJunction, mkOutside, mockFail, mockFailReal, readTree, readHash, funDownloadOf, run, resOf } from './lib/runTools.mjs'


//規格(sgud/rule/rulebook.md第3節R-FSE-05):
//各工作資料夾(fdTagRemove、fdDwAttime、fdDwCurrent、fdResult、fdResultTemp、fdTaskCpActualSrc、fdTaskCpSrc)須兩兩不同且互不包含, 違者建構即以固定訊息拒絕(不回顯路徑)且不建立任何資料夾;
//以實際位置判定(wsemi fsIsPathOverlap: 跟進junction與符號連結, 尚未存在者依最長之既存上層推算), 判不出實際位置者以另一固定訊息拒絕, 不當成沒有重疊; 不重疊之設定照舊
//R-FSE-12: fdDwAttime與fdDwCurrent本身為連結者於建構即拒絕且不建立任何資料夾, 其他五個資料夾與各資料夾之上層可為連結
//不連外部網站: funDownload一律自訂, fetch以替身拋錯
describe('workFolders', function() {

    //fdRoot, 本檔測試資料夾
    let fdRoot = './test/_tmp/workFolders'

    let msgOverlap = 'invalid working folders: they must not be the same or contain one another'
    let msgUnreadable = 'invalid working folders: they must be paths whose real location can be read'

    //numFetch, 本檔fetch替身被呼叫次數
    let numFetch = 0

    beforeEach(function() {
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

    //build, 呼叫建構函數, 回傳是否拒絕與拒絕訊息; 未拒絕者等本輪結束後回傳, 使偵測程序不遺留於背景
    let build = async(fds) => {
        let opt = {
            ...fds,
            useShowLog: false,
            funDownload: async() => [],
        }
        let ev = null
        try {
            ev = await WDwdataTweq(dayStart, dayEnd, opt)
        }
        catch (err) {
            return { rejected: true, msg: err.message }
        }
        await new Promise((resolve) => ev.on('end', resolve))
        return { rejected: false, msg: '' }
    }

    it('test workFolders: 任兩個工作資料夾相同、包含或被包含時, 以固定訊息拒絕且不建立任何資料夾', async function() {
        let rs = []
        let rr = []
        let n = 0
        for (let i = 0; i < keysFolder.length; i++) {
            for (let j = i + 1; j < keysFolder.length; j++) {
                let a = keysFolder[i]
                let b = keysFolder[j]
                for (let rel of ['same', 'aContainsB', 'bContainsA']) {
                    n++
                    let base = `${fdRoot}/pairs/p${n}`
                    let fds = getFds(base)
                    if (rel === 'same') {
                        fds[b] = fds[a]
                    }
                    else if (rel === 'aContainsB') {
                        fds[b] = `${fds[a]}/inner`
                    }
                    else {
                        fds[a] = `${fds[b]}/deeper/inner`
                    }
                    let r = await build(fds)
                    rs.push({ a, b, rel, ...r, created: fs.existsSync(base) })
                    rr.push({ a, b, rel, rejected: true, msg: msgOverlap, created: false })
                }
            }
        }
        assert.strict.deepEqual(rs, rr)
        assert.strict.deepEqual(numFetch, 0)
    })

    it('test workFolders: 同一資料夾之不同寫法(尾端分隔、./前綴、絕對路徑、含..之路徑)與名稱以..起首之子資料夾皆視為重疊', async function() {
        let base = `${fdRoot}/forms`
        let a = `${base}/fdResult`
        let forms = {
            trailing: `${a}/`,
            noDot: a.replace(/^\.\//, ''),
            absolute: path.resolve(a),
            dotdot: `${base}/x/../fdResult`,
            childDotDot: `${a}/..b`,
            childDots: `${a}/.../c`,
        }
        let rs = {}
        for (let [k, v] of Object.entries(forms)) {
            let fds = { ...getFds(base), fdResult: a, fdDwAttime: v }
            rs[k] = await build(fds)
        }
        let rr = _.mapValues(forms, () => ({ rejected: true, msg: msgOverlap }))
        if (process.platform === 'win32') { //名稱...於Windows不能建立, 先以名稱拒絕(R-OPT-02)
            rr.childDots.msg = 'invalid opt.fdDwAttime: must not contain a name that is reserved on Windows or ends with a dot or space'
        }
        assert.strict.deepEqual(rs, rr)
        assert.strict.deepEqual(fs.existsSync(base), false)
    })

    it('test workFolders: 僅大小寫不同之路徑於Windows視為同一資料夾, 其他平台視為不同', async function() {
        let base = `${fdRoot}/case`
        let fds = { ...getFds(base), fdResult: `${base}/Folder`, fdDwAttime: `${base}/folder` }
        let r = await build(fds)
        assert.strict.deepEqual(r.rejected, process.platform === 'win32')
    })

    it('test workFolders: 名稱互為前綴或以..起首之並列資料夾不視為重疊, 照常建立並執行', async function() {
        let base = `${fdRoot}/legit`
        let fds = {
            fdTagRemove: `${base}/_tag`,
            fdDwAttime: `${base}/..a`,
            fdDwCurrent: `${base}/a`,
            fdResult: `${base}/_result`,
            fdResultTemp: `${base}/_resultTemp`,
            fdTaskCpActualSrc: `${base}/_taskCpSrcActual`,
            fdTaskCpSrc: `${base}/_taskCpSrc`,
        }
        let r = await run(fds, { funDownload: async() => [] })
        assert.strict.deepEqual(r.res, resOf({ msgCancel: 'no data' }))
        assert.strict.deepEqual(fs.readdirSync(base).sort(), ['..a', '_result', '_resultTemp', '_taskCpSrc', '_taskCpSrcActual', 'a'].sort())
        assert.strict.deepEqual(numFetch, 0)
    })

    it('test workFolders: fdResult與fdResultTemp本身為指向他處資料夾之連結時, 設定合法並照常執行', async function() {
        let base = `${fdRoot}/junction`
        let fds = getFds(base)
        fs.mkdirSync(base, { recursive: true })
        mkJunction(mkOutside(`${base}/realResult`), fds.fdResult)
        mkJunction(mkOutside(`${base}/realTemp`), fds.fdResultTemp)
        let r = await run(fds, { funDownload: async() => [] })
        assert.strict.deepEqual(r.res, resOf({ msgCancel: 'no data' }))
        assert.strict.deepEqual(fs.lstatSync(fds.fdResult).isSymbolicLink(), true)
        assert.strict.deepEqual(fs.lstatSync(fds.fdResultTemp).isSymbolicLink(), true)
    })

    //seedKeep, 於fd內放置旁證檔案, 供斷言拒絕後內容原封不動
    let seedKeep = (fd, name) => {
        fs.mkdirSync(fd, { recursive: true })
        fs.writeFileSync(`${fd}/${name}.txt`, `keep-${name}`, 'utf8')
    }

    //snapshot, base之下全部項目之相對路徑與檔案內容雜湊(連結以@結尾且不跟隨)
    let snapshot = (base) => readHash(base)

    //buildRejected, 呼叫建構函數而預期拒絕, 回傳拒絕訊息與base之內容前後是否相同
    let buildRejected = async(base, fds) => {
        let before = snapshot(base)
        let r = await build(fds)
        return { msg: r.msg, rejected: r.rejected, same: _.isEqual(snapshot(base), before), after: snapshot(base), before }
    }

    it('test workFolders: 一個工作資料夾為連到另一工作資料夾之內之junction(fdResultTemp→fdResult內, 與其對調)時拒絕, 內容原封不動', async function() {
        for (let [inner, outer] of [['fdResultTemp', 'fdResult'], ['fdResult', 'fdResultTemp']]) {
            let base = `${fdRoot}/junctionInside/${inner}`
            let fds = getFds(base)
            fs.mkdirSync(base, { recursive: true })
            seedKeep(fds[outer], 'outer')
            seedKeep(`${fds[outer]}/inner`, 'inner')
            mkJunction(`${fds[outer]}/inner`, fds[inner])
            let r = await buildRejected(base, fds)
            assert.strict.deepEqual([inner, r.rejected, r.msg], [inner, true, msgOverlap])
            assert.strict.deepEqual(r.after, r.before)
        }
    })

    it('test workFolders: 兩個不同之junction指向同一資料夾(fdDwAttime與fdResult)時拒絕, 內容原封不動', async function() {
        let base = `${fdRoot}/junctionSame`
        let fds = getFds(base)
        fs.mkdirSync(base, { recursive: true })
        let shared = `${base}/shared`
        seedKeep(shared, 'shared')
        mkJunction(shared, fds.fdDwAttime)
        mkJunction(shared, fds.fdResult)
        let r = await buildRejected(base, fds)
        assert.strict.deepEqual([r.rejected, r.msg], [true, msgOverlap])
        assert.strict.deepEqual(r.after, r.before)
    })

    it('test workFolders: 尚未建立之子資料夾位於指向另一工作資料夾之junction之下時拒絕, 不建立任何資料夾', async function() {
        let base = `${fdRoot}/junctionParent`
        let fds = getFds(base)
        fs.mkdirSync(base, { recursive: true })
        seedKeep(fds.fdResult, 'result')
        mkJunction(fds.fdResult, `${base}/alias`)
        fds.fdResultTemp = `${base}/alias/sub/deeper`
        let r = await buildRejected(base, fds)
        assert.strict.deepEqual([r.rejected, r.msg], [true, msgOverlap])
        assert.strict.deepEqual(r.after, r.before)
    })

    it('test workFolders: 工作資料夾之實際位置無從判定(懸空junction)時以另一固定訊息拒絕, 不建立任何資料夾', async function() {
        let base = `${fdRoot}/dangling`
        let fds = getFds(base)
        fs.mkdirSync(base, { recursive: true })
        mkJunction(`${base}/gone`, fds.fdDwCurrent)
        let r = await buildRejected(base, fds)
        assert.strict.deepEqual([r.rejected, r.msg], [true, msgUnreadable])
        assert.strict.deepEqual(r.after, r.before)
    })

    it('test workFolders: 查詢某工作資料夾之實際位置失敗(EACCES)時以實際位置之固定訊息拒絕, 不建立任何資料夾', async function() {
        let base = `${fdRoot}/eacces`
        let fds = getFds(base)
        fs.mkdirSync(fds.fdResult, { recursive: true })
        let m = mockFailReal(fds.fdResult, 'EACCES')
        let r = await buildRejected(base, fds)
        assert.strict.deepEqual(m.hit(), 1)
        assert.strict.deepEqual([r.rejected, r.msg], [true, msgUnreadable])
        assert.strict.deepEqual(r.after, r.before)
    })

    //msgFolder, 工作資料夾無法建立或使用之固定訊息
    let msgFolder = (k) => `invalid ${k}: can not be created or used as a folder`

    //keysCreated, 建構時建立之工作資料夾鍵(fdTagRemove由排程器於使用刪除防抖時建立)
    let keysCreated = ['fdDwAttime', 'fdDwCurrent', 'fdResult', 'fdResultTemp', 'fdTaskCpActualSrc', 'fdTaskCpSrc']

    it('test workFolders: 工作資料夾位置已為檔案時建構即以固定訊息拒絕(不帶路徑, code為ENOTDIR, 不呼叫funDownload)', async function() {
        for (let k of keysCreated) {
            let base = `${fdRoot}/occupied/${k}`
            let fds = getFds(base)
            fs.mkdirSync(base, { recursive: true })
            fs.writeFileSync(fds[k], 'occupied', 'utf8')
            let called = 0
            let funDownload = async() => {
                called++
                return []
            }
            let err = await WDwdataTweq(dayStart, dayEnd, { ...fds, useShowLog: false, funDownload }).then(() => null, (e) => e)
            assert.strict.deepEqual([k, err && err.message, called], [k, msgFolder(k), 0])
            assert.strict.deepEqual({ ...err }, { code: 'ENOTDIR' })
            assert.strict.deepEqual(fs.readFileSync(fds[k], 'utf8'), 'occupied')
        }
    })

    it('test workFolders: 上層為檔案而工作資料夾建不起來時以固定訊息拒絕, 系統錯誤碼設於code', async function() {
        let base = `${fdRoot}/parentFile`
        let fds = getFds(base)
        fs.mkdirSync(base, { recursive: true })
        fs.writeFileSync(`${base}/plain`, 'plain', 'utf8')
        fds.fdResult = `${base}/plain/sub`
        let err = await WDwdataTweq(dayStart, dayEnd, { ...fds, useShowLog: false, funDownload: async() => [] }).then(() => null, (e) => e)
        assert.strict.deepEqual(err && err.message, msgFolder('fdResult'))
        assert.ok(['ENOTDIR', 'ENOENT', 'EEXIST'].includes(err.code), `code=${err.code}`)
        assert.ok(!util.inspect(err).includes('_tmp'), '錯誤物件不得帶路徑')
    })

    //keysNoLink, 本身不得為連結之工作資料夾鍵
    let keysNoLink = ['fdDwAttime', 'fdDwCurrent']

    it('test workFolders: fdDwAttime與fdDwCurrent以外之工作資料夾為指向他處資料夾之junction時照常執行, 本輪不取消且結果正確', async function() {
        let base = `${fdRoot}/junctionFolder`
        let fds = getFds(base)
        fs.mkdirSync(base, { recursive: true })
        let keysLink = _.difference(keysFolder, keysNoLink)
        for (let k of keysLink) {
            mkJunction(mkOutside(`${base}/real-${k}`), fds[k])
        }
        let eq = { id: '114115', ml: '5.1' }
        let funs = { funDownload: funDownloadOf(fds, eq), funAdd: async(v) => fs.writeFileSync(`${fds.fdResult}/${v.id}.txt`, v.ml, 'utf8') }
        let r1 = await run(fds, funs)
        assert.strict.deepEqual(r1.res, resOf({ add: ['114115'] }))
        assert.strict.deepEqual(r1.evs, [])
        assert.strict.deepEqual(r1.current, { 114115: '5.1' })
        assert.strict.deepEqual(r1.result, ['114115.txt', 'keep.txt'])
        let r2 = await run(fds, funs)
        assert.strict.deepEqual(r2.res, resOf({ msgCancel: 'no difference', same: 1 }))
        for (let k of keysLink) {
            assert.strict.deepEqual([k, fs.lstatSync(fds[k]).isSymbolicLink()], [k, true])
        }
    })

    //msgLink, 工作資料夾本身為連結之固定訊息
    let msgLink = (k) => `invalid ${k}: must not be a symbolic link or junction`

    it('test workFolders: fdDwAttime或fdDwCurrent本身為連結(各種路徑寫法)時以固定訊息拒絕, 不建立任何資料夾, 連結與其目標不變', async function() {
        for (let k of keysNoLink) {
            let base = `${fdRoot}/linkSelf/${k}`
            let fds = getFds(base)
            fs.mkdirSync(base, { recursive: true })
            mkJunction(mkOutside(`${base}/real`), fds[k])
            let forms = [fds[k], `${fds[k]}/`, path.resolve(fds[k]), `${base}/x/../${k}`]
            for (let v of forms) {
                let r = await buildRejected(base, { ...fds, [k]: v })
                assert.strict.deepEqual([v, r.rejected, r.msg], [v, true, msgLink(k)])
                assert.strict.deepEqual(r.after, r.before)
            }
        }
    })

    //「連結/../x」所到之處因系統而異: Windows以字面消去.., 其他平台由連結之目標往上; 判定須與系統實際所到者一致
    it('test workFolders: fdDwAttime或fdDwCurrent為「連結/../x」時依系統實際所到之處判定, 不以字面所見之另一項目誤拒或漏拒', async function() {
        let isWin = process.platform === 'win32'
        for (let k of keysNoLink) {
            let tryOne = async(name) => {
                let base = `${fdRoot}/linkUp/${k}-${name}`
                fs.mkdirSync(`${base}/real/deep`, { recursive: true })
                mkJunction(`${base}/real/deep`, `${base}/alias`) //alias/..於其他平台為real, 於Windows為base
                mkJunction(`${base}/real/deep`, `${base}/x1`) //只有字面所見者為連結
                mkJunction(`${base}/real/deep`, `${base}/real/x2`) //只有實際所到者為連結
                let r = await build({ ...getFds(base), [k]: `${base}/alias/../${name}` })
                return [r.msg, readTree(base).includes('real/x1/')]
            }
            //非Windows: 所裝w-dwdata-builder以字面消去..判定連結者, x1仍由其拒絕; 本庫之判定由是否已建立real/x1分辨
            let [msg1, made1] = await tryOne('x1')
            let [msg2, made2] = await tryOne('x2')
            if (isWin) {
                assert.strict.deepEqual([k, msg1, made1, msg2, made2], [k, msgLink(k), false, '', false])
            }
            else {
                assert.strict.deepEqual([k, made1, msg2, made2], [k, true, msgLink(k), false])
            }
        }
    })

    it('test workFolders: fdDwAttime或fdDwCurrent本身為掛載點型junction時以固定訊息拒絕, 連結與其目標不變', async function() {
        for (let k of keysNoLink) {
            let base = `${fdRoot}/linkMount/${k}`
            let fds = getFds(base)
            fs.mkdirSync(base, { recursive: true })
            let fdReal = mkOutside(`${base}/real`)
            if (!mkMountJunction(fdReal, fds[k])) {
                this.skip() //僅Windows可建掛載點型junction
            }
            let r = await buildRejected(base, fds)
            assert.strict.deepEqual([k, r.rejected, r.msg], [k, true, msgLink(k)])
            assert.strict.deepEqual(r.after, r.before)
        }
    })

    it('test workFolders: fdDwAttime與fdDwCurrent之上層為連結時照常執行', async function() {
        let base = `${fdRoot}/linkParent`
        fs.mkdirSync(base, { recursive: true })
        mkJunction(mkOutside(`${base}/real`), `${base}/alias`)
        let fds = { ...getFds(base), fdDwAttime: `${base}/alias/attime`, fdDwCurrent: `${base}/alias/current` }
        for (let k of keysNoLink) {
            fs.mkdirSync(fds[k])
        }
        let r = await run(fds, { funDownload: funDownloadOf(fds, { id: '114115', ml: '5.1' }), funAdd: async() => {} })
        assert.strict.deepEqual(r.res, resOf({ add: ['114115'] }))
        assert.strict.deepEqual(r.current, { 114115: '5.1' })
        assert.strict.deepEqual(readTree(`${base}/real`), ['attime/', 'attime/114115.json', 'current/', 'current/114115.json', 'keep.txt'])
    })

    it('test workFolders: fdDwAttime或fdDwCurrent之種類無從判定(取狀態遭拒)時以固定訊息拒絕, 系統錯誤碼設於code, 不建立任何資料夾', async function() {
        for (let k of keysNoLink) {
            let base = `${fdRoot}/linkUnknown/${k}`
            let fds = getFds(base)
            fs.mkdirSync(fds[k], { recursive: true })
            let before = readHash(base)
            let m = mockFail('lstatSync', fds[k], 'EACCES')
            let err = await WDwdataTweq(dayStart, dayEnd, { ...fds, useShowLog: false, funDownload: async() => [] }).then(() => null, (e) => e)
            assert.ok(m.hit() >= 1, '替身須實際被呼叫')
            m.restore()
            assert.strict.deepEqual([k, err && err.message, { ...err }], [k, msgFolder(k), { code: 'EACCES' }])
            assert.strict.deepEqual(readHash(base), before)
        }
    })

})
