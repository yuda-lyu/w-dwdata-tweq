import fs from 'fs'
import path from 'path'
import _ from 'lodash-es'
import assert from 'assert'
import WDwdataTweq from '../src/WDwdataTweq.mjs'
import { dayStart, dayEnd, keysFolder, addUndo, restoreAll, cleanRoot, mkJunction, mkOutside, run, resOf } from './lib/runTools.mjs'


//規格(sgud/rule/rulebook.md第3節R-FSE-05):
//各工作資料夾(fdTagRemove、fdDwAttime、fdDwCurrent、fdResult、fdResultTemp、fdTaskCpActualSrc、fdTaskCpSrc)須兩兩不同且互不包含, 違者建構即以固定訊息拒絕(不回顯路徑)且不建立任何資料夾;
//以path.resolve後之字面路徑判定(不解析連結); 不重疊之設定照舊
//不連外部網站: funDownload一律自訂, fetch以替身拋錯
describe('workFolders', function() {

    //fdRoot, 本檔測試資料夾
    let fdRoot = './test/_tmp/workFolders'

    let msgOverlap = 'invalid working folders: they must not be the same or contain one another'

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

})
