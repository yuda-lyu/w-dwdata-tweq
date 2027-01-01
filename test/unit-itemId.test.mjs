import './lib/netGuard.mjs'
import fs from 'fs'
import _ from 'lodash-es'
import assert from 'assert'
import WDwdataTweq from '../src/WDwdataTweq.mjs'
import parseData from '../src/parseData.mjs'
import fakeWebServer from './lib/fakeWebServer.mjs'
import genEq, { eq114115, eq114116, eq114116m } from './lib/genEqs.mjs'
import { dayStart, dayEnd, treeOfPics, restoreAll, cleanRoot, initFolders, readHash, run, failedOf, resOf, funDownloadOf, getRow, useCwa } from './lib/runTools.mjs'


//規格(sgud/rule/rulebook.md第3節R-FSE-07、R-FSE-13):
//預設funDownload、funAdd與funModify: 主鍵值字串化後之<主鍵值>與<主鍵值>.json皆須能作Windows之檔名, 各平台一致(非空、非'.'與'..'、不含分隔字元、NUL、冒號、< > " | ? *與控制字元、不為保留裝置名、不以點或空白結尾),
//<主鍵值>.json至多255個字元, 同一輪清單內與較前之項僅大小寫不同者(逐字元轉小寫後相同)視同不符; 不符者不寫任何檔、不下載圖檔、列failed(固定訊息, 不回顯主鍵值), 本輪不取消, 正常主鍵值照舊
//此判定由w-dwdata-builder於呼叫funAdd、funModify之前為之, 自訂之funAdd、funModify亦不收到不符之項; 不符之項不進入fdDwCurrent, 舊版所留而內容未變者維持原狀
//預設funRemove只要求於執行平台為單一名稱(以wsemi之isFileName判定, 平台以參數注入、預設執行平台), 使舊版所留之結果資料夾仍可刪除; 組出之路徑皆須嚴格位於fdResult內
//例外: 主鍵值不是非空字串或有限數字者於比對階段取消該輪, 不列入failed, 不呼叫任何處理函數
//各案之fdResult置於夾具outer/mid之下, outer內另放置旁證檔案與資料夾
describe('itemId', function() {

    //fdRoot, 本檔測試資料夾
    let fdRoot = './test/_tmp/itemId'

    let msgOverlap = 'invalid working folders: they must not be the same or contain one another'
    let msgName = 'invalid primary key value: must be a single file or folder name'
    let msgInside = 'invalid primary key value: result folder must be strictly inside fdResult'

    //idsBad, 不能作為單一名稱之主鍵值(空字串者排程器於比對階段即拒絕, 另以chkPath驗)
    let idsBad = ['..', '.', 'a/b', 'a\\b', '../sibling', '..\\sibling', 'a\0b']

    //idsColon, 含冒號之主鍵值(預設funRemove僅Windows不合格): 一般寫法, 以及以同層既有項目114199組成之資料流寫法
    let idsColon = ['x:y', 'x:y:z', '114199::$INDEX_ALLOCATION', '114199:$I30:$INDEX_ALLOCATION']

    //idsReserved, 含Windows禁用字元之主鍵值(預設funRemove僅Windows不合格); idsControl, 含控制字元(0x01~0x1F)者
    let idsReserved = ['a<b', 'a>b', 'a"b', 'a|b', 'a?b', 'a*b']
    let idsControl = ['a\u0001b', 'a\tb', 'a\nb', 'a\u001fb']

    //idsWin, 刪除時僅Windows上不合格者(各平台皆合格以外之寫法全集)
    let idsWin = [...idsColon, ':y', 'x:', ...idsReserved, '<', '|', '?', '*', ...idsControl, '\u0001', '114115\n']

    //idsLegit, 各平台皆合格者: 以點起首、DEL、全形標點與其他ASCII符號不拒
    let idsLegit = ['..a', 'a.b', 'a\u007fb', 'a%b', 'a^b', 'a\'b', 'a;b', '[a]', 'a：b', 'a？b', 'CONSOLE', 'a.CON']

    //idsOdd, 各平台皆可刪除而不可寫入、新增、變更者: 尾端點或空白、保留裝置名(含加副檔名者)
    let idsOdd = ['a.', 'a ', 'CON', 'nul', 'a..', '...', ' ', 'nul.txt', 'aux.c', 'CON.1']

    //idsNever, 各平台皆不合格者
    let idsNever = ['', '.', '..', 'a/b', '/', 'a\\b', '\\', 'a\0b']

    let srv = null

    before(async function() {
        srv = await fakeWebServer()
    })

    afterEach(restoreAll)

    after(async function() {
        await srv.close()
        cleanRoot(fdRoot)
    })

    //initCase, 建立夾具: outer/mid/fdResult之下含既有結果資料夾114199與a/b, outer與mid內另有旁證檔案
    let initCase = (tag) => {
        let base = `${fdRoot}/${tag}`
        let fds = initFolders(`${base}/work`)
        fds.fdResult = `${base}/outer/mid/fdResult`
        let files = {
            'outer/top.txt': 'top',
            'outer/mid/side.txt': 'side',
            'outer/mid/sibling/s.txt': 'sibling',
            'outer/mid/fdResult/114199/keep.txt': 'keep-114199',
            'outer/mid/fdResult/a/b/keep.txt': 'keep-ab',
        }
        _.each(files, (v, k) => {
            let fp = `${base}/${k}`
            fs.mkdirSync(fp.slice(0, fp.lastIndexOf('/')), { recursive: true })
            fs.writeFileSync(fp, v, 'utf8')
        })
        return { base, fds, fdOuter: `${base}/outer` }
    }

    //getItem, 主鍵值為id之地震數據(圖檔網址指向假伺服器)
    let getItem = (id, eq = eq114115) => {
        return { ...genEq(srv.urlBase, eq), id }
    }

    //sortById, failed依主鍵值排序後比對
    let sortById = (vs) => _.sortBy(vs, 'id')

    //expectFailed, 各不合格主鍵值之失敗項
    let expectFailed = (mode, ids) => {
        return sortById(_.flatten(ids.map((id) => failedOf(mode, id))))
    }

    //msgsError, 本輪各項處理之錯誤訊息
    let msgsError = (r) => {
        return _.uniq(r.evs.filter((v) => v.type === 'error').map((v) => v.msg))
    }

    //testRemove, 預設funRemove: ids各項、正常項114115與保留項114117; ids各項列failed且不動任何檔案
    let testRemove = async(tag, ids) => {
        let c = initCase(tag)
        fs.mkdirSync(`${c.fds.fdResult}/114115`)
        fs.writeFileSync(`${c.fds.fdResult}/114115/old.txt`, 'old', 'utf8')
        let before = readHash(c.fdOuter)
        let keeper = getItem('114117', eq114116)
        let current = [getItem('114115'), ...ids.map((id) => getItem(id)), keeper]

        let r = await run(c.fds, { funGetCurrent: async() => current, funDownload: funDownloadOf(c.fds, keeper) })

        let after = before.filter((v) => !v.startsWith('mid/fdResult/114115/'))
        assert.strict.deepEqual(readHash(c.fdOuter), after)
        assert.strict.deepEqual(r.res.success, { add: [], modify: [], remove: ['114115'] })
        assert.strict.deepEqual(sortById(r.res.failed), expectFailed('remove', ids))
        assert.strict.deepEqual(msgsError(r), [msgName])
    }

    //testAdd, 預設funAdd: ids各項與正常項114115; ids各項列failed、不下載圖檔且不動任何檔案
    let testAdd = async(tag, ids) => {
        let c = initCase(tag)
        let before = readHash(c.fdOuter)
        let good = getItem('114115')
        let numReqs = srv.reqs.length

        let r = await run(c.fds, {
            funGetCurrent: async() => [],
            funDownload: async() => {
                await funDownloadOf(c.fds, good)()
                return [good, ...ids.map((id) => getItem(id, eq114116))]
            },
        })

        let hashAfter = readHash(c.fdOuter)
        assert.strict.deepEqual(hashAfter.filter((v) => !v.startsWith('mid/fdResult/114115/')), before)
        assert.strict.deepEqual(r.res.success, { add: ['114115'], modify: [], remove: [] })
        assert.strict.deepEqual(sortById(r.res.failed), expectFailed('add', ids))
        assert.strict.deepEqual(msgsError(r), [msgName])
        assert.strict.deepEqual(srv.reqs.length - numReqs, 4, '僅正常主鍵值之4張圖檔被下載')
        assert.strict.deepEqual(r.result.filter((v) => v.startsWith('114115/')), treeOfPics('114115'))
    }

    //addOld, 建立ids各項之既有結果資料夾(各1檔, 內容相異)
    let addOld = (c, ids) => {
        ids.forEach((id, i) => {
            fs.mkdirSync(`${c.fds.fdResult}/${id}`)
            fs.writeFileSync(`${c.fds.fdResult}/${id}/old.txt`, `old ${i}`, 'utf8')
        })
    }

    //testModify, 預設funModify: ids各項與正常項114116皆有變更; ids各項列failed、不下載圖檔且不動任何檔案; idsOld為另有既有結果資料夾者
    let testModify = async(tag, ids, idsOld = []) => {
        let c = initCase(tag)
        addOld(c, idsOld)
        let before = readHash(c.fdOuter)
        let good = getItem('114116', eq114116)
        let goodNew = getItem('114116', eq114116m)
        let numReqs = srv.reqs.length

        let r = await run(c.fds, {
            funGetCurrent: async() => [good, ...ids.map((id) => getItem(id))],
            funDownload: async() => {
                await funDownloadOf(c.fds, goodNew)()
                return [goodNew, ...ids.map((id) => ({ ...getItem(id), ml: '9.9' }))]
            },
        })

        let hashAfter = readHash(c.fdOuter)
        assert.strict.deepEqual(hashAfter.filter((v) => !v.startsWith('mid/fdResult/114116/')), before)
        assert.strict.deepEqual(r.res.success, { add: [], modify: ['114116'], remove: [] })
        assert.strict.deepEqual(sortById(r.res.failed), expectFailed('modify', ids))
        assert.strict.deepEqual(msgsError(r), [msgName])
        assert.strict.deepEqual(srv.reqs.length - numReqs, 4, '僅正常主鍵值之4張圖檔被下載')
        assert.strict.deepEqual(r.result.filter((v) => v.startsWith('114116/')), treeOfPics('114116'))
    }

    it('test itemId: 預設funRemove對不能作為單一名稱之主鍵值逐項列failed, fdResult內外之檔案與資料夾不變, 正常主鍵值照常刪除', async function() {
        await testRemove('remove', idsBad)
    })

    it('test itemId: 預設funAdd對不能作為單一名稱之主鍵值逐項列failed且不下載圖檔, fdResult內外之檔案與資料夾不變, 正常主鍵值照常產生', async function() {
        await testAdd('add', idsBad)
    })

    it('test itemId: 預設funModify對不能作為單一名稱之主鍵值逐項列failed且不下載圖檔, fdResult內外之檔案與資料夾不變, 正常主鍵值照常更新', async function() {
        await testModify('modify', idsBad)
    })

    it('test itemId: Windows上預設funRemove對含冒號之主鍵值逐項列failed, fdResult內他項與其上層不變, 正常主鍵值照常刪除', async function() {
        if (process.platform !== 'win32') {
            this.skip() //其他平台冒號為合法檔名字元
        }
        await testRemove('colonRemove', idsColon)
    })

    it('test itemId: 預設funAdd對含冒號之主鍵值逐項列failed且不下載圖檔, fdResult內他項與其上層不變, 正常主鍵值照常產生', async function() {
        await testAdd('colonAdd', idsColon)
    })

    it('test itemId: 預設funModify對含冒號之主鍵值逐項列failed且不下載圖檔, fdResult內他項與其上層不變, 正常主鍵值照常更新', async function() {
        await testModify('colonModify', idsColon)
    })

    it('test itemId: Windows上預設funRemove對含禁用字元與控制字元之主鍵值逐項列failed, fdResult內外之檔案與資料夾不變, 正常主鍵值照常刪除', async function() {
        if (process.platform !== 'win32') {
            this.skip() //其他平台此類字元為合法檔名字元
        }
        await testRemove('winRemove', [...idsReserved, ...idsControl])
    })

    it('test itemId: 預設funAdd對含禁用字元與控制字元之主鍵值逐項列failed且不下載圖檔, fdResult內外之檔案與資料夾不變, 正常主鍵值照常產生', async function() {
        await testAdd('winAdd', [...idsReserved, ...idsControl])
    })

    it('test itemId: 預設funModify對含禁用字元與控制字元之主鍵值逐項列failed且不下載圖檔, fdResult內外之檔案與資料夾不變, 正常主鍵值照常更新', async function() {
        await testModify('winModify', [...idsReserved, ...idsControl])
    })

    it('test itemId: 預設funAdd對保留裝置名與以點、空白結尾之主鍵值逐項列failed且不下載圖檔, 不建立任何項目, 正常主鍵值照常產生', async function() {
        await testAdd('oddAdd', idsOdd)
    })

    it('test itemId: 預設funModify對保留裝置名與以點、空白結尾之主鍵值逐項列failed且不下載圖檔, 既有之結果資料夾不變(不移至暫存資料夾), 正常主鍵值照常更新', async function() {
        await testModify('oddModify', idsOdd, idsOdd)
    })

    it('test itemId: 既有之結果資料夾名不能再新增(保留裝置名、以點或空白結尾, 其他平台另含冒號與禁用字元)時, 預設funRemove照常刪除', async function() {
        let c = initCase('oddRemove')
        let before = readHash(c.fdOuter)
        let ids = process.platform === 'win32' ? idsOdd : [...idsOdd, ...idsColon, ...idsReserved]
        addOld(c, ids)
        let keeper = getItem('114117', eq114116)
        let r = await run(c.fds, { funGetCurrent: async() => [...ids.map((id) => getItem(id)), keeper], funDownload: funDownloadOf(c.fds, keeper) })
        assert.strict.deepEqual({ ...r.res, success: { ...r.res.success, remove: _.sortBy(r.res.success.remove) } }, resOf({ remove: _.sortBy(ids), same: 1 }))
        assert.strict.deepEqual(readHash(c.fdOuter), before)
    })

    it('test itemId: 名稱以點起首或含點、數字型主鍵值等合法單一名稱照常新增與刪除', async function() {
        let c = initCase('legit')
        let ids = ['..a', 'a.b', 114117]
        let items = ids.map((id) => getItem(id))

        let r1 = await run(c.fds, { funGetCurrent: async() => [], funDownload: async() => items })
        assert.strict.deepEqual(r1.res.failed, [])
        assert.strict.deepEqual(_.sortBy(r1.res.success.add, String), _.sortBy(ids, String))
        _.each(ids, (id) => {
            assert.strict.deepEqual(r1.result.filter((v) => v.startsWith(`${id}/`)), treeOfPics(String(id)))
        })

        let keeper = getItem('114118', eq114116)
        let r2 = await run(c.fds, { funGetCurrent: async() => [...items, keeper], funDownload: funDownloadOf(c.fds, keeper) })
        assert.strict.deepEqual(r2.res.failed, [])
        _.each(ids, (id) => {
            assert.strict.deepEqual(fs.existsSync(`${c.fds.fdResult}/${id}`), false)
        })
    })

    _.each([['空字串', ''], ['null', null], ['undefined', undefined], ['NaN', NaN]], ([name, id], i) => {
        it(`test itemId: 任一項主鍵值為${name}時於比對階段取消該輪, 該項不列入failed, 他項亦不處理, 不下載圖檔, fdResult與fdDwCurrent不變`, async function() {
            let c = initCase(`refused-${i}`)
            let before = readHash(c.fdOuter)
            let numReqs = srv.reqs.length

            let r = await run(c.fds, { funDownload: async() => [getItem('114118'), getItem(id)] })
            assert.strict.deepEqual(r.res, resOf({ msgCancel: 'error at proc-compare' }))
            assert.strict.deepEqual(readHash(c.fdOuter), before)
            assert.strict.deepEqual(srv.reqs.length, numReqs)
            assert.strict.deepEqual(r.current, {})
        })
    })

    //testDownload, 預設funDownload與其餘預設函數, 主鍵keyId指向地震位置文字欄位; locsBad為不能作為單一名稱之值, 另兩筆為合法值
    let testDownload = async(tag, locsBad) => {
        let c = initCase(tag)
        let cwa = useCwa(srv)
        //以主鍵值直接組檔名時會寫到之工作資料夾外同名檔
        _.each(['work/outside.json', 'work/outside2.json', 'outer/top.json'], (k) => {
            fs.writeFileSync(`${c.base}/${k}`, `keep-${k}`, 'utf8')
        })
        //readOutside, 各工作資料夾之內容以外之全部項目與內容
        let readOutside = () => {
            let fdsWork = ['work/fdTagRemove/', 'work/fdDwAttime/', 'work/fdDwCurrent/', 'work/fdResultTemp/', 'work/fdTaskCpActualSrc/', 'work/fdTaskCpSrc/', 'outer/mid/fdResult/']
            return readHash(c.base).filter((v) => !fdsWork.some((p) => v.startsWith(p) && v !== p))
        }
        let before = readOutside()

        let locsGood = ['..name', 'loc-good']
        let locs = [...locsGood, ...locsBad]
        cwa.rows = locs.map((loc, i) => getRow(115 + i, '', loc))
        let expectBad = sortById(_.flatten(locsBad.map((id) => failedOf('add', id))))
        let currentGood = { 114115: '5.0', 114116: '5.1' }

        let r1 = await run(c.fds, { keyId: 'location' })
        assert.strict.deepEqual(r1.res.msgCancel, '')
        assert.strict.deepEqual(_.sortBy(r1.res.success.add), _.sortBy(locsGood))
        assert.strict.deepEqual(sortById(r1.res.failed), expectBad)
        assert.strict.deepEqual(msgsError(r1), [msgName])
        assert.strict.deepEqual(r1.attime, locsGood.map((v) => `${v}.json`).sort())
        assert.strict.deepEqual(r1.current, currentGood)
        assert.strict.deepEqual(readOutside(), before)
        _.each(locsGood, (v) => {
            assert.strict.deepEqual(r1.result.filter((p) => p.startsWith(`${v}/`)), treeOfPics(v))
        })

        //第2輪: 合法項無變更, 不合格項仍逐項失敗, 本輪不取消
        let r2 = await run(c.fds, { keyId: 'location' })
        assert.strict.deepEqual(r2.res.msgCancel, '')
        assert.strict.deepEqual(r2.res.success, { add: [], modify: [], remove: [] })
        assert.strict.deepEqual(sortById(r2.res.failed), expectBad)
        assert.strict.deepEqual(r2.current, currentGood)
        assert.strict.deepEqual(r2.result, r1.result)
        assert.strict.deepEqual(readOutside(), before)
    }

    it('test itemId: 預設funDownload對指向工作資料夾外之主鍵值不寫任何檔、不覆寫外部同名檔, 本輪不取消, 該項列failed、他項照常', async function() {
        await testDownload('downloadOutside', ['../outside', '..\\outside2', '../../outer/top'])
    })

    it('test itemId: 預設funDownload對.、..、含分隔字元與NUL之主鍵值不寫任何檔, 本輪不取消, 該項列failed、他項照常', async function() {
        await testDownload('downloadNames', ['..', '.', 'a/b', 'a\0b'])
    })

    it('test itemId: 預設funDownload對含冒號之主鍵值不寫任何檔, 本輪不取消, 該項列failed、他項照常', async function() {
        await testDownload('downloadColon', ['x:y', 'x:y:z', 'loc-good::$INDEX_ALLOCATION', 'loc-good:$I30:$INDEX_ALLOCATION'])
    })

    it('test itemId: 預設funDownload對含禁用字元之主鍵值不寫任何檔而逐項列failed, 本輪不取消, 他項照常', async function() {
        await testDownload('downloadReserved', idsReserved)
    })

    it('test itemId: 預設funDownload對含控制字元之主鍵值不寫任何檔而逐項列failed, 本輪不取消, 他項照常', async function() {
        await testDownload('downloadControl', idsControl)
    })

    it('test itemId: 預設funDownload對保留裝置名與以點、空白結尾之主鍵值不寫任何檔而逐項列failed, 本輪不取消, 他項照常', async function() {
        await testDownload('downloadOdd', ['CON', 'CON.1', 'nul.txt', 'a.', 'a '])
    })

    //long, 長度為n之主鍵值
    let long = (n) => 'k'.repeat(n)

    it('test itemId: <主鍵值>.json逾255個字元之項不寫任何檔而逐項列failed且不下載圖檔, 本輪不取消, 恰255個字元者照常', async function() {
        let c = initCase('long')
        let cwa = useCwa(srv)
        let locs = ['short', long(250), long(251), long(300)]
        cwa.rows = locs.map((loc, i) => getRow(115 + i, '', loc))
        let numReqs = srv.reqs.length

        let r = await run(c.fds, { keyId: 'location' })
        let failed = sortById(_.flatten([long(251), long(300)].map((id) => failedOf('add', id))))
        assert.strict.deepEqual({ ...r.res, failed: sortById(r.res.failed) }, resOf({ add: [long(250), 'short'], failed }))
        assert.strict.deepEqual(msgsError(r), [msgName])
        assert.strict.deepEqual(r.attime, [`${long(250)}.json`, 'short.json'])
        assert.strict.deepEqual(r.current, { 114115: '5.0', 114116: '5.1' })
        assert.strict.deepEqual(srv.reqs.length - numReqs, 8, '僅合格2項之圖檔被下載')
    })

    it('test itemId: 同一輪清單內與較前之項僅大小寫不同者視同不能作檔名, 不寫任何檔、不下載圖檔而列failed, 較前者照常, 各輪一致', async function() {
        let c = initCase('caseDup')
        let cwa = useCwa(srv)
        //預設funDownload由末筆往前處理, 故較前者為末筆之abc; ABD與其他項不重複
        cwa.rows = ['ABC', 'Abc', 'ABD', 'abc'].map((loc, i) => getRow(115 + i, '', loc))
        let failed = sortById(_.flatten(['ABC', 'Abc'].map((id) => failedOf('add', id))))
        let result = treeOfPics('ABD', 'abc')
        let isNew = (v) => !v.startsWith('114199/') && !v.startsWith('a/')

        let numReqs = srv.reqs.length
        let r1 = await run(c.fds, { keyId: 'location' })
        assert.strict.deepEqual({ ...r1.res, failed: sortById(r1.res.failed) }, resOf({ add: ['abc', 'ABD'], failed }))
        assert.strict.deepEqual(msgsError(r1), [msgName])
        assert.strict.deepEqual(r1.attime, ['ABD.json', 'abc.json'])
        assert.strict.deepEqual(r1.current, { 114117: '5.2', 114118: '5.3' })
        assert.strict.deepEqual(r1.result.filter(isNew), result)
        assert.strict.deepEqual(srv.reqs.length - numReqs, 8, '僅合格2項之圖檔被下載')

        let r2 = await run(c.fds, { keyId: 'location' })
        assert.strict.deepEqual({ ...r2.res, failed: sortById(r2.res.failed) }, resOf({ failed, same: 2 }))
        assert.strict.deepEqual(r2.current, r1.current)
        assert.strict.deepEqual(r2.result, r1.result)
        assert.strict.deepEqual(srv.reqs.length - numReqs, 8, '未變更者不重新下載')
    })

    it('test itemId: 自訂funDownload之清單內僅大小寫不同者, 預設funAdd與funModify亦列failed且不覆蓋較前者之結果', async function() {
        let c = initCase('caseDupCustom')
        let first = getItem('Key', eq114116)
        let numReqs = srv.reqs.length
        let r1 = await run(c.fds, { funGetCurrent: async() => [getItem('KEY')], funDownload: async() => [first, getItem('key'), { ...getItem('KEY'), ml: '9.9' }] })
        assert.strict.deepEqual({ ...r1.res, failed: sortById(r1.res.failed) }, resOf({ add: ['Key'], failed: sortById([...failedOf('add', 'key'), ...failedOf('modify', 'KEY')]) }))
        assert.strict.deepEqual(msgsError(r1), [msgName])
        assert.strict.deepEqual(r1.result.filter((v) => v.toLowerCase().startsWith('key')), treeOfPics('Key'))
        assert.strict.deepEqual(srv.reqs.length - numReqs, 4)
    })

    it('test itemId: 主鍵值為數字者字串化後與較前之項僅大小寫不同時, 亦列failed且不覆蓋較前者之結果', async function() {
        let c = initCase('caseDupNumber')
        let numReqs = srv.reqs.length
        let r1 = await run(c.fds, { funGetCurrent: async() => [], funDownload: async() => [getItem('1E+21', eq114116), getItem(1e21)] })
        assert.strict.deepEqual(r1.res, resOf({ add: ['1E+21'], failed: failedOf('add', 1e21) }))
        assert.strict.deepEqual(msgsError(r1), [msgName])
        assert.strict.deepEqual(r1.result.filter((v) => v.toLowerCase().startsWith('1e+21')), treeOfPics('1E+21'))
        assert.strict.deepEqual(srv.reqs.length - numReqs, 4)
    })

    it('test itemId: 逐字元轉小寫後相同之主鍵值視為僅大小寫不同(含字尾之希臘字母Σ、ß與ẞ), 較前者照常而較後者列failed', async function() {
        let c = initCase('caseDupFold')
        let cwa = useCwa(srv)
        //預設funDownload由末筆往前處理
        cwa.rows = ['\u1e9e', '\u00df', '\u03b1\u03c3', '\u0391\u03a3'].map((loc, i) => getRow(115 + i, '', loc))
        let r = await run(c.fds, { keyId: 'location' })
        let failed = sortById(_.flatten(['\u1e9e', '\u03b1\u03c3'].map((id) => failedOf('add', id))))
        assert.strict.deepEqual({ ...r.res, failed: sortById(r.res.failed) }, resOf({ add: ['\u0391\u03a3', '\u00df'], failed }))
        assert.strict.deepEqual(msgsError(r), [msgName])
        assert.strict.deepEqual(r.attime, ['\u00df.json', '\u0391\u03a3.json'])
        assert.strict.deepEqual(r.current, { 114116: '5.1', 114118: '5.3' })
    })

    //funsRecord, 只記錄呼叫之主鍵值之逐項處理函數
    let funsRecord = (calls) => {
        let fun = (mode, key) => async(v) => {
            calls.push(`${mode}:${v[key]}`)
        }
        return (key) => ({ funAdd: fun('add', key), funModify: fun('modify', key), funRemove: fun('remove', key) })
    }

    it('test itemId: 自訂之funAdd、funModify不收到主鍵值不能作檔名或與較前之項僅大小寫不同之項(該項列failed), 自訂之funRemove仍收到', async function() {
        let c = initCase('customFuns')
        let calls = []
        let items = [getItem('good'), getItem('a.'), getItem('GOOD'), { ...getItem('x:y'), ml: '9.9' }, { ...getItem('edit'), ml: '9.9' }]
        let r = await run(c.fds, {
            ...funsRecord(calls)('id'),
            funGetCurrent: async() => [getItem('x:y'), getItem('edit'), getItem('CON'), getItem('b ')],
            funDownload: async() => items,
        })
        assert.strict.deepEqual(calls.sort(), ['add:good', 'modify:edit', 'remove:CON', 'remove:b '])
        assert.strict.deepEqual(_.mapValues(r.res.success, (v) => _.sortBy(v)), { add: ['good'], modify: ['edit'], remove: ['CON', 'b '] })
        assert.strict.deepEqual(sortById(r.res.failed), sortById([...expectFailed('add', ['a.', 'GOOD']), ...expectFailed('modify', ['x:y'])]))
        assert.strict.deepEqual(msgsError(r), [msgName])
    })

    it('test itemId: 舊版所留而主鍵值不能作檔名之項內容未變時, 於他項全部成功之輪仍留在fdDwCurrent, 下輪無差異', async function() {
        let c = initCase('keepBad')
        let cwa = useCwa(srv)
        cwa.rows = [getRow(115, '', 'a.'), getRow(116, '', 'b')]
        let [old] = parseData({ data: cwa.rows })
        fs.writeFileSync(`${c.fds.fdDwCurrent}/a..json`, JSON.stringify(old), 'utf8')
        let calls = []
        let opt = { keyId: 'location', ...funsRecord(calls)('location') }

        let r1 = await run(c.fds, opt)
        assert.strict.deepEqual(r1.res, resOf({ add: ['b'], same: 1 }))
        assert.strict.deepEqual(fs.readdirSync(c.fds.fdDwCurrent).sort(), ['a..json', 'b.json'])
        assert.strict.deepEqual(JSON.parse(fs.readFileSync(`${c.fds.fdDwCurrent}/a..json`, 'utf8')), old)

        let r2 = await run(c.fds, opt)
        assert.strict.deepEqual(r2.res, resOf({ msgCancel: 'no difference', same: 2 }))
        assert.strict.deepEqual(calls, ['add:b'])
    })

    it('test itemId: 自訂funDownload對主鍵值不能作檔名之項寫出數據檔時, 該檔不進入fdDwCurrent, 該項每輪列failed而不呼叫自訂之funAdd', async function() {
        let c = initCase('noMoveBad')
        let calls = []
        let items = [getItem('a.'), getItem('b')]
        for (let i = 0; i < 2; i++) {
            let r = await run(c.fds, { ...funsRecord(calls)('id'), funDownload: funDownloadOf(c.fds, ...items) })
            assert.strict.deepEqual(r.attime, ['a..json', 'b.json'])
            assert.strict.deepEqual(r.res, resOf({ add: i === 0 ? ['b'] : [], failed: failedOf('add', 'a.'), same: i }))
            assert.strict.deepEqual(fs.readdirSync(c.fds.fdDwCurrent), ['b.json'])
        }
        assert.strict.deepEqual(calls, ['add:b'])
    })

    it('test itemId: 前次之項改為另一種大小寫時, 舊項刪除、新項新增, 下輪無差異', async function() {
        let c = initCase('caseRename')
        let cwa = useCwa(srv)
        cwa.rows = [getRow(115, '', 'abc')]
        await run(c.fds, { keyId: 'location' })
        cwa.rows = [getRow(115, '', 'ABC')]
        let r1 = await run(c.fds, { keyId: 'location' })
        assert.strict.deepEqual(r1.res, resOf({ add: ['ABC'], remove: ['abc'] }))
        assert.strict.deepEqual(fs.readdirSync(c.fds.fdDwCurrent), ['ABC.json'])
        assert.strict.deepEqual(r1.result.filter((v) => v.toLowerCase().startsWith('abc')), treeOfPics('ABC'))
        let r2 = await run(c.fds, { keyId: 'location' })
        assert.strict.deepEqual(r2.res, resOf({ msgCancel: 'no difference', same: 1 }))
    })

    it('test itemId: 部分項目失敗之輪, 列為成功之新增與變更項皆已更新至fdDwCurrent, 無未套用之紀錄', async function() {
        let c = initCase('moved')
        let cwa = useCwa(srv)
        let locs = ['good', 'a.b', '..c', 'x:y', 'CON.1', 'a.', long(250), long(251)]
        cwa.rows = locs.map((loc, i) => getRow(115 + i, '', loc))
        let r = await run(c.fds, { keyId: 'location' })
        assert.strict.deepEqual(r.res.failed.length, 4)
        assert.strict.deepEqual(fs.readdirSync(c.fds.fdDwCurrent).sort(), r.res.success.add.map((id) => `${id}.json`).sort())
        assert.strict.deepEqual(r.res.success.add.length, 4)
        assert.strict.deepEqual(r.evsAll.filter((v) => v.event === 'move-data-to-current'), [])
    })

    //tryItem, 取得結果資料夾路徑, 拋錯者為錯誤訊息
    let tryItem = (f) => {
        try {
            return f()
        }
        catch (err) {
            return err.message
        }
    }

    //judge, 以指定平台判定各主鍵值能否刪除, 回傳getFdItem結果
    let judge = async(ids, platform) => {
        let { default: chkPath } = await import('../src/chkPath.mjs')
        return ids.map((id) => ({ id, fdItem: tryItem(() => chkPath.getFdItem('./x/fdResult', id, platform)) }))
    }

    //judgeNew, 判定各主鍵值能否寫入數據檔(isItemName)
    let judgeNew = async(ids) => {
        let { default: chkPath } = await import('../src/chkPath.mjs')
        return ids.map((id) => ({ id, ok: chkPath.isItemName('./r', id) }))
    }

    //expectJudge, 合格者getFdItem回傳fdResult/<主鍵值>, 不合格者為固定訊息
    let expectJudge = (ids, ok) => {
        return ids.map((id) => ({ id, fdItem: ok ? `./x/fdResult/${id}` : msgName }))
    }

    it('test itemId: 刪除時, 僅Windows禁用之字元(冒號、< > " | ? *、控制字元)於platform為win32時不合格, 於其他平台合格', async function() {
        assert.strict.deepEqual(await judge(idsWin, 'win32'), expectJudge(idsWin, false))
        for (let platform of ['linux', 'darwin']) {
            assert.strict.deepEqual(await judge(idsWin, platform), expectJudge(idsWin, true))
        }
    })

    it('test itemId: 刪除時, 平台未給時取執行平台', async function() {
        let isOther = process.platform !== 'win32'
        assert.strict.deepEqual(await judge(idsWin), expectJudge(idsWin, isOther))
        assert.strict.deepEqual(await judge(idsWin, undefined), expectJudge(idsWin, isOther))
    })

    it('test itemId: 刪除時, 尾端之點或空白、保留裝置名與非禁用之符號各平台皆合格', async function() {
        let ids = [...idsLegit, ...idsOdd]
        for (let platform of ['win32', 'linux', undefined]) {
            assert.strict.deepEqual(await judge(ids, platform), expectJudge(ids, true))
        }
    })

    it('test itemId: 寫入數據檔時, 不能作Windows檔名、保留裝置名、以點或空白結尾與過長者不合格, 不依執行平台', async function() {
        let idsNo = [...idsNever, ...idsWin, ...idsOdd, long(251), long(300)]
        let idsYes = [...idsLegit, 114115, long(250), 'x'.repeat(249) + '字']
        let platformOri = Object.getOwnPropertyDescriptor(process, 'platform')
        try {
            for (let platform of ['win32', 'linux', 'darwin']) {
                Object.defineProperty(process, 'platform', { ...platformOri, value: platform })
                assert.strict.deepEqual(await judgeNew(idsNo), idsNo.map((id) => ({ id, ok: false })))
                assert.strict.deepEqual(await judgeNew(idsYes), idsYes.map((id) => ({ id, ok: true })))
            }
        }
        finally {
            Object.defineProperty(process, 'platform', platformOri)
        }
    })

    it('test itemId: 刪除時, 空字串、.、..、含/、反斜線與NUL者各平台皆不合格', async function() {
        for (let platform of ['win32', 'linux', undefined]) {
            assert.strict.deepEqual(await judge(idsNever, platform), expectJudge(idsNever, false))
        }
    })

    it('test itemId: 非字串之主鍵值先字串化再判定', async function() {
        let { default: chkPath } = await import('../src/chkPath.mjs')
        let cases = [
            [114115, './x/fdResult/114115'],
            [0, './x/fdResult/0'],
            [-1.5, './x/fdResult/-1.5'],
            [NaN, './x/fdResult/NaN'],
            [10n, './x/fdResult/10'],
            [true, './x/fdResult/true'],
            [null, './x/fdResult/null'],
            [undefined, './x/fdResult/undefined'],
            [['a'], './x/fdResult/a'],
        ]
        assert.strict.deepEqual(cases.map(([id]) => [id, chkPath.getFdItem('./x/fdResult', id)]), cases)
        assert.strict.deepEqual(cases.map(([id]) => chkPath.isItemName('./r', id)), cases.map(() => true))
        assert.throws(() => chkPath.getFdItem('./x/fdResult', ['a/b']), { message: msgName })
        assert.strict.deepEqual(chkPath.isItemName('./r', ['..']), false)
    })

    it('test itemId: isItemName僅於主鍵值可作為資料夾內之單一項目名稱時為true', async function() {
        let { default: chkPath } = await import('../src/chkPath.mjs')
        let cases = [
            ['./r', 'a', true],
            ['./r', 114115, true],
            ['./r', '..a', true],
            ['./r', '', false],
            ['./r', '.', false],
            ['./r', '..', false],
            ['./r', 'a/b', false],
            ['./r', 'a\0b', false],
        ]
        if (process.platform === 'win32') {
            cases.push(['C:', '114115', false]) //磁碟機相對路徑, 組出之路徑落在磁碟根目錄
        }
        let r = cases.map(([fd, id]) => [fd, id, chkPath.isItemName(fd, id)])
        assert.strict.deepEqual(r, cases)
    })

    it('test itemId: getFdItem回傳fdResult/<主鍵值>, 不合格者以固定訊息拋錯且不回顯主鍵值', async function() {
        let { default: chkPath } = await import('../src/chkPath.mjs')
        assert.strict.deepEqual(chkPath.getFdItem('./x/fdResult', '114115'), './x/fdResult/114115')
        assert.strict.deepEqual(chkPath.getFdItem('./x/fdResult', 114117), './x/fdResult/114117')
        let rs = ['', ...idsBad, 'secret/id'].map((id) => {
            try {
                chkPath.getFdItem('./x/fdResult', id)
                return 'no error'
            }
            catch (err) {
                return err.message
            }
        })
        assert.strict.deepEqual(rs, rs.map(() => msgName))
    })

    it('test itemId: fdResult與fdDwAttime僅於相同或互相包含時被拒(依實際位置判定, 不比字串前綴), 兩方向皆驗', async function() {
        //base之下為兩受檢路徑之相對基準, 另五個資料夾置於base之外(other)互不重疊, 使拒絕與否只由受檢之兩路徑決定
        let base = `${fdRoot}/overlapCases/base`
        let other = `${fdRoot}/overlapCases/other`
        let cases = [
            ['./r', './r', true],
            ['./r', './r/', true],
            ['./r', './r/a', true],
            ['./r', './r/a/b', true],
            ['./r', './r/..a', true],
            ['./r', './r/...', true],
            ['./r', './', true],
            ['./r', './r/..', true],
            ['./r', './r2', false],
            ['./r', './r/../r2/a', false],
            ['./r', './r2/..a', false],
        ]
        //join, 保留尾端分隔與..之字面寫法(path.join會抹除)
        let join = (v) => `${base}/${v}`
        let check = async(a, b) => {
            fs.rmSync(`${fdRoot}/overlapCases`, { recursive: true, force: true })
            let fds = _.fromPairs(_.map(['fdTagRemove', 'fdDwCurrent', 'fdResultTemp', 'fdTaskCpActualSrc', 'fdTaskCpSrc'], (k) => [k, `${other}/${k}`]))
            let ev = null
            try {
                ev = await WDwdataTweq(dayStart, dayEnd, { ...fds, fdResult: join(a), fdDwAttime: join(b), useShowLog: false, funDownload: async() => [] })
            }
            catch (err) {
                return { rejected: true, msg: err.message, created: fs.existsSync(`${fdRoot}/overlapCases`) }
            }
            await new Promise((resolve) => ev.on('end', resolve))
            return { rejected: false, msg: '', created: true }
        }
        let want = (a, b, hit) => {
            //名稱...於Windows不能建立, 先以名稱拒絕(R-OPT-02)
            let key = a.endsWith('/...') ? 'fdResult' : (b.endsWith('/...') ? 'fdDwAttime' : null)
            if (process.platform === 'win32' && key !== null) {
                return { rejected: true, msg: `invalid opt.${key}: must not contain a name that is reserved on Windows or ends with a dot or space`, created: false }
            }
            return hit
                ? { rejected: true, msg: msgOverlap, created: false }
                : { rejected: false, msg: '', created: true }
        }
        for (let [a, b, hit] of cases) {
            assert.strict.deepEqual([a, b, await check(a, b)], [a, b, want(a, b, hit)])
            assert.strict.deepEqual([b, a, await check(b, a)], [b, a, want(b, a, hit)])
        }
        fs.rmSync(`${fdRoot}/overlapCases`, { recursive: true, force: true })
    })

    it('test itemId: 路徑段含NUL字元之資料夾設定由選項檢測拒絕, 不因經..消去而放行, 亦不建立資料夾', async function() {
        let base = `${fdRoot}/nulCases`
        let fds = _.fromPairs(_.map(['fdTagRemove', 'fdDwAttime', 'fdDwCurrent', 'fdResult', 'fdResultTemp', 'fdTaskCpActualSrc', 'fdTaskCpSrc'], (k) => [k, `${base}/${k}`]))
        for (let k of ['fdDwAttime', 'fdResult']) {
            let v = `${base}/x\0/../data/cur`
            await assert.rejects(WDwdataTweq(dayStart, dayEnd, { ...fds, [k]: v, useShowLog: false, funDownload: async() => [] }), { message: `invalid opt.${k}: must not contain a NUL character` })
        }
        assert.strict.deepEqual(fs.existsSync(base), false)
    })

    it('test itemId: 主鍵值合格而組出之路徑不在fdResult內時(fdResult為磁碟機相對路徑)以固定訊息拋錯', async function() {
        if (process.platform !== 'win32') {
            this.skip() //磁碟機相對路徑僅Windows有
        }
        let { default: chkPath } = await import('../src/chkPath.mjs')
        assert.throws(() => chkPath.getFdItem('C:', '114115'), { message: msgInside })
    })

})
