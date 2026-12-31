import './netGuard.mjs'
/**
 * 預設處理函數測試之共用工具: 工作資料夾夾具、執行一輪偵測、fs替身與連結(各測試結束後由restoreAll還原與拆除)、結果讀取與預期紀錄
 */
import fs from 'fs'
import path from 'path'
import util from 'util'
import crypto from 'crypto'
import { fileURLToPath } from 'url'
import { spawnSync } from 'child_process'
import { mock } from 'node:test'
import _ from 'lodash-es'
import w from 'wsemi'
import assert from 'assert'
import WDwdataTweq from '../../src/WDwdataTweq.mjs'


let dayStart = '2022-01-01'
let dayEnd = '2022-12-31'


//keysFolder, 各工作資料夾之設定鍵
let keysFolder = ['fdTagRemove', 'fdDwAttime', 'fdDwCurrent', 'fdResult', 'fdResultTemp', 'fdTaskCpActualSrc', 'fdTaskCpSrc']


//fnsPic, 預設funAdd與funModify於結果資料夾產生之4張下載圖檔與1張裁切圖檔
let fnsPic = [
    'picEqIntensity.png',
    'picEqIntensityList.gif',
    'picEqPga.png',
    'picEqPgv.png',
    'picEqReport.gif',
]


//treeOfPics, 指定主鍵值之結果資料夾應有之內容
let treeOfPics = (...ids) => {
    return _.flatten(_.map(ids, (id) => [`${id}/`, ..._.map(fnsPic, (fn) => `${id}/${fn}`)])).sort()
}


//mocks, links, undos, 本測試建立之fs替身、連結與其他替換
let mocks = []
let links = []
let undos = []


//unlinkLink, 只移除連結本身(不跟隨), 路徑已不存在或已非連結(已由測試移除後另建)者不動
let unlinkLink = (fp) => {
    let st = null
    try {
        st = fs.lstatSync(fp)
    }
    catch (err) {
        return
    }
    if (!st.isSymbolicLink()) {
        return
    }
    try {
        fs.unlinkSync(fp)
    }
    catch (err) {
        fs.rmdirSync(fp)
    }
}


//addUndo, 登記測試結束後須執行之還原
let addUndo = (f) => {
    undos.push(f)
}


//restoreAll, 還原fs替身與其他替換(同一函數疊加多個替身時須後建者先還原)並拆除連結
let restoreAll = () => {
    _.each(mocks.splice(0).reverse(), (m) => {
        m.restore()
    })
    _.each(undos.splice(0).reverse(), (f) => {
        f()
    })
    _.each(links.splice(0), (fp) => {
        unlinkLink(fp)
    })
}


//cleanRoot, 刪除測試資料夾, test/_tmp為空時一併刪除; 平行執行時他檔可能同時刪除test/_tmp或於其內建立資料夾, 故刪不掉(非空、已不存在等)即留給最後結束之檔刪除
let cleanRoot = (fdRoot) => {
    fs.rmSync(fdRoot, { recursive: true, force: true })
    try {
        fs.rmdirSync('./test/_tmp')
    }
    catch (err) {}
}


//mkJunction, 建立junction(非Windows為資料夾符號連結), 目標可不存在(懸空連結); addLink供登記非junction之連結
let mkJunction = (fdTarget, fp) => {
    fs.symlinkSync(path.resolve(fdTarget), fp, 'junction')
    links.push(fp)
}
let addLink = (fp) => {
    links.push(fp)
}


//mkMountJunction, 建立掛載點型junction(指向\\?\Volume{GUID}\<fdTarget之路徑>, 僅Windows, 免系統管理員), lstat回報為資料夾而非符號連結; 非Windows或取不到磁碟區路徑者回傳false(由測試略過)
//結束後由restoreAll以rmdirSync只移除連結本身(unlinkLink只處理符號連結, 故另行登記)
let mkMountJunction = (fdTarget, fp) => {
    if (process.platform !== 'win32') {
        return false
    }
    let tar = path.resolve(fdTarget)
    let root = path.parse(tar).root
    let r = spawnSync('mountvol', [root, '/L'], { windowsHide: true, encoding: 'utf8', timeout: 10000 })
    let vol = String(r.stdout || '').trim()
    if (!vol.startsWith('\\\\?\\Volume{')) {
        return false
    }
    fs.symlinkSync(`${vol}${tar.slice(root.length)}`, fp, 'junction')
    addUndo(() => {
        rmMountJunction(fp)
    })
    //前提: 本案例須為lstat判為資料夾而實際位於他處之項目, 否則測不到掛載點型之判定
    let st = fs.lstatSync(fp)
    assert.ok(st.isDirectory() && !st.isSymbolicLink() && !isPath(fs.realpathSync.native(fp), fp), '未建出掛載點型junction')
    return true
}


//rmMountJunction, 僅移除掛載點型junction本身(非遞迴, 不存在或已改為含內容之實體資料夾者不動)
let rmMountJunction = (fp) => {
    try {
        fs.rmdirSync(fp)
    }
    catch (err) {}
}


//isPath, 兩路徑是否相同
let isPath = (a, b) => {
    return typeof a === 'string' && path.resolve(a) === path.resolve(b)
}


//isUnder, fp是否位於資料夾fd之內
let isUnder = (fp, fd) => {
    return typeof fp === 'string' && path.resolve(fp).startsWith(`${path.resolve(fd)}${path.sep}`)
}


//mockFail, 令fs[name]於第1個引數為路徑fp時(fp為函數時則於fp(...args)為true時)拋出代碼code之錯誤(訊息帶路徑, 同Node原生錯誤), 其餘委託原函數; times為拋錯次數上限
let mockFail = (name, fp, code, times = Infinity) => {
    let ori = fs[name]
    let hit = 0
    let m = mock.method(fs, name, function(...args) {
        if (hit < times && (typeof fp === 'function' ? fp(...args) : isPath(args[0], fp))) {
            hit++
            let err = new Error(`${code}: mock failure, ${name} '${args[0]}'`)
            err.code = code
            throw err
        }
        return ori.apply(this, args)
    })
    let o = {
        restore: () => m.mock.restore(),
        hit: () => hit,
    }
    mocks.push(o)
    return o
}


//mockFailReal, 令fs.realpathSync.native於第1個引數為路徑fp時拋出代碼code之錯誤一次
let mockFailReal = (fp, code) => {
    let ori = fs.realpathSync.native
    let hit = 0
    let m = mock.method(fs.realpathSync, 'native', function(...args) {
        if (hit < 1 && isPath(args[0], fp)) {
            hit++
            let err = new Error(`${code}: mock failure, realpath '${args[0]}'`)
            err.code = code
            throw err
        }
        return ori.apply(this, args)
    })
    let o = {
        restore: () => m.mock.restore(),
        hit: () => hit,
    }
    mocks.push(o)
    return o
}


//mockRealAs, 令fs.realpathSync.native於第1個引數為路徑fp時回傳value
let mockRealAs = (fp, value) => {
    let ori = fs.realpathSync.native
    let hit = 0
    let m = mock.method(fs.realpathSync, 'native', function(...args) {
        if (isPath(args[0], fp)) {
            hit++
            return value
        }
        return ori.apply(this, args)
    })
    let o = {
        restore: () => m.mock.restore(),
        hit: () => hit,
    }
    mocks.push(o)
    return o
}


//beforeCall, 於每次呼叫obj[name]之前先執行f(...args), 再委託原函數(供以真實檔案操作模擬他方之變動, 不改變任何呼叫之回傳)
let beforeCall = (obj, name, f) => {
    let ori = obj[name]
    let m = mock.method(obj, name, function(...args) {
        f(...args)
        return ori.apply(this, args)
    })
    mocks.push({ restore: () => m.mock.restore() })
}


//initFolders, 各測試使用獨立資料夾, 於base內建立各工作資料夾
let initFolders = (base) => {
    fs.rmSync(base, { recursive: true, force: true })
    let fds = {}
    _.each(keysFolder, (k) => {
        fds[k] = `${base}/${k}`
        fs.mkdirSync(fds[k], { recursive: true })
    })
    return fds
}


//mkOutside, 建立不屬任何工作資料夾之資料夾(內含keep.txt), 供作為連結目標
let mkOutside = (fd) => {
    fs.mkdirSync(fd, { recursive: true })
    fs.writeFileSync(`${fd}/keep.txt`, 'keep', 'utf8')
    return fd
}


//walkTree, 列舉資料夾內全部項目, 資料夾以/結尾, 連結以@結尾且不跟隨, 檔案另以funFile取得附註
let walkTree = (fd, funFile) => {
    let r = []
    let walk = (d, rel) => {
        _.each(fs.readdirSync(d), (name) => {
            let p = `${d}/${name}`
            let q = rel === '' ? name : `${rel}/${name}`
            let st = fs.lstatSync(p)
            if (st.isSymbolicLink()) {
                r.push(`${q}@`)
            }
            else if (st.isDirectory()) {
                r.push(`${q}/`)
                walk(p, q)
            }
            else {
                r.push(funFile(q, p))
            }
        })
    }
    walk(fd, '')
    return r.sort()
}


//readTree, 資料夾內全部項目之相對路徑
let readTree = (fd) => {
    return walkTree(fd, (q) => q)
}


//readHash, 資料夾內全部項目之相對路徑, 檔案另附內容之md5, 供比對內容逐位元組不變
let readHash = (fd) => {
    return walkTree(fd, (q, p) => `${q}:${crypto.createHash('md5').update(fs.readFileSync(p)).digest('hex')}`)
}


//readCurrent, 讀取fdDwCurrent內各數據檔, 回傳主鍵值對芮氏規模, 不是數據檔者(測試所放之子資料夾、無效檔等)為檔名對null
let readCurrent = (fd) => {
    let r = {}
    _.each(fs.readdirSync(fd).sort(), (fn) => {
        try {
            let o = JSON.parse(fs.readFileSync(`${fd}/${fn}`, 'utf8'))
            r[o.id] = o.ml
        }
        catch (err) {
            r[fn] = null
        }
    })
    return r
}


//seedCurrent, 預置前次數據至fdDwCurrent
let seedCurrent = (fds, ...eqs) => {
    _.each(eqs, (v) => {
        fs.writeFileSync(`${fds.fdDwCurrent}/${v.id}.json`, JSON.stringify(v), 'utf8')
    })
}


//seedResult, 預置前次結果資料夾, 內含old.txt
let seedResult = (fds, id) => {
    fs.mkdirSync(`${fds.fdResult}/${id}`)
    fs.writeFileSync(`${fds.fdResult}/${id}/old.txt`, `old-${id}`, 'utf8')
}


//funDownloadOf, 自訂funDownload: 清空fdDwAttime後寫入各項數據
let funDownloadOf = (fds, ...eqs) => {
    return async() => {
        fs.rmSync(fds.fdDwAttime, { recursive: true, force: true })
        fs.mkdirSync(fds.fdDwAttime)
        _.each(eqs, (v) => {
            fs.writeFileSync(`${fds.fdDwAttime}/${v.id}.json`, JSON.stringify(v), 'utf8')
        })
        return [...eqs]
    }
}


//run, 執行一輪偵測, 回傳本輪結果、非info之紀錄與取消紀錄、全部紀錄、結束後之fdDwCurrent、fdDwAttime與fdResult內容
let run = async(fds, opt = {}) => {
    let pm = w.genPm()
    let evs = []
    let evsAll = []
    let ev = await WDwdataTweq(dayStart, dayEnd, {
        ...fds,
        useShowLog: false,
        ...opt,
    })
    ev.on('change', (msg) => {
        evsAll.push({ ...msg })
        if (msg.type !== 'info' || msg.event.startsWith('cancel-stage')) {
            evs.push({ ...msg })
        }
    })
    ev.on('end', (res) => {
        //事件函數內之拋錯不會傳出, 須轉為reject, 否則測試只能等到逾時
        try {
            pm.resolve({
                res,
                evs,
                evsAll,
                current: readCurrent(fds.fdDwCurrent),
                attime: fs.existsSync(fds.fdDwAttime) ? fs.readdirSync(fds.fdDwAttime).sort() : null,
                result: fs.existsSync(fds.fdResult) && fs.statSync(fds.fdResult).isDirectory() ? readTree(fds.fdResult) : null,
            })
        }
        catch (err) {
            pm.reject(err)
        }
    })
    return pm
}


//runCapture, 以useShowLog為true執行一輪, 另回傳排程器輸出至console之錯誤物件
let runCapture = async(fds, opt = {}) => {
    let ms = []
    let consoleLogOri = console.log
    console.log = (...args) => {
        ms.push(args[0])
    }
    try {
        let r = await run(fds, { ...opt, useShowLog: true })
        r.errs = ms.filter((v) => v instanceof Error)
        return r
    }
    finally {
        console.log = consoleLogOri
    }
}


//getRow, 氣象署端回應之單筆數據, 地震編號number介於115至122, 各筆各欄之值相異, location未給時為'loc-<number>'
let getRow = (number, ml = '', location = '') => {
    let k = number - 115
    let timeRec = `2025-08-${21 + k} ${10 + k}:3${k}:4${k}`
    let tag = `202508${21 + k}${10 + k}3${k}4${k}75${number}`
    return [tag, `${number}   `, timeRec, ml || `5.${k}`, `${12 + k}.5`, location || `loc-${number}`, `${3 + k}`, `121.${number}`, `23.${number}`, 'Alert']
}


//useCwa, 以替身取代fetch: 氣象署查詢回覆state所指之狀態與數據, 圖檔請求轉至本機假伺服器srv, 其餘網址一律拋錯
let useCwa = (srv) => {
    let state = { rows: [], status: 200 }
    let fetchOri = globalThis.fetch
    globalThis.fetch = async(url, o) => {
        let u = String(url)
        if (u === 'https://scweb.cwa.gov.tw/zh-tw/earthquake/ajaxhandler') {
            return new Response(JSON.stringify({ data: state.rows }), { status: state.status })
        }
        if (u.startsWith('https://scweb.cwa.gov.tw/webdata/')) {
            return fetchOri(`${srv.urlBase}${new URL(u).pathname}`, o)
        }
        throw new Error('unexpected external request in test')
    }
    addUndo(() => {
        globalThis.fetch = fetchOri
    })
    return state
}


//assertFixedErr, 錯誤物件為固定訊息msg, 原錯誤有系統錯誤碼時另帶code, 原錯誤為wsemi輸入檢測之說明字串時另帶reason(固定詞彙, 不含輸入值; 見wsemi chkFsResult), 不帶其他屬性、cause、路徑、主鍵值與原錯誤訊息
let assertFixedErr = (errs, msg, code, id) => {
    let r = errs.map((err) => {
        return { msg: err.message, code: err.code, cause: err.cause, keys: Object.keys(err).filter((k) => k !== 'reason') }
    })
    errs.forEach((err) => {
        if (Object.hasOwn(err, 'reason')) {
            assert.strict.deepEqual([err.code, /^invalid [\w.]+: must /.test(err.reason)], [undefined, true], 'reason須為固定詞彙, 且不與code並存')
        }
    })
    let rr = [{ msg, code, cause: undefined, keys: code === undefined ? [] : ['code'] }]
    assert.strict.deepEqual(r, rr)
    let s = util.inspect(errs[0])
    assert.ok(!s.includes('mock failure') && !s.includes('_tmp') && !s.includes(id), '錯誤物件不得帶原錯誤訊息、路徑或主鍵值')
}


//kpEvent, 各處理模式之事件名
let kpEvent = {
    add: 'proc-add-callfun-add',
    modify: 'proc-diff-callfun-modify',
    remove: 'proc-remove-callfun-remove',
}


//kpMsgItem, 各處理模式失敗項之固定訊息
let kpMsgItem = {
    add: 'funAdd failed',
    modify: 'funModify failed',
    remove: 'funRemove failed',
}


//failedOf, 本輪結果之failed預期內容
let failedOf = (mode, id) => {
    return [{ id, mode, event: kpEvent[mode], msg: kpMsgItem[mode] }]
}


//evsItemFail, 單項失敗時預期之紀錄: 該項之error紀錄(訊息為固定詞彙; code為造成該失敗之系統錯誤碼, 未給即原錯誤無代碼而紀錄不得有code欄位)與1筆warn彙總紀錄(不帶code)
let evsItemFail = (mode, id, msg, code) => {
    return [
        { type: 'error', event: kpEvent[mode], id, ...(code === undefined ? {} : { code }), msg },
        { type: 'warn', event: 'fail-items-stage-main', numFail: 1, items: failedOf(mode, id), msg: 'some items failed' },
    ]
}


//resOf, 本輪結果預期內容; compare之新增、變更與刪除筆數為各該模式成功與失敗之項數; same為比對相同之項數, 有未變更項或取消原因為'no difference'者須明給; 取消而未給same者為未完成比對, compare為null
let resOf = ({ add = [], modify = [], remove = [], failed = [], msgCancel = '', same = null } = {}) => {
    let num = (mode, ids) => ids.length + failed.filter((v) => v.mode === mode).length
    let compare = { numRemove: num('remove', remove), numAdd: num('add', add), numModify: num('modify', modify), numSame: same === null ? 0 : same }
    return { success: { add, modify, remove }, failed, msgCancel, compare: msgCancel !== '' && same === null ? null : compare }
}


//idsCalled, 本輪呼叫過指定模式之處理函數之主鍵值
let idsCalled = (r, mode) => {
    return r.evsAll.filter((v) => v.event === kpEvent[mode] && v.msg === 'start...').map((v) => v.id)
}


//runWiring, 以子行程執行wiringChild.mjs之指定情境, 回傳本套件交給下游替身之值; base為該情境之測試資料夾
let runWiring = (scene, base) => {
    let r = spawnSync(process.execPath, [fileURLToPath(new URL('./wiringChild.mjs', import.meta.url)), scene, base], { windowsHide: true, encoding: 'utf8', timeout: 60000 })
    assert.strict.deepEqual(r.status, 0, r.stderr)
    return JSON.parse(r.stdout)
}


export {
    dayStart,
    dayEnd,
    keysFolder,
    treeOfPics,
    unlinkLink,
    addUndo,
    restoreAll,
    cleanRoot,
    mkJunction,
    mkMountJunction,
    rmMountJunction,
    addLink,
    isPath,
    isUnder,
    mockFail,
    mockFailReal,
    mockRealAs,
    beforeCall,
    initFolders,
    mkOutside,
    readTree,
    readHash,
    readCurrent,
    seedCurrent,
    seedResult,
    funDownloadOf,
    run,
    runCapture,
    assertFixedErr,
    kpEvent,
    failedOf,
    evsItemFail,
    resOf,
    idsCalled,
    getRow,
    useCwa,
    runWiring
}
