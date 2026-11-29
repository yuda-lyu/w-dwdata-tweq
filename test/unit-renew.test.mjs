import fs from 'fs'
import _ from 'lodash-es'
import assert from 'assert'
import fakeWebServer from './lib/fakeWebServer.mjs'
import genEq, { eq114115, eq114116, eq114116m } from './lib/genEqs.mjs'
import { treeOfPics, addUndo, restoreAll, cleanRoot, mkJunction, isPath, isUnder, mockFail, initFolders, mkOutside, readTree, readHash, seedCurrent, funDownloadOf, run, runCapture, assertFixedErr, failedOf, evsItemFail, resOf } from './lib/runTools.mjs'


//規格(sgud/rule/rulebook.md第3節R-FSE-06):
//1. 預設funAdd與funModify先於fdResultTemp(fdResult之外)下載與裁切, 全部成功後才替換fdResult/<主鍵值>; 下載、裁切或替換任一步失敗時既有結果逐位元組不變、該項列failed、暫存清除; 成功後只剩新結果
//2. 目標為檔案或連結、fdResult或fdResultTemp無法建立時, 不下載即失敗
//3. fdResultTemp與fdResult跨磁碟(改名回EXDEV)時改於fd旁複製後替換, 失敗時同樣保留舊結果; 移回舊結果亦失敗時舊結果保留於暫存資料夾
//4. fdResult與fdResultTemp本身為連結之既有合法設定照常
//改名等以fs之替身對指定路徑拋出系統錯誤; 下載與裁切失敗以假伺服器製造; 不連外部網站
describe('renew', function() {

    //fdRoot, 本檔測試資料夾
    let fdRoot = './test/_tmp/renew'

    let idB = eq114116.id

    let srv = null
    let srvBad = null //震度圖以外之最大地動加速度圖回404
    let srvSmall = null //圖檔尺寸小於裁切範圍

    before(async function() {
        srv = await fakeWebServer()
        srvBad = await fakeWebServer({ pathsMissing: ['/webdata/drawTrace/plotContour/2025/2025116a.png'] })
        srvSmall = await fakeWebServer({ width: 100, height: 100 })
    })

    beforeEach(function() {
        //downloadFile失敗時一律輸出console, 測試中不顯示
        let consoleLogOri = console.log
        console.log = () => {}
        addUndo(() => {
            console.log = consoleLogOri
        })
    })

    afterEach(restoreAll)

    after(async function() {
        await srv.close()
        await srvBad.close()
        await srvSmall.close()
        cleanRoot(fdRoot)
    })

    //seedOld, 預置舊結果fdResult/<id>, 各檔內容相異
    let seedOld = (fds, id) => {
        let fd = `${fds.fdResult}/${id}`
        fs.mkdirSync(`${fd}/sub`, { recursive: true })
        fs.writeFileSync(`${fd}/old.txt`, `old-${id}`, 'utf8')
        fs.writeFileSync(`${fd}/sub/deep.txt`, `deep-${id}`, 'utf8')
        fs.writeFileSync(`${fd}/picEqReport.gif`, `old-gif-${id}`, 'utf8')
        return fd
    }

    describe('預設funAdd與funModify', function() {

        //initModify, 前次數據為eqB且有舊結果
        let initModify = (tag) => {
            let fds = initFolders(`${fdRoot}/${tag}`)
            seedCurrent(fds, genEq(srv.urlBase, eq114116))
            seedOld(fds, idB)
            return fds
        }

        let runModify = (fds, s, opt = {}) => {
            return run(fds, { funDownload: funDownloadOf(fds, genEq(s.urlBase, eq114116m)), ...opt })
        }

        let assertModifyFail = (fds, r, before) => {
            assert.strict.deepEqual(r.res, resOf({ failed: failedOf('modify', idB) }))
            assert.strict.deepEqual(readHash(fds.fdResult), before)
            assert.strict.deepEqual(r.current, { [idB]: eq114116.ml })
            assert.strict.deepEqual(readTree(fds.fdResultTemp), [])
        }

        let assertModifyOk = (fds, r) => {
            assert.strict.deepEqual(r.res, resOf({ modify: [idB] }))
            assert.strict.deepEqual(r.result, treeOfPics(idB))
            assert.strict.deepEqual(r.current, { [idB]: eq114116m.ml })
            assert.strict.deepEqual(readTree(fds.fdResultTemp), [])
        }

        it('test renew: funModify於圖檔下載中途失敗時, 舊結果逐位元組不變且該項列failed, 下輪成功後只剩新結果', async function() {
            let fds = initModify('modifyDownload')
            let before = readHash(fds.fdResult)

            let r1 = await runModify(fds, srvBad)
            assertModifyFail(fds, r1, before)

            let r2 = await runModify(fds, srv)
            assertModifyOk(fds, r2)
        })

        it('test renew: funModify於圖檔裁切失敗時, 舊結果逐位元組不變且該項列failed', async function() {
            let fds = initModify('modifyCrop')
            let before = readHash(fds.fdResult)
            let numReqs = srvSmall.reqs.length

            let r1 = await runModify(fds, srvSmall)
            assert.strict.deepEqual(srvSmall.reqs.length - numReqs, 4, '4張圖檔皆已下載, 失敗於裁切')
            assertModifyFail(fds, r1, before)
        })

        it('test renew: funModify於新結果無法就位時, 舊結果移回原處且逐位元組不變, 下輪成功', async function() {
            let fds = initModify('modifyPlace')
            let fd = `${fds.fdResult}/${idB}`
            let before = readHash(fds.fdResult)
            let m = mockFail('renameSync', (a, b) => /[\\/]new$/.test(a) && isPath(b, fd), 'EPERM', 1)

            let r1 = await runModify(fds, srv)
            assert.strict.deepEqual(m.hit(), 1)
            assertModifyFail(fds, r1, before)
            assert.strict.deepEqual(r1.evs, evsItemFail('modify', idB, 'failed to replace result folder'))

            let r2 = await runModify(fds, srv)
            assertModifyOk(fds, r2)
        })

        it('test renew: funAdd遇結果資料夾有殘留舊檔而下載失敗時, 舊檔逐位元組不變; 成功後只剩新結果且不跟隨舊檔內之連結', async function() {
            let fds = initFolders(`${fdRoot}/addLeftover`)
            let fd = seedOld(fds, idB)
            let fdOut = mkOutside(`${fdRoot}/addLeftover/outside`)
            mkJunction(fdOut, `${fd}/inner`)
            let before = readHash(fds.fdResult)
            let opt = (s) => ({ funDownload: funDownloadOf(fds, genEq(s.urlBase, eq114116)) })

            let r1 = await run(fds, opt(srvBad))
            assert.strict.deepEqual(r1.res, resOf({ failed: failedOf('add', idB) }))
            assert.strict.deepEqual(readHash(fds.fdResult), before)
            assert.strict.deepEqual(r1.current, {})
            assert.strict.deepEqual(readTree(fds.fdResultTemp), [])

            let r2 = await run(fds, opt(srv))
            assert.strict.deepEqual(r2.res, resOf({ add: [idB] }))
            assert.strict.deepEqual(r2.result, treeOfPics(idB))
            assert.strict.deepEqual(readTree(fdOut), ['keep.txt'])
            assert.strict.deepEqual(readTree(fds.fdResultTemp), [])
        })

        it('test renew: fdResult與fdResultTemp本身為連結時, 新增、變更與刪除照常', async function() {
            let base = `${fdRoot}/junction`
            let fds = initFolders(base)
            let fdRealResult = `${base}/realResult`
            let fdRealTemp = `${base}/realTemp`
            _.each([[fds.fdResult, fdRealResult], [fds.fdResultTemp, fdRealTemp]], ([fp, fdReal]) => {
                fs.rmdirSync(fp)
                fs.mkdirSync(fdReal)
                mkJunction(fdReal, fp)
            })
            let a = genEq(srv.urlBase, eq114115)
            let b = genEq(srv.urlBase, eq114116)
            let bm = genEq(srv.urlBase, eq114116m)

            let r1 = await run(fds, { funDownload: funDownloadOf(fds, a, b) })
            assert.strict.deepEqual(r1.res.failed, [])
            assert.strict.deepEqual(readTree(fdRealResult), treeOfPics(a.id, b.id))

            let r2 = await run(fds, { funDownload: funDownloadOf(fds, bm) })
            assert.strict.deepEqual(r2.res, resOf({ modify: [b.id], remove: [a.id] }))
            assert.strict.deepEqual(readTree(fdRealResult), treeOfPics(b.id))
            assert.strict.deepEqual(readTree(fdRealTemp), [])
            assert.strict.deepEqual([fds.fdResult, fds.fdResultTemp].map((v) => fs.lstatSync(v).isSymbolicLink()), [true, true])
        })

        it('test renew: fdResultTemp無法建立時, 該項列failed、舊結果不變且不下載', async function() {
            let fds = initModify('tempOccupied')
            fs.rmdirSync(fds.fdResultTemp)
            fs.writeFileSync(fds.fdResultTemp, 'occupied', 'utf8')
            let before = readHash(fds.fdResult)
            let numReqs = srv.reqs.length

            let r1 = await runCapture(fds, { funDownload: funDownloadOf(fds, genEq(srv.urlBase, eq114116m)) })
            assert.strict.deepEqual(r1.res, resOf({ failed: failedOf('modify', idB) }))
            assert.strict.deepEqual(readHash(fds.fdResult), before)
            assert.strict.deepEqual(srv.reqs.length, numReqs)
            assertFixedErr(r1.errs, 'failed to create temp folder', 'EEXIST', idB)
        })

        it('test renew: fdResult無法建立時, 該項列failed且不下載', async function() {
            let fds = initFolders(`${fdRoot}/resultOccupied`)
            fs.rmdirSync(fds.fdResult)
            fs.writeFileSync(fds.fdResult, 'occupied', 'utf8')
            let numReqs = srv.reqs.length

            let r1 = await runCapture(fds, { funDownload: funDownloadOf(fds, genEq(srv.urlBase, eq114116)) })
            assert.strict.deepEqual(r1.res, resOf({ failed: failedOf('add', idB) }))
            assert.strict.deepEqual(srv.reqs.length, numReqs)
            assertFixedErr(r1.errs, 'failed to create result folder', 'EEXIST', idB)
        })

        it('test renew: 目標為檔案時該項列failed且不下載', async function() {
            let fds = initFolders(`${fdRoot}/targetFile`)
            fs.writeFileSync(`${fds.fdResult}/${idB}`, 'occupied', 'utf8')
            let numReqs = srv.reqs.length

            let r1 = await run(fds, { funDownload: funDownloadOf(fds, genEq(srv.urlBase, eq114116)) })
            assert.strict.deepEqual(r1.evs, evsItemFail('add', idB, 'failed to create result folder'))
            assert.strict.deepEqual(srv.reqs.length, numReqs)
            assert.strict.deepEqual(fs.readFileSync(`${fds.fdResult}/${idB}`, 'utf8'), 'occupied')
        })

        it('test renew: 查詢目標失敗時該項列failed、舊結果不變且不下載', async function() {
            let fds = initModify('targetStat')
            let before = readHash(fds.fdResult)
            let numReqs = srv.reqs.length
            let m = mockFail('lstatSync', `${fds.fdResult}/${idB}`, 'EACCES', 1)

            let r1 = await runCapture(fds, { funDownload: funDownloadOf(fds, genEq(srv.urlBase, eq114116m)) })
            assert.strict.deepEqual(m.hit(), 1)
            assert.strict.deepEqual(r1.res, resOf({ failed: failedOf('modify', idB) }))
            assert.strict.deepEqual(readHash(fds.fdResult), before)
            assert.strict.deepEqual(srv.reqs.length, numReqs)
            assertFixedErr(r1.errs, 'failed to check result folder', 'EACCES', idB)
        })

        it('test renew: 建構後fdResult被移除時, 新增仍重建資料夾並成功', async function() {
            let fds = initFolders(`${fdRoot}/resultGone`)
            let eq = genEq(srv.urlBase, eq114116)

            let r1 = await run(fds, {
                funDownload: async() => {
                    fs.rmdirSync(fds.fdResult)
                    return funDownloadOf(fds, eq)()
                },
            })
            assert.strict.deepEqual(r1.res, resOf({ add: [idB] }))
            assert.strict.deepEqual(r1.result, treeOfPics(idB))
        })

    })

    describe('renewFolder', function() {

        let renewFolder = null

        before(async function() {
            renewFolder = (await import('../src/renewFolder.mjs')).default
        })

        //name, 模組層測試之結果資料夾名稱
        let name = 'item-7777'

        //init, 建立fdResult(內含舊結果, hasOld為false時不建)與fdTemp
        let init = (tag, hasOld = true) => {
            let base = `${fdRoot}/mod/${tag}`
            fs.rmSync(base, { recursive: true, force: true })
            let c = { fdResult: `${base}/result`, fdTemp: `${base}/temp` }
            c.fd = `${c.fdResult}/${name}`
            fs.mkdirSync(c.fdResult, { recursive: true })
            if (hasOld) {
                seedOld({ fdResult: c.fdResult }, name)
            }
            c.before = readHash(c.fdResult)
            return c
        }

        //funBuild, 產出新內容
        let funBuild = async(fdNew) => {
            fs.mkdirSync(`${fdNew}/sub`)
            fs.writeFileSync(`${fdNew}/new.txt`, 'new', 'utf8')
            fs.writeFileSync(`${fdNew}/sub/n2.txt`, 'new2', 'utf8')
        }

        let treeNew = [`${name}/`, `${name}/new.txt`, `${name}/sub/`, `${name}/sub/n2.txt`]

        //call, 執行renewFolder, 回傳錯誤
        let call = async(c) => {
            try {
                await renewFolder(c.fd, c.fdTemp, funBuild)
                return null
            }
            catch (err) {
                return err
            }
        }

        let assertOk = (c, err) => {
            assert.ok(err === null, '應成功')
            assert.strict.deepEqual(readTree(c.fdResult), treeNew)
            assert.strict.deepEqual(readTree(c.fdTemp), [])
        }

        let assertKeepOld = (c, err, msg, code) => {
            assertFixedErr([err], msg, code, name)
            assert.strict.deepEqual(readHash(c.fdResult), c.before)
            assert.strict.deepEqual(readTree(c.fdTemp), [])
        }

        //isCross, 改名之兩端分屬fdTemp與fdResult
        let isCross = (c) => (a, b) => (isUnder(a, c.fdTemp) && isUnder(b, c.fdResult)) || (isUnder(a, c.fdResult) && isUnder(b, c.fdTemp))

        //oldOnly, 舊結果資料夾內之內容
        let oldOnly = (c) => c.before.filter((v) => v.startsWith(`${name}/`) && v !== `${name}/`).map((v) => v.slice(name.length + 1))

        it('test renew: 成功時以新內容替換舊內容, 原無舊內容時建立, 暫存清除', async function() {
            let c1 = init('ok')
            assertOk(c1, await call(c1))
            let c2 = init('okNew', false)
            assertOk(c2, await call(c2))
        })

        it('test renew: 產出新內容失敗時原錯誤拋出, 舊內容不變, 暫存清除', async function() {
            let c = init('buildFail')
            let errBuild = new Error('mock build failure')
            let err = null
            try {
                await renewFolder(c.fd, c.fdTemp, async(fdNew) => {
                    fs.writeFileSync(`${fdNew}/partial.txt`, 'partial', 'utf8')
                    throw errBuild
                })
            }
            catch (e) {
                err = e
            }
            assert.ok(err === errBuild, '應拋出原錯誤')
            assert.strict.deepEqual(readHash(c.fdResult), c.before)
            assert.strict.deepEqual(readTree(c.fdTemp), [])
        })

        it('test renew: 舊內容無法移開時舊內容不變', async function() {
            let c = init('moveOld')
            mockFail('renameSync', c.fd, 'EPERM')
            assertKeepOld(c, await call(c), 'failed to replace result folder', 'EPERM')
        })

        it('test renew: 新內容無法就位時舊內容移回', async function() {
            let c = init('place')
            mockFail('renameSync', (a, b) => isPath(b, c.fd), 'EACCES', 1)
            assertKeepOld(c, await call(c), 'failed to replace result folder', 'EACCES')
        })

        it('test renew: 舊內容亦無法移回時拋出移回失敗, 舊內容保留於暫存資料夾', async function() {
            let c = init('restoreFail')
            let m = mockFail('renameSync', (a, b) => isPath(b, c.fd), 'EPERM', 2)
            let err = await call(c)
            assert.strict.deepEqual(m.hit(), 2)
            assertFixedErr([err], 'failed to restore result folder', 'EPERM', name)
            assert.strict.deepEqual(readTree(c.fdResult), [])
            let kept = fs.readdirSync(c.fdTemp)
            assert.strict.deepEqual(kept.length, 1)
            assert.strict.deepEqual(readHash(`${c.fdTemp}/${kept[0]}/old`), oldOnly(c))
        })

        it('test renew: 跨磁碟(改名回EXDEV)時於fd旁複製後替換, 不遺留暫存資料夾', async function() {
            for (let hasOld of [true, false]) {
                let c = init(`cross${hasOld}`, hasOld)
                let m = mockFail('renameSync', isCross(c), 'EXDEV')
                let err = await call(c)
                assert.ok(m.hit() >= 1, '替身須實際被呼叫')
                assertOk(c, err)
                m.restore()
            }
        })

        it('test renew: 跨磁碟時複製失敗, 舊內容不變且不遺留暫存資料夾', async function() {
            let c = init('crossCopy')
            mockFail('renameSync', isCross(c), 'EXDEV')
            mockFail('copyFileSync', (a, b) => b.includes('.tmp-'), 'ENOSPC')
            assertKeepOld(c, await call(c), 'failed to replace result folder', 'ENOSPC')
        })

        it('test renew: 跨磁碟時fd旁之暫存資料夾無法建立, 舊內容不變', async function() {
            let c = init('crossTemp')
            mockFail('renameSync', isCross(c), 'EXDEV')
            mockFail('mkdtempSync', (p) => p.includes('.tmp-'), 'EACCES')
            assertKeepOld(c, await call(c), 'failed to replace result folder', 'EACCES')
        })

        it('test renew: 跨磁碟時新內容無法就位, 舊內容移回且不遺留暫存資料夾', async function() {
            let c = init('crossPlace')
            mockFail('renameSync', isCross(c), 'EXDEV')
            let m = mockFail('renameSync', (a, b) => a.includes('.tmp-') && isPath(b, c.fd), 'EBUSY', 1)
            let err = await call(c)
            assert.strict.deepEqual(m.hit(), 1)
            assertKeepOld(c, err, 'failed to replace result folder', 'EBUSY')
        })

        it('test renew: 跨磁碟時舊內容亦無法移回, 舊內容保留於fd旁之暫存資料夾', async function() {
            let c = init('crossRestore')
            mockFail('renameSync', isCross(c), 'EXDEV')
            let m = mockFail('renameSync', (a, b) => a.includes('.tmp-') && isPath(b, c.fd), 'EPERM', 2)
            let err = await call(c)
            assert.strict.deepEqual(m.hit(), 2)
            assertFixedErr([err], 'failed to restore result folder', 'EPERM', name)
            let kept = fs.readdirSync(c.fdResult)
            assert.strict.deepEqual(kept.length, 1)
            assert.ok(kept[0].startsWith('.tmp-'), '舊內容保留於fd旁之暫存資料夾')
            assert.strict.deepEqual(readHash(`${c.fdResult}/${kept[0]}/old`), oldOnly(c))
            assert.strict.deepEqual(readTree(c.fdTemp), [])
        })

        it('test renew: 暫存資料夾清除失敗時仍算成功', async function() {
            let c = init('cleanup')
            let m = mockFail('rmSync', (p) => isUnder(p, c.fdTemp), 'EBUSY')
            let err = await call(c)
            assert.ok(m.hit() >= 1, '替身須實際被呼叫')
            assert.ok(err === null, '應成功')
            assert.strict.deepEqual(readTree(c.fdResult), treeNew)
        })

        it('test renew: 目標上層資料夾不存在時建立', async function() {
            let c = init('parentGone', false)
            fs.rmdirSync(c.fdResult)
            assertOk(c, await call(c))
        })

    })

})
