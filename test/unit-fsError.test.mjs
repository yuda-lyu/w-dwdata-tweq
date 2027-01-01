import './lib/netGuard.mjs'
import fs from 'fs'
import path from 'path'
import _ from 'lodash-es'
import assert from 'assert'
import WDwdataTweq from '../src/WDwdataTweq.mjs'
import downloadPics from '../src/downloadPics.mjs'
import fakeWebServer from './lib/fakeWebServer.mjs'
import genEq, { eq114115, eq114116, eq114116m } from './lib/genEqs.mjs'
import { dayStart, dayEnd, treeOfPics, unlinkLink, addUndo, restoreAll, cleanRoot, mkJunction, mkMountJunction, rmMountJunction, addLink, isPath, isUnder, mockFail, mockFailReal, beforeCall, initFolders as initFoldersAt, mkOutside, readTree, readHash, seedCurrent, seedResult, funDownloadOf, run, runCapture, assertFixedErr, failedOf, evsItemFail, resOf, idsCalled, getRow, useCwa as useCwaAt } from './lib/runTools.mjs'


//規格(sgud/rule/rulebook.md第3節):
//1. wsemi之檔案函數(fsCleanFolder、fsDeleteFolder、fsCreateFolder)失敗時回傳{ error }而不拋錯, 預設處理函數須檢查回傳, 有error即拋出固定訊息之錯誤(不帶路徑與原錯誤訊息, 原錯誤帶系統錯誤碼者帶出):
//   逐項函數(預設funRemove、funAdd、funModify)拋錯: 該項列failed、不進fdDwCurrent, 下輪重試, 排除原因後成功
//   階段函數(預設funDownload)拋錯: 取消本輪, 不逐項處理, fdDwCurrent維持前次內容
//2. 預設funRemove: 目標不存在視為已刪除; 是資料夾則刪除; 存在而非實體資料夾(檔案、符號連結、junction, 含掛載點型junction)者列failed, 不跟隨連結刪除; 預設funAdd與funModify遇此類目標亦列failed且不下載
//   目標型別之查詢(lstat與核對實際位置)失敗者以固定訊息'failed to check result folder'列failed, 不論stat是否可取得; 查詢之間目標已消失者視為不存在
//   任務紀錄資料夾(fdTaskCpActualSrc、fdTaskCpSrc)無法使用時建構即以固定訊息reject, 不進行偵測(依賴之行為, w-data-scheduler 1.0.80起, R-FSE-04)
//3. 預設funDownload於寫檔前清空fdDwAttime: 移出下載區間之項只判刪除一次, 其舊檔不留於fdDwCurrent; 下載失敗或無數據之輪不同步, fdDwCurrent維持前次內容
//4. 預設funAdd與funModify先於fdResultTemp下載與裁切, 全部成功後才以改名替換fdResult/<主鍵值>(下載、裁切與替換之失敗案另見unit-renew.test.mjs)
//各失敗原因以真實檔案系統狀況製造(目的位置被檔案或連結占用); 難以決定性製造者(建立、改名、清空、刪除、查詢或寫入被拒)以fs之替身對指定路徑拋出系統錯誤
//不連外部網站: funDownload為預設者以fetch之替身回覆氣象署端回應, 圖檔請求轉至本機假伺服器, 其餘網址一律拋錯
describe('fsError', function() {

    //fdRoot, 本檔測試資料夾
    let fdRoot = './test/_tmp/fsError'

    let idA = eq114115.id
    let idB = eq114116.id

    //srv, 假HTTP伺服器, 供下載地震圖檔, port給0由系統指派
    let srv = null

    //eqA, eqB, eqBm, 地震數據, 圖檔網址指向假伺服器; eqBm為eqB之變更版本
    let eqA = null
    let eqB = null
    let eqBm = null

    before(async function() {
        srv = await fakeWebServer()
        eqA = genEq(srv.urlBase, eq114115)
        eqB = genEq(srv.urlBase, eq114116)
        eqBm = genEq(srv.urlBase, eq114116m)
    })

    afterEach(restoreAll)

    after(async function() {
        await srv.close()
        cleanRoot(fdRoot)
    })

    //initFolders, 各測試使用獨立資料夾
    let initFolders = (tag) => {
        return initFoldersAt(`${fdRoot}/${tag}`)
    }

    //getOutside, 於測試資料夾內另建一個不屬任何工作資料夾之資料夾(內含keep.txt), 供作為連結目標
    let getOutside = (tag) => {
        return mkOutside(`${fdRoot}/${tag}/outside`)
    }

    //evsCancel, 主階段無可處理而取消時預期之紀錄
    let evsCancel = (msg) => {
        return [{ type: 'info', event: 'cancel-stage-main', msg }]
    }

    //evsCancelDownload, 下載階段拋錯時預期之紀錄: 取消本輪; code為造成該錯誤之系統錯誤碼, 未給即原錯誤無代碼而紀錄不得有code欄位
    let evsCancelDownload = (msg, code) => {
        return [
            { type: 'error', event: 'proc-callfun-download', ...(code === undefined ? {} : { code }), msg },
            { type: 'info', event: 'cancel-stage-main', msg: 'error at proc-callfun-download' },
            { type: 'info', event: 'cancel-stage-beforeEnd', msg: 'error at proc-callfun-download' },
        ]
    }

    describe('預設funAdd', function() {

        it('test fsError: 結果資料夾位置被檔案占用時, 該項列failed、不進fdDwCurrent且該檔保留, 其餘項照常, 排除後下輪成功', async function() {
            let fds = initFolders('addOccupied')
            fs.writeFileSync(`${fds.fdResult}/${idB}`, 'occupied', 'utf8')

            let r1 = await runCapture(fds, { funDownload: funDownloadOf(fds, eqA, eqB) })
            assert.strict.deepEqual(r1.res, resOf({ add: [idA], failed: failedOf('add', idB) }))
            assert.strict.deepEqual(r1.evs, evsItemFail('add', idB, 'failed to create result folder'))
            assert.strict.deepEqual(r1.current, { [idA]: eqA.ml })
            assert.strict.deepEqual(r1.result, [...treeOfPics(idA), idB].sort())
            assertFixedErr(r1.errs, 'failed to create result folder', undefined, idB)

            fs.rmSync(`${fds.fdResult}/${idB}`)
            let r2 = await run(fds, { funDownload: funDownloadOf(fds, eqA, eqB) })
            assert.strict.deepEqual(r2.res, resOf({ add: [idB], same: 1 }))
            assert.strict.deepEqual(r2.evs, [])
            assert.strict.deepEqual(r2.current, { [idA]: eqA.ml, [idB]: eqB.ml })
            assert.strict.deepEqual(r2.result, treeOfPics(idA, idB))
        })

        it('test fsError: 結果資料夾位置為連結時, 該項列failed且不經連結寫入其目標, 排除後下輪成功', async function() {
            let fds = initFolders('addJunction')
            let fdOut = getOutside('addJunction')
            mkJunction(fdOut, `${fds.fdResult}/${idA}`)

            let r1 = await run(fds, { funDownload: funDownloadOf(fds, eqA) })
            assert.strict.deepEqual(r1.res, resOf({ failed: failedOf('add', idA) }))
            assert.strict.deepEqual(r1.evs, evsItemFail('add', idA, 'failed to create result folder'))
            assert.strict.deepEqual(r1.current, {})
            assert.strict.deepEqual(r1.result, [`${idA}@`])
            assert.strict.deepEqual(readTree(fdOut), ['keep.txt'])

            unlinkLink(`${fds.fdResult}/${idA}`)
            let r2 = await run(fds, { funDownload: funDownloadOf(fds, eqA) })
            assert.strict.deepEqual(r2.res, resOf({ add: [idA] }))
            assert.strict.deepEqual(r2.result, treeOfPics(idA))
        })

        it('test fsError: 結果資料夾位置為掛載點型junction時, 該項列failed且不下載圖檔、不經連結寫入其目標, 移除連結後下輪成功', async function() {
            let fds = initFolders('addMount')
            let fdOut = getOutside('addMount')
            let fp = `${fds.fdResult}/${idA}`
            if (!mkMountJunction(fdOut, fp)) {
                this.skip() //僅Windows可建掛載點型junction
            }
            let numReqs = srv.reqs.length

            let r1 = await run(fds, { funDownload: funDownloadOf(fds, eqA) })
            assert.strict.deepEqual(r1.res, resOf({ failed: failedOf('add', idA) }))
            assert.strict.deepEqual(r1.evs, evsItemFail('add', idA, 'failed to create result folder'))
            assert.strict.deepEqual(r1.current, {})
            assert.strict.deepEqual(r1.result, [`${idA}/`, `${idA}/keep.txt`])
            assert.strict.deepEqual(readTree(fdOut), ['keep.txt'])
            assert.strict.deepEqual(isPath(fs.realpathSync.native(fp), fdOut), true, '連結仍指向原目標')
            assert.strict.deepEqual(srv.reqs.length, numReqs, '不下載圖檔')

            rmMountJunction(fp)
            let r2 = await run(fds, { funDownload: funDownloadOf(fds, eqA) })
            assert.strict.deepEqual(r2.res, resOf({ add: [idA] }))
            assert.strict.deepEqual(r2.result, treeOfPics(idA))
            assert.strict.deepEqual(readTree(fdOut), ['keep.txt'])
        })

        it('test fsError: 判定目標型別之查詢失敗時, 該項列failed且不下載, 錯誤為固定訊息帶code', async function() {
            let fds = initFolders('addStatKind')
            seedResult(fds, idA)
            let n = 0
            let m = mockFail('lstatSync', (p) => isPath(p, `${fds.fdResult}/${idA}`) && ++n === 2, 'EACCES', 1) //第1次為存在查詢, 第2次為型別判定
            let numReqs = srv.reqs.length

            let r1 = await runCapture(fds, { funDownload: funDownloadOf(fds, eqA) })
            assert.strict.deepEqual(m.hit(), 1)
            assert.strict.deepEqual(r1.res, resOf({ failed: failedOf('add', idA) }))
            assert.strict.deepEqual(r1.evs, evsItemFail('add', idA, 'failed to check result folder', 'EACCES'))
            assertFixedErr(r1.errs, 'failed to check result folder', 'EACCES', idA)
            assert.strict.deepEqual(r1.result, [`${idA}/`, `${idA}/old.txt`])
            assert.strict.deepEqual(srv.reqs.length, numReqs, '不下載圖檔')
        })

        it('test fsError: 判定目標型別時lstat與stat皆被拒, 該項列failed且不下載, 錯誤為固定訊息帶code', async function() {
            let fds = initFolders('addStatBoth')
            seedResult(fds, idA)
            let fd = `${fds.fdResult}/${idA}`
            let n = 0
            let m = mockFail('lstatSync', (p) => isPath(p, fd) && ++n === 2, 'EACCES', 1) //第1次為存在查詢, 第2次為型別判定
            mockFail('statSync', fd, 'EACCES')
            let numReqs = srv.reqs.length

            let r1 = await runCapture(fds, { funDownload: funDownloadOf(fds, eqA) })
            assert.strict.deepEqual(m.hit(), 1)
            assert.strict.deepEqual(r1.res, resOf({ failed: failedOf('add', idA) }))
            assert.strict.deepEqual(r1.evs, evsItemFail('add', idA, 'failed to check result folder', 'EACCES'))
            assertFixedErr(r1.errs, 'failed to check result folder', 'EACCES', idA)
            assert.strict.deepEqual(r1.result, [`${idA}/`, `${idA}/old.txt`])
            assert.strict.deepEqual(srv.reqs.length, numReqs, '不下載圖檔')
        })

        it('test fsError: 目標為指向同層他資料夾之掛載點型junction時, 該項列failed且不下載圖檔、不經連結寫入其目標', async function() {
            let fds = initFolders('addMountSibling')
            let fdSib = mkOutside(`${fds.fdResult}/sibling`)
            if (!mkMountJunction(fdSib, `${fds.fdResult}/${idA}`)) {
                this.skip() //僅Windows可建掛載點型junction
            }
            let numReqs = srv.reqs.length

            let r1 = await run(fds, { funDownload: funDownloadOf(fds, eqA) })
            assert.strict.deepEqual(r1.res, resOf({ failed: failedOf('add', idA) }))
            assert.strict.deepEqual(r1.evs, evsItemFail('add', idA, 'failed to create result folder'))
            assert.strict.deepEqual(readTree(fdSib), ['keep.txt'])
            assert.strict.deepEqual(srv.reqs.length, numReqs, '不下載圖檔')
        })

        it('test fsError: 僅建立暫存資料夾失敗(一次性EPERM)時, 該項列failed, 錯誤帶code而不帶路徑與原訊息, 下輪成功', async function() {
            let fds = initFolders('addCreate')
            let m = mockFail('mkdtempSync', `${fds.fdResultTemp}/tmp-`, 'EPERM', 1)

            let r1 = await runCapture(fds, { funDownload: funDownloadOf(fds, eqA) })
            assert.strict.deepEqual(m.hit(), 1)
            assert.strict.deepEqual(r1.res, resOf({ failed: failedOf('add', idA) }))
            assert.strict.deepEqual(r1.evs, evsItemFail('add', idA, 'failed to create temp folder', 'EPERM'))
            assert.strict.deepEqual(r1.current, {})
            assert.strict.deepEqual(r1.result, [])
            assertFixedErr(r1.errs, 'failed to create temp folder', 'EPERM', idA)

            let r2 = await run(fds, { funDownload: funDownloadOf(fds, eqA) })
            assert.strict.deepEqual(r2.res, resOf({ add: [idA] }))
            assert.strict.deepEqual(r2.result, treeOfPics(idA))
        })

        it('test fsError: 殘留之舊結果資料夾無法移開(改名被拒)時, 該項列failed且舊檔原樣保留, 排除後下輪成功且舊檔不殘留', async function() {
            let fds = initFolders('addMove')
            seedResult(fds, idA)
            let m = mockFail('renameSync', `${fds.fdResult}/${idA}`, 'EBUSY')

            let r1 = await runCapture(fds, { funDownload: funDownloadOf(fds, eqA) })
            assert.ok(m.hit() >= 1, '替身須實際被呼叫')
            assert.strict.deepEqual(r1.res, resOf({ failed: failedOf('add', idA) }))
            assert.strict.deepEqual(r1.evs, evsItemFail('add', idA, 'failed to replace result folder', 'EBUSY'))
            assert.strict.deepEqual(r1.current, {})
            assert.strict.deepEqual(r1.result, [`${idA}/`, `${idA}/old.txt`])
            assert.strict.deepEqual(readTree(fds.fdResultTemp), [])
            assertFixedErr(r1.errs, 'failed to replace result folder', 'EBUSY', idA)

            m.restore()
            let r2 = await run(fds, { funDownload: funDownloadOf(fds, eqA) })
            assert.strict.deepEqual(r2.res, resOf({ add: [idA] }))
            assert.strict.deepEqual(r2.result, treeOfPics(idA))
        })

    })

    describe('預設funModify', function() {

        it('test fsError: 結果資料夾位置被檔案占用時, 該項列failed且fdDwCurrent維持前次內容, 排除後下輪成功', async function() {
            let fds = initFolders('modifyOccupied')
            seedCurrent(fds, eqB)
            fs.writeFileSync(`${fds.fdResult}/${idB}`, 'occupied', 'utf8')

            let r1 = await run(fds, { funDownload: funDownloadOf(fds, eqBm) })
            assert.strict.deepEqual(r1.res, resOf({ failed: failedOf('modify', idB) }))
            assert.strict.deepEqual(r1.evs, evsItemFail('modify', idB, 'failed to create result folder'))
            assert.strict.deepEqual(r1.current, { [idB]: eqB.ml })
            assert.strict.deepEqual(r1.result, [idB])

            fs.rmSync(`${fds.fdResult}/${idB}`)
            let r2 = await run(fds, { funDownload: funDownloadOf(fds, eqBm) })
            assert.strict.deepEqual(r2.res, resOf({ modify: [idB] }))
            assert.strict.deepEqual(r2.current, { [idB]: eqBm.ml })
            assert.strict.deepEqual(r2.result, treeOfPics(idB))
        })

        it('test fsError: 結果資料夾位置為連結時, 該項列failed且不經連結寫入其目標, 排除後下輪成功', async function() {
            let fds = initFolders('modifyJunction')
            let fdOut = getOutside('modifyJunction')
            seedCurrent(fds, eqB)
            mkJunction(fdOut, `${fds.fdResult}/${idB}`)

            let r1 = await run(fds, { funDownload: funDownloadOf(fds, eqBm) })
            assert.strict.deepEqual(r1.res, resOf({ failed: failedOf('modify', idB) }))
            assert.strict.deepEqual(r1.evs, evsItemFail('modify', idB, 'failed to create result folder'))
            assert.strict.deepEqual(r1.current, { [idB]: eqB.ml })
            assert.strict.deepEqual(readTree(fdOut), ['keep.txt'])

            unlinkLink(`${fds.fdResult}/${idB}`)
            let r2 = await run(fds, { funDownload: funDownloadOf(fds, eqBm) })
            assert.strict.deepEqual(r2.res, resOf({ modify: [idB] }))
            assert.strict.deepEqual(r2.result, treeOfPics(idB))
        })

        it('test fsError: 結果資料夾不存在而新結果無法就位(改名持續被拒)時, 該項列failed, 排除後下輪成功', async function() {
            let fds = initFolders('modifyPlace')
            seedCurrent(fds, eqB)
            let m = mockFail('renameSync', (a, b) => isPath(b, `${fds.fdResult}/${idB}`), 'EPERM')

            let r1 = await runCapture(fds, { funDownload: funDownloadOf(fds, eqBm) })
            assert.strict.deepEqual(m.hit(), 4, '首次加重試3次')
            assert.strict.deepEqual(r1.res, resOf({ failed: failedOf('modify', idB) }))
            assert.strict.deepEqual(r1.evs, evsItemFail('modify', idB, 'failed to replace result folder', 'EPERM'))
            assert.strict.deepEqual(r1.current, { [idB]: eqB.ml })
            assert.strict.deepEqual(r1.result, [])
            assert.strict.deepEqual(readTree(fds.fdResultTemp), [])
            assertFixedErr(r1.errs, 'failed to replace result folder', 'EPERM', idB)

            m.restore()
            let r2 = await run(fds, { funDownload: funDownloadOf(fds, eqBm) })
            assert.strict.deepEqual(r2.res, resOf({ modify: [idB] }))
            assert.strict.deepEqual(r2.result, treeOfPics(idB))
        })

        it('test fsError: 舊結果資料夾無法移開(改名被拒)時, 該項列failed且舊結果保留, 排除後下輪成功', async function() {
            let fds = initFolders('modifyMove')
            seedCurrent(fds, eqB)
            seedResult(fds, idB)
            let m = mockFail('renameSync', `${fds.fdResult}/${idB}`, 'EPERM')

            let r1 = await runCapture(fds, { funDownload: funDownloadOf(fds, eqBm) })
            assert.ok(m.hit() >= 1, '替身須實際被呼叫')
            assert.strict.deepEqual(r1.res, resOf({ failed: failedOf('modify', idB) }))
            assert.strict.deepEqual(r1.evs, evsItemFail('modify', idB, 'failed to replace result folder', 'EPERM'))
            assert.strict.deepEqual(r1.current, { [idB]: eqB.ml })
            assert.strict.deepEqual(r1.result, [`${idB}/`, `${idB}/old.txt`])
            assert.strict.deepEqual(readTree(fds.fdResultTemp), [])
            assertFixedErr(r1.errs, 'failed to replace result folder', 'EPERM', idB)

            m.restore()
            let r2 = await run(fds, { funDownload: funDownloadOf(fds, eqBm) })
            assert.strict.deepEqual(r2.res, resOf({ modify: [idB] }))
            assert.strict.deepEqual(r2.current, { [idB]: eqBm.ml })
            assert.strict.deepEqual(r2.result, treeOfPics(idB))
        })

    })

    describe('downloadPics', function() {

        it('test fsError: downloadPics無法建立目的資料夾時, 拋出固定訊息之錯誤且不送出圖檔請求', async function() {
            let fds = initFolders('pics')
            let fd = `${fds.fdResult}/${idA}`
            fs.writeFileSync(fd, 'occupied', 'utf8')
            let numReqs = srv.reqs.length

            let err = null
            let consoleLogOri = console.log
            console.log = () => {}
            try {
                await downloadPics(fd, eqA)
            }
            catch (e) {
                err = e
            }
            finally {
                console.log = consoleLogOri
            }
            assert.ok(err !== null, '應拋出錯誤')
            assertFixedErr([err], 'failed to create folder for pictures', 'ENOTDIR', idA)
            assert.strict.deepEqual(srv.reqs.length, numReqs)
        })

        _.each([
            ['本身', 'alias', ''],
            ['之上層', 'alias/sub', 'sub/'],
            ['之上層(目的資料夾已存在)', 'alias/has', 'has/'],
        ], ([name, rel, at], i) => {
            it(`test fsError: downloadPics之目的資料夾${name}為連結時, 照常下載4張圖檔至連結所指處`, async function() {
                let base = `${fdRoot}/picsLink${i}`
                fs.mkdirSync(`${base}/real/has`, { recursive: true })
                mkJunction(`${base}/real`, `${base}/alias`)
                await downloadPics(`${base}/${rel}`, eqA, { useShowLog: false })
                let fns = ['picEqIntensity.png', 'picEqPga.png', 'picEqPgv.png', 'picEqReport.gif']
                let want = [..._.map(fns, (fn) => `${at}${fn}`), 'has/', ...(at === 'sub/' ? ['sub/'] : [])].sort()
                assert.strict.deepEqual(readTree(`${base}/real`), want)
                assert.strict.deepEqual(fs.lstatSync(`${base}/alias`).isSymbolicLink(), true)
            })
        })

    })

    describe('預設funRemove', function() {

        //runRemove, 前次數據為eqA與eqB, 本次下載僅含eqB, 故eqA判定刪除
        let runRemove = (fds, opt = {}, capture = false) => {
            return (capture ? runCapture : run)(fds, { funDownload: funDownloadOf(fds, eqB), ...opt })
        }

        //assertRemoveFail, 刪除失敗: eqA列failed且仍在fdDwCurrent; msg、code同evsItemFail
        let assertRemoveFail = (r, msg, code) => {
            assert.strict.deepEqual(r.res, resOf({ failed: failedOf('remove', idA), same: 1 }))
            assert.strict.deepEqual(r.evs, evsItemFail('remove', idA, msg, code))
            assert.strict.deepEqual(r.current, { [idA]: eqA.ml, [idB]: eqB.ml })
        }

        //assertRemoveOk, 刪除成功: eqA列成功且自fdDwCurrent移除
        let assertRemoveOk = (r) => {
            assert.strict.deepEqual(r.res, resOf({ remove: [idA], same: 1 }))
            assert.strict.deepEqual(r.evs, [])
            assert.strict.deepEqual(r.current, { [idB]: eqB.ml })
        }

        it('test fsError: 刪除結果資料夾失敗時, 該項列failed且不自fdDwCurrent移除, 排除後下輪成功', async function() {
            let fds = initFolders('removeDelete')
            seedCurrent(fds, eqA, eqB)
            seedResult(fds, idA)
            let m = mockFail('rmSync', `${fds.fdResult}/${idA}`, 'EPERM')

            let r1 = await runRemove(fds, {}, true)
            assert.ok(m.hit() >= 1, '替身須實際被呼叫')
            assertRemoveFail(r1, 'failed to delete result folder', 'EPERM')
            assert.strict.deepEqual(r1.result, [`${idA}/`, `${idA}/old.txt`])
            assertFixedErr(r1.errs, 'failed to delete result folder', 'EPERM', idA)

            m.restore()
            let r2 = await runRemove(fds)
            assertRemoveOk(r2)
            assert.strict.deepEqual(r2.result, [])
        })

        it('test fsError: 目標位置為檔案時, 該項列failed且該檔保留, 移走後下輪視為已刪除而成功', async function() {
            let fds = initFolders('removeFile')
            seedCurrent(fds, eqA, eqB)
            fs.writeFileSync(`${fds.fdResult}/${idA}`, 'occupied', 'utf8')

            let r1 = await runRemove(fds, {}, true)
            assertRemoveFail(r1, 'result folder is not a folder')
            assert.strict.deepEqual(r1.result, [idA])
            assertFixedErr(r1.errs, 'result folder is not a folder', undefined, idA)

            fs.rmSync(`${fds.fdResult}/${idA}`)
            let r2 = await runRemove(fds)
            assertRemoveOk(r2)
        })

        it('test fsError: 目標位置為連結時, 該項列failed, 連結與其目標內容皆保留, 移除連結後下輪成功', async function() {
            let fds = initFolders('removeJunction')
            let fdOut = getOutside('removeJunction')
            seedCurrent(fds, eqA, eqB)
            mkJunction(fdOut, `${fds.fdResult}/${idA}`)

            let r1 = await runRemove(fds)
            assertRemoveFail(r1, 'result folder is not a folder')
            assert.strict.deepEqual(r1.result, [`${idA}@`])
            assert.strict.deepEqual(readTree(fdOut), ['keep.txt'])

            unlinkLink(`${fds.fdResult}/${idA}`)
            let r2 = await runRemove(fds)
            assertRemoveOk(r2)
            assert.strict.deepEqual(readTree(fdOut), ['keep.txt'])
        })

        it('test fsError: 目標位置為掛載點型junction時, 該項列failed, 連結與其目標內容皆保留, 移除連結後下輪成功', async function() {
            let fds = initFolders('removeMount')
            let fdOut = getOutside('removeMount')
            let fp = `${fds.fdResult}/${idA}`
            seedCurrent(fds, eqA, eqB)
            if (!mkMountJunction(fdOut, fp)) {
                this.skip() //僅Windows可建掛載點型junction
            }

            let r1 = await runRemove(fds, {}, true)
            assertRemoveFail(r1, 'result folder is not a folder')
            assertFixedErr(r1.errs, 'result folder is not a folder', undefined, idA)
            assert.strict.deepEqual(r1.result, [`${idA}/`, `${idA}/keep.txt`])
            assert.strict.deepEqual(readTree(fdOut), ['keep.txt'])
            assert.strict.deepEqual(isPath(fs.realpathSync.native(fp), fdOut), true, '連結仍指向原目標')

            rmMountJunction(fp)
            let r2 = await runRemove(fds)
            assertRemoveOk(r2)
            assert.strict.deepEqual(readTree(fdOut), ['keep.txt'])
        })

        it('test fsError: 判定目標型別之查詢失敗時, 該項列failed且不刪除, 錯誤為固定訊息帶code', async function() {
            let fds = initFolders('removeStatKind')
            seedCurrent(fds, eqA, eqB)
            seedResult(fds, idA)
            let n = 0
            let m = mockFail('lstatSync', (p) => isPath(p, `${fds.fdResult}/${idA}`) && ++n === 2, 'EACCES', 1) //第1次為存在查詢, 第2次為型別判定

            let r1 = await runRemove(fds, {}, true)
            assert.strict.deepEqual(m.hit(), 1)
            assertRemoveFail(r1, 'failed to check result folder', 'EACCES')
            assertFixedErr(r1.errs, 'failed to check result folder', 'EACCES', idA)
            assert.strict.deepEqual(r1.result, [`${idA}/`, `${idA}/old.txt`])
        })

        it('test fsError: 判定目標型別時lstat與stat皆被拒, 該項列failed且不刪除, 錯誤為固定訊息帶code', async function() {
            let fds = initFolders('removeStatBoth')
            seedCurrent(fds, eqA, eqB)
            seedResult(fds, idA)
            let fd = `${fds.fdResult}/${idA}`
            let n = 0
            let m = mockFail('lstatSync', (p) => isPath(p, fd) && ++n === 2, 'EACCES', 1) //第1次為存在查詢, 第2次為型別判定
            mockFail('statSync', fd, 'EACCES')

            let r1 = await runRemove(fds, {}, true)
            assert.strict.deepEqual(m.hit(), 1)
            assertRemoveFail(r1, 'failed to check result folder', 'EACCES')
            assertFixedErr(r1.errs, 'failed to check result folder', 'EACCES', idA)
            assert.strict.deepEqual(r1.result, [`${idA}/`, `${idA}/old.txt`])
        })

        it('test fsError: 兩次查詢之間目標已被他方移除時, 視為已刪除', async function() {
            let fds = initFolders('removeVanish')
            seedCurrent(fds, eqA, eqB)
            seedResult(fds, idA)
            let fd = `${fds.fdResult}/${idA}`
            let n = 0
            beforeCall(fs, 'lstatSync', (p) => {
                if (isPath(p, fd) && ++n === 2) {
                    fs.rmSync(fd, { recursive: true }) //第2次查詢前真的移除, 該次查詢取得真實之ENOENT
                }
            })

            let r1 = await runRemove(fds)
            assert.ok(n >= 2, '移除須實際發生')
            assertRemoveOk(r1)
            assert.strict.deepEqual(r1.result, [])
        })

        it('test fsError: 核對目標實際位置失敗時, 該項列failed且不刪除, 錯誤為固定訊息帶code', async function() {
            let fds = initFolders('removeReal')
            seedCurrent(fds, eqA, eqB)
            seedResult(fds, idA)
            let m = mockFailReal(`${fds.fdResult}/${idA}`, 'EACCES')

            let r1 = await runRemove(fds, {}, true)
            assert.strict.deepEqual(m.hit(), 1)
            assertRemoveFail(r1, 'failed to check result folder', 'EACCES')
            assertFixedErr(r1.errs, 'failed to check result folder', 'EACCES', idA)
            assert.strict.deepEqual(r1.result, [`${idA}/`, `${idA}/old.txt`])
        })

        it('test fsError: 核對目標實際位置回不存在而目標仍在時, 判為非實體資料夾, 不視為已刪除', async function() {
            let fds = initFolders('removeRealMissing')
            seedCurrent(fds, eqA, eqB)
            seedResult(fds, idA)
            let m = mockFailReal(`${fds.fdResult}/${idA}`, 'ENOENT')

            let r1 = await runRemove(fds, {}, true)
            assert.strict.deepEqual(m.hit(), 1)
            assertRemoveFail(r1, 'result folder is not a folder')
            assert.strict.deepEqual(r1.result, [`${idA}/`, `${idA}/old.txt`])
        })

        it('test fsError: 目標為指向同層他資料夾之掛載點型junction時, 該項列failed, 連結與其目標內容皆保留', async function() {
            let fds = initFolders('removeMountSibling')
            let fdSib = mkOutside(`${fds.fdResult}/sibling`)
            seedCurrent(fds, eqA, eqB)
            if (!mkMountJunction(fdSib, `${fds.fdResult}/${idA}`)) {
                this.skip() //僅Windows可建掛載點型junction
            }

            let r1 = await runRemove(fds)
            assertRemoveFail(r1, 'result folder is not a folder')
            assert.strict.deepEqual(readTree(fdSib), ['keep.txt'])
        })

        it('test fsError: 目標位置為目標已不存在之連結時, 該項列failed且連結保留', async function() {
            let fds = initFolders('removeDangling')
            seedCurrent(fds, eqA, eqB)
            mkJunction(`${fdRoot}/removeDangling/no-such-folder`, `${fds.fdResult}/${idA}`)

            let r1 = await runRemove(fds)
            assertRemoveFail(r1, 'result folder is not a folder')
            assert.strict.deepEqual(r1.result, [`${idA}@`])

            unlinkLink(`${fds.fdResult}/${idA}`)
            let r2 = await runRemove(fds)
            assertRemoveOk(r2)
        })

        it('test fsError: 目標位置為檔案之符號連結時, 該項列failed, 連結與其目標檔皆保留', async function() {
            let fds = initFolders('removeFileLink')
            let fdOut = getOutside('removeFileLink')
            seedCurrent(fds, eqA, eqB)
            let fp = `${fds.fdResult}/${idA}`
            try {
                fs.symlinkSync(path.resolve(`${fdOut}/keep.txt`), fp, 'file')
            }
            catch (err) {
                if (err.code === 'EPERM') {
                    this.skip() //本機帳號無建立檔案符號連結之權限
                }
                throw err
            }
            addLink(fp)

            let r1 = await runRemove(fds)
            assertRemoveFail(r1, 'result folder is not a folder')
            assert.strict.deepEqual(r1.result, [`${idA}@`])
            assert.strict.deepEqual(readTree(fdOut), ['keep.txt'])
        })

        it('test fsError: 查詢目標失敗(非目標不存在)時, 該項列failed, 下輪成功', async function() {
            let fds = initFolders('removeStat')
            seedCurrent(fds, eqA, eqB)
            seedResult(fds, idA)
            let m = mockFail('lstatSync', `${fds.fdResult}/${idA}`, 'EACCES', 1)

            let r1 = await runRemove(fds, {}, true)
            assert.strict.deepEqual(m.hit(), 1)
            assertRemoveFail(r1, 'failed to check result folder', 'EACCES')
            assert.strict.deepEqual(r1.result, [`${idA}/`, `${idA}/old.txt`])
            assertFixedErr(r1.errs, 'failed to check result folder', 'EACCES', idA)

            let r2 = await runRemove(fds)
            assertRemoveOk(r2)
            assert.strict.deepEqual(r2.result, [])
        })

        it('test fsError: 目標不存在時視為已刪除', async function() {
            let fds = initFolders('removeMissing')
            seedCurrent(fds, eqA, eqB)

            let r1 = await runRemove(fds)
            assertRemoveOk(r1)
            assert.strict.deepEqual(r1.result, [])
        })

        it('test fsError: 查詢目標回ENOTDIR(上層非資料夾, 目標不存在)時視為已刪除', async function() {
            let fds = initFolders('removeNotDir')
            seedCurrent(fds, eqA, eqB)
            let m = mockFail('lstatSync', `${fds.fdResult}/${idA}`, 'ENOTDIR', 1)

            let r1 = await runRemove(fds)
            assert.strict.deepEqual(m.hit(), 1)
            assertRemoveOk(r1)
        })

        it('test fsError: 結果資料夾內含連結時, 刪除該資料夾而不跟隨連結刪除其目標內容', async function() {
            let fds = initFolders('removeInner')
            let fdOut = getOutside('removeInner')
            seedCurrent(fds, eqA, eqB)
            seedResult(fds, idA)
            mkJunction(fdOut, `${fds.fdResult}/${idA}/inner`)

            let r1 = await runRemove(fds)
            assertRemoveOk(r1)
            assert.strict.deepEqual(r1.result, [])
            assert.strict.deepEqual(readTree(fdOut), ['keep.txt'])
        })

    })

    describe('任務紀錄資料夾', function() {

        //testOccupied, 任務紀錄資料夾key之位置被檔案占用: 建構回傳之Promise以固定訊息reject(不帶路徑), 不回傳事件物件、不呼叫任何處理函數、不紀錄任何事件, fdDwCurrent不變
        let testOccupied = async(tag, key, opt = {}) => {
            let fds = initFolders(tag)
            seedCurrent(fds, eqA)
            fs.rmSync(fds[key], { recursive: true })
            fs.writeFileSync(fds[key], 'occupied', 'utf8')
            let before = readHash(fds.fdDwCurrent)
            let calls = []
            let fun = (name) => {
                return async() => {
                    calls.push(name)
                    return [eqB]
                }
            }
            let logs = []
            let funLog = (v) => {
                logs.push(v)
            }

            let pm = WDwdataTweq(dayStart, dayEnd, {
                ...fds,
                useShowLog: false,
                srLog: { info: funLog, warn: funLog, error: funLog },
                funDownload: fun('funDownload'),
                funGetCurrent: fun('funGetCurrent'),
                funAdd: fun('funAdd'),
                funModify: fun('funModify'),
                funRemove: fun('funRemove'),
                ...opt,
            })
            assert.ok(pm instanceof Promise, '建構不得同步拋錯')
            let errs = []
            let evs = []
            await pm.then((ev) => evs.push(ev), (err) => errs.push(err))
            await new Promise((resolve) => setTimeout(resolve, 100)) //否定斷言之觀察窗: 偵測流程若啟動, 於1ms後即紀錄start事件

            assert.strict.deepEqual(evs, [], '不回傳事件物件')
            let r = errs.map((err) => {
                return { msg: err.message, cause: err.cause, keys: Object.keys(err).filter((k) => k !== 'code') }
            })
            assert.strict.deepEqual(r, [{ msg: `invalid ${key}: can not be created or used as a folder`, cause: undefined, keys: [] }])
            assert.strict.deepEqual(calls, [])
            assert.strict.deepEqual(logs, [])
            assert.strict.deepEqual(readHash(fds.fdDwCurrent), before)
        }

        it('test fsError: fdTaskCpSrc位置被檔案占用時, 建構即以固定訊息reject, 不呼叫任何處理函數、不紀錄事件, fdDwCurrent不變', async function() {
            await testOccupied('taskCpSrc', 'fdTaskCpSrc')
        })

        it('test fsError: fdTaskCpActualSrc位置被檔案占用時, 建構即以固定訊息reject, 不呼叫任何處理函數、不紀錄事件, fdDwCurrent不變', async function() {
            await testOccupied('taskCpActualSrc', 'fdTaskCpActualSrc')
        })

        it('test fsError: 使用刪除防抖而任務紀錄資料夾位置被檔案占用時, 同樣建構即reject, 不呼叫任何處理函數、不紀錄事件, fdDwCurrent不變', async function() {
            await testOccupied('taskCpTol', 'fdTaskCpSrc', { timeToleranceRemove: 1000 })
        })

    })

    describe('預設funDownload', function() {

        //id115至id118, 各筆之主鍵值(民國年加當年地震編號)
        let id115 = '114115'
        let id116 = '114116'
        let id117 = '114117'
        let id118 = '114118'

        //fns, 主鍵值對應之數據檔名
        let fns = (...ids) => ids.map((id) => `${id}.json`)

        //useCwa, 以替身取代fetch, 圖檔請求轉至本檔之假伺服器
        let useCwa = () => useCwaAt(srv)

        //runDef, 以預設funDownload執行一輪, funAdd與funModify改為僅於結果資料夾寫入mark.txt(不下載圖檔), funRemove與funGetCurrent為預設
        let runDef = async(fds, opt = {}) => {
            let funMark = async(v) => {
                let fd = `${fds.fdResult}/${v.id}`
                fs.mkdirSync(fd, { recursive: true })
                fs.writeFileSync(`${fd}/mark.txt`, v.ml, 'utf8')
            }
            let consoleLogOri = console.log
            console.log = () => {}
            try {
                return await run(fds, { funAdd: funMark, funModify: funMark, ...opt })
            }
            finally {
                console.log = consoleLogOri
            }
        }

        //treeOfMarks, 指定主鍵值之結果資料夾應有之內容
        let treeOfMarks = (...ids) => {
            return _.flatten(ids.map((id) => [`${id}/`, `${id}/mark.txt`])).sort()
        }

        it('test fsError: 下載區間移動時, 移出之項只刪除一次, fdDwCurrent與fdDwAttime只含本次下載之項', async function() {
            let fds = initFolders('window')
            let cwa = useCwa()
            let steps = []
            let step = async(numbers) => {
                cwa.rows = numbers.map((n) => getRow(n))
                let r = await runDef(fds)
                steps.push({
                    res: r.res,
                    removeCalled: idsCalled(r, 'remove'),
                    current: Object.keys(r.current),
                    attime: r.attime,
                    result: r.result,
                })
            }
            await step([115, 116])
            await step([116, 117])
            await step([116, 117])
            await step([117, 118])
            await step([117, 118])

            let rr = [
                { res: resOf({ add: [id116, id115].sort() }), removeCalled: [], current: [id115, id116], attime: fns(id115, id116), result: treeOfMarks(id115, id116) },
                { res: resOf({ add: [id117], remove: [id115], same: 1 }), removeCalled: [id115], current: [id116, id117], attime: fns(id116, id117), result: treeOfMarks(id116, id117) },
                { res: resOf({ msgCancel: 'no difference', same: 2 }), removeCalled: [], current: [id116, id117], attime: fns(id116, id117), result: treeOfMarks(id116, id117) },
                { res: resOf({ add: [id118], remove: [id116], same: 1 }), removeCalled: [id116], current: [id117, id118], attime: fns(id117, id118), result: treeOfMarks(id117, id118) },
                { res: resOf({ msgCancel: 'no difference', same: 2 }), removeCalled: [], current: [id117, id118], attime: fns(id117, id118), result: treeOfMarks(id117, id118) },
            ]
            //預設funDownload以反序處理下載數據, 第1輪新增項之順序依排程器比對結果, 故比對前先排序
            steps[0].res.success.add.sort()
            assert.strict.deepEqual(steps, rr)
        })

        it('test fsError: 移出下載區間之項其後重新出現時, 判為新增而重新產生結果', async function() {
            let fds = initFolders('reappear')
            let cwa = useCwa()

            cwa.rows = [getRow(115), getRow(116)]
            await runDef(fds)
            cwa.rows = [getRow(116)]
            let r2 = await runDef(fds)
            assert.strict.deepEqual(r2.res, resOf({ remove: [id115], same: 1 }))
            assert.strict.deepEqual(r2.result, treeOfMarks(id116))

            cwa.rows = [getRow(115), getRow(116)]
            let r3 = await runDef(fds)
            assert.strict.deepEqual(r3.res, resOf({ add: [id115], same: 1 }))
            assert.strict.deepEqual(r3.result, treeOfMarks(id115, id116))
            assert.strict.deepEqual(Object.keys(r3.current), [id115, id116])
        })

        it('test fsError: 清空fdDwAttime失敗時, 取消本輪且fdDwCurrent維持前次內容, 排除後下輪成功', async function() {
            let fds = initFolders('downloadClean')
            let cwa = useCwa()
            cwa.rows = [getRow(115), getRow(116)]
            await runDef(fds)
            let m = mockFail('unlinkSync', `${fds.fdDwAttime}/${id115}.json`, 'EPERM')

            cwa.rows = [getRow(116), getRow(117)]
            let r1 = await runDef(fds)
            assert.ok(m.hit() >= 1, '替身須實際被呼叫')
            assert.strict.deepEqual(r1.res, resOf({ msgCancel: 'error at proc-callfun-download' }))
            assert.strict.deepEqual(r1.evs, evsCancelDownload('failed to clean fdDwAttime', 'EPERM'))
            assert.strict.deepEqual(Object.keys(r1.current), [id115, id116])
            assert.strict.deepEqual(r1.result, treeOfMarks(id115, id116))

            m.restore()
            let r2 = await runDef(fds)
            assert.strict.deepEqual(r2.res, resOf({ add: [id117], remove: [id115], same: 1 }))
            assert.strict.deepEqual(Object.keys(r2.current), [id116, id117])
            assert.strict.deepEqual(r2.attime, fns(id116, id117))
        })

        it('test fsError: 清空fdDwAttime失敗之錯誤為固定訊息, 帶code而不帶路徑與原訊息', async function() {
            let fds = initFolders('downloadCleanErr')
            let cwa = useCwa()
            fs.writeFileSync(`${fds.fdDwAttime}/stale.json`, '{}', 'utf8')
            let m = mockFail('unlinkSync', `${fds.fdDwAttime}/stale.json`, 'EBUSY')

            cwa.rows = [getRow(115)]
            let r1 = await runCapture(fds)
            assert.ok(m.hit() >= 1, '替身須實際被呼叫')
            assert.strict.deepEqual(r1.res, resOf({ msgCancel: 'error at proc-callfun-download' }))
            assertFixedErr(r1.errs, 'failed to clean fdDwAttime', 'EBUSY', 'stale')
        })

        it('test fsError: 下載失敗、無數據或寫檔失敗之輪不同步, fdDwCurrent與結果維持前次內容, 其後恢復正常', async function() {
            let fds = initFolders('downloadFail')
            let cwa = useCwa()
            cwa.rows = [getRow(115), getRow(116)]
            await runDef(fds)
            let currentOld = [id115, id116]

            //下載回應非2xx
            cwa.status = 500
            let r1 = await runDef(fds)
            let evs1 = evsCancelDownload('failed to download data: unexpected http status', 'E_HTTP')
            evs1[0].httpStatus = 500
            assert.strict.deepEqual(r1.res, resOf({ msgCancel: 'error at proc-callfun-download' }))
            assert.strict.deepEqual(r1.evs, evs1)
            assert.strict.deepEqual(r1.attime, fns(...currentOld), '下載失敗之輪不清空fdDwAttime')
            assert.strict.deepEqual(Object.keys(r1.current), currentOld)
            assert.strict.deepEqual(r1.result, treeOfMarks(...currentOld))

            //回應無數據
            cwa.status = 200
            cwa.rows = []
            let r2 = await runDef(fds)
            assert.strict.deepEqual(r2.res, resOf({ msgCancel: 'no data' }))
            assert.strict.deepEqual(r2.evs, evsCancel('no data'))
            assert.strict.deepEqual(Object.keys(r2.current), currentOld)
            assert.strict.deepEqual(r2.result, treeOfMarks(...currentOld))

            //清空後寫檔失敗(預設funDownload反序寫檔, 故id117已寫入而id116寫入失敗)
            cwa.rows = [getRow(116), getRow(117)]
            let m = mockFail('writeFileSync', (p) => isUnder(p, fds.fdDwAttime) && path.basename(p).includes(id116), 'ENOSPC')
            let r3 = await runDef(fds)
            assert.ok(m.hit() >= 1, '替身須實際被呼叫')
            assert.strict.deepEqual(r3.res, resOf({ msgCancel: 'error at proc-callfun-download' }))
            assert.strict.deepEqual(r3.evs, evsCancelDownload('failed to write data file to fdDwAttime', 'ENOSPC'))
            assert.strict.deepEqual(r3.attime, fns(id117), '不留半份檔與暫存檔')
            assert.strict.deepEqual(Object.keys(r3.current), currentOld)
            assert.strict.deepEqual(r3.result, treeOfMarks(...currentOld))

            //恢復正常
            m.restore()
            let r4 = await runDef(fds)
            assert.strict.deepEqual(r4.res, resOf({ add: [id117], remove: [id115], same: 1 }))
            assert.strict.deepEqual(Object.keys(r4.current), [id116, id117])
        })

        it('test fsError: 寫檔期間fdDwAttime被他方移除時, 取消本輪而不重建資料夾, 不以其餘各項當成完整之下載結果', async function() {
            let fds = initFolders('attimeGone')
            let cwa = useCwa()
            cwa.rows = [getRow(116), getRow(117)]
            await runDef(fds)

            //預設funDownload反序寫檔, 於id117就位後移除fdDwAttime, 其後之id116不得寫入
            let renameSyncOri = fs.renameSync
            let hit = 0
            fs.renameSync = (...args) => {
                renameSyncOri(...args)
                if (hit < 1 && isPath(args[1], `${fds.fdDwAttime}/${id117}.json`)) {
                    hit++
                    fs.rmSync(fds.fdDwAttime, { recursive: true, force: true })
                }
            }
            addUndo(() => {
                fs.renameSync = renameSyncOri
            })
            let r1 = await runDef(fds)
            assert.strict.deepEqual(hit, 1, '替身須實際被呼叫')
            assert.strict.deepEqual(r1.res, resOf({ msgCancel: 'error at proc-callfun-download' }))
            assert.strict.deepEqual(r1.evs, evsCancelDownload('failed to write data file to fdDwAttime', 'ENOENT'))
            assert.strict.deepEqual(r1.attime, null, '不得重建fdDwAttime')
            assert.strict.deepEqual(Object.keys(r1.current), [id116, id117])
            assert.strict.deepEqual(r1.result, treeOfMarks(id116, id117))

            //下輪由建構重建資料夾, 恢復正常
            let r2 = await runDef(fds)
            assert.strict.deepEqual(r2.res, resOf({ msgCancel: 'no difference', same: 2 }))
            assert.strict.deepEqual(r2.attime, fns(id116, id117))
            assert.strict.deepEqual(Object.keys(r2.current), [id116, id117])
        })

        it('test fsError: 使用刪除防抖時, 移出之項亦只刪除一次, 刪除tag於超過容許時長後解除', async function() {
            let fds = initFolders('debounce')
            let cwa = useCwa()

            //前2輪之容許時長取1小時, 使本輪新增之刪除tag不會於同一輪被解除
            let optLong = { timeToleranceRemove: 3600000 }
            cwa.rows = [getRow(115), getRow(116)]
            await runDef(fds, optLong)
            cwa.rows = [getRow(116)]
            let r2 = await runDef(fds, optLong)
            assert.strict.deepEqual(idsCalled(r2, 'remove'), [id115])
            assert.strict.deepEqual(fs.readdirSync(fds.fdTagRemove), [id115])

            //第3輪之容許時長取1ms, 前輪之刪除tag已超過容許時長
            let r3 = await runDef(fds, { timeToleranceRemove: 1 })
            assert.strict.deepEqual(r3.res, resOf({ msgCancel: 'no difference', same: 1 }))
            assert.strict.deepEqual(idsCalled(r3, 'remove'), [])
            let released = r3.evsAll.filter((v) => v.from === 'debounce').map((v) => [v.id, v.msg])
            assert.strict.deepEqual(released, [[id115, 'release-tag'], [id115, 'done']])
            assert.strict.deepEqual(fs.readdirSync(fds.fdTagRemove), [])
            assert.strict.deepEqual(Object.keys(r3.current), [id116])
        })

        it('test fsError: 各處理函數皆為預設時, 下載區間移動之多輪結果(新增、變更、刪除)正確且不重複刪除', async function() {
            let fds = initFolders('allDefault')
            let cwa = useCwa()
            let consoleLogOri = console.log
            console.log = () => {}
            addUndo(() => {
                console.log = consoleLogOri
            })

            cwa.rows = [getRow(115), getRow(116)]
            let r1 = await run(fds)
            assert.strict.deepEqual(r1.res.failed, [])
            assert.strict.deepEqual(r1.result, treeOfPics(id115, id116))

            cwa.rows = [getRow(116, '6.1'), getRow(117)]
            let r2 = await run(fds)
            assert.strict.deepEqual(r2.res, resOf({ add: [id117], modify: [id116], remove: [id115] }))
            assert.strict.deepEqual(r2.current, { [id116]: '6.1', [id117]: '5.2' })
            assert.strict.deepEqual(r2.result, treeOfPics(id116, id117))

            let r3 = await run(fds)
            assert.strict.deepEqual(r3.res, resOf({ msgCancel: 'no difference', same: 2 }))
            assert.strict.deepEqual(idsCalled(r3, 'remove'), [])
            assert.strict.deepEqual(r3.current, { [id116]: '6.1', [id117]: '5.2' })
            assert.strict.deepEqual(r3.result, treeOfPics(id116, id117))
        })

    })

})
