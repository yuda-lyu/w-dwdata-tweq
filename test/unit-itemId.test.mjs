import fs from 'fs'
import _ from 'lodash-es'
import assert from 'assert'
import fakeWebServer from './lib/fakeWebServer.mjs'
import genEq, { eq114115, eq114116, eq114116m } from './lib/genEqs.mjs'
import { treeOfPics, restoreAll, cleanRoot, initFolders, readHash, run, failedOf, funDownloadOf, getRow, useCwa } from './lib/runTools.mjs'


//規格(sgud/rule/rulebook.md第3節R-FSE-07): 預設funRemove、funAdd與funModify組出結果資料夾路徑前, 主鍵值字串化後須非空、非'.'與'..'、不含'/'、反斜線與NUL,
//Windows另不得含冒號(平台以參數注入, 預設執行平台; 尾端之點或空白與保留裝置名不另拒),
//且組出之路徑須嚴格位於fdResult內; 不符者該項列failed(固定訊息, 不回顯主鍵值)、不動任何檔案、不下載圖檔; 正常主鍵值照舊
//預設funDownload以同一口徑判定主鍵值, 不符者不寫任何檔而仍列入清單, 由逐項函數列failed, 本輪不取消
//各案之fdResult置於夾具outer/mid之下, outer內另放置旁證檔案與資料夾
describe('itemId', function() {

    //fdRoot, 本檔測試資料夾
    let fdRoot = './test/_tmp/itemId'

    let msgName = 'invalid primary key value: must be a single file or folder name'
    let msgInside = 'invalid primary key value: result folder must be strictly inside fdResult'

    //idsBad, 不能作為單一名稱之主鍵值(空字串者排程器於比對階段即拒絕, 另以chkPath驗)
    let idsBad = ['..', '.', 'a/b', 'a\\b', '../sibling', '..\\sibling', 'a\0b']

    //idsColon, Windows上不合格之含冒號主鍵值: 一般寫法, 以及以同層既有項目114199組成之資料流寫法
    let idsColon = ['x:y', 'x:y:z', '114199::$INDEX_ALLOCATION', '114199:$I30:$INDEX_ALLOCATION']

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

    //testModify, 預設funModify: ids各項與正常項114116皆有變更; ids各項列failed、不下載圖檔且不動任何檔案
    let testModify = async(tag, ids) => {
        let c = initCase(tag)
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

    it('test itemId: Windows上預設funAdd對含冒號之主鍵值逐項列failed且不下載圖檔, fdResult內他項與其上層不變, 正常主鍵值照常產生', async function() {
        if (process.platform !== 'win32') {
            this.skip() //其他平台冒號為合法檔名字元
        }
        await testAdd('colonAdd', idsColon)
    })

    it('test itemId: Windows上預設funModify對含冒號之主鍵值逐項列failed且不下載圖檔, fdResult內他項與其上層不變, 正常主鍵值照常更新', async function() {
        if (process.platform !== 'win32') {
            this.skip() //其他平台冒號為合法檔名字元
        }
        await testModify('colonModify', idsColon)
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

    it('test itemId: Windows上預設funDownload對含冒號之主鍵值不寫任何檔, 本輪不取消, 該項列failed、他項照常', async function() {
        if (process.platform !== 'win32') {
            this.skip() //其他平台冒號為合法檔名字元
        }
        await testDownload('downloadColon', ['x:y', 'x:y:z', 'loc-good::$INDEX_ALLOCATION', 'loc-good:$I30:$INDEX_ALLOCATION'])
    })

    it('test itemId: 含冒號之名稱僅於platform為win32時不合格, 平台預設取執行平台, 尾端之點或空白與保留裝置名不另拒', async function() {
        let { default: chkPath } = await import('../src/chkPath.mjs')
        let withColon = [...idsColon, ':y', 'x:']
        let allOf = (v) => withColon.map(() => v)
        _.each(['linux', 'darwin'], (platform) => {
            assert.strict.deepEqual(withColon.map((id) => chkPath.isLocalEntry(id, platform)), allOf(true))
            assert.strict.deepEqual(chkPath.isItemName('./r', 'x:y', platform), true)
            assert.strict.deepEqual(chkPath.getFdItem('./x/fdResult', 'x:y', platform), './x/fdResult/x:y')
        })
        assert.strict.deepEqual(withColon.map((id) => chkPath.isLocalEntry(id, 'win32')), allOf(false))
        assert.strict.deepEqual(chkPath.isItemName('./r', 'x:y', 'win32'), false)
        assert.throws(() => chkPath.getFdItem('./x/fdResult', 'x:y', 'win32'), { message: msgName })
        //未給platform時取執行平台
        let isOther = process.platform !== 'win32'
        assert.strict.deepEqual(chkPath.isLocalEntry('x:y'), isOther)
        assert.strict.deepEqual(chkPath.isItemName('./r', 'x:y'), isOther)
        if (isOther) {
            assert.strict.deepEqual(chkPath.getFdItem('./x/fdResult', 'x:y'), './x/fdResult/x:y')
        }
        else {
            assert.throws(() => chkPath.getFdItem('./x/fdResult', 'x:y'), { message: msgName })
        }
        //其他名稱規則不分平台
        _.each(['linux', 'win32'], (platform) => {
            assert.strict.deepEqual(['', '.', '..', 'a/b', 'a\\b', 'a\0b'].map((id) => chkPath.isLocalEntry(id, platform)), [false, false, false, false, false, false])
            assert.strict.deepEqual(['a.', 'a ', 'CON', 'nul', '..a'].map((id) => chkPath.isLocalEntry(id, platform)), [true, true, true, true, true])
        })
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

    it('test itemId: isEntry僅收非空、非.與..、不含/、反斜線與NUL之字串', async function() {
        let { default: chkPath } = await import('../src/chkPath.mjs')
        let cases = [
            ['', false],
            ['.', false],
            ['..', false],
            ['a/b', false],
            ['/', false],
            ['a\\b', false],
            ['\\', false],
            ['a\0b', false],
            ['a', true],
            ['114115', true],
            ['..a', true],
            ['a..', true],
            ['...', true],
            [' ', true],
        ]
        let r = cases.map(([k]) => [k, chkPath.isEntry(k)])
        assert.strict.deepEqual(r, cases)
        assert.strict.deepEqual([114115, null, undefined, {}].map((v) => chkPath.isEntry(v)), [false, false, false, false])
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

    it('test itemId: isInside僅於嚴格位於資料夾內時為true(以path.relative判定, 不比字串前綴)', async function() {
        let { default: chkPath } = await import('../src/chkPath.mjs')
        let cases = [
            ['./r', './r', false],
            ['./r', './r/', false],
            ['./r', './r/a', true],
            ['./r', './r/a/b', true],
            ['./r', './r/..a', true],
            ['./r', './r/...', true],
            ['./r', './', false],
            ['./r', './r/..', false],
            ['./r', './r2', false],
            ['./r', './r/../r2/a', false],
        ]
        let r = cases.map(([a, b]) => [a, b, chkPath.isInside(a, b)])
        assert.strict.deepEqual(r, cases)
    })

    it('test itemId: 主鍵值合格而組出之路徑不在fdResult內時(fdResult為磁碟機相對路徑)以固定訊息拋錯', async function() {
        if (process.platform !== 'win32') {
            this.skip() //磁碟機相對路徑僅Windows有
        }
        let { default: chkPath } = await import('../src/chkPath.mjs')
        assert.throws(() => chkPath.getFdItem('C:', '114115'), { message: msgInside })
    })

})
