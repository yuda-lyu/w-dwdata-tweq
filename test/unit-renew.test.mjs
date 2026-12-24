import './lib/netGuard.mjs'
import fs from 'fs'
import path from 'path'
import _ from 'lodash-es'
import assert from 'assert'
import fakeWebServer from './lib/fakeWebServer.mjs'
import genEq, { eq114115, eq114116, eq114116m } from './lib/genEqs.mjs'
import { treeOfPics, addUndo, restoreAll, cleanRoot, mkJunction, isPath, isUnder, mockFail, mockRealAs, beforeCall, initFolders, mkOutside, readTree, readHash, seedCurrent, funDownloadOf, run, runCapture, assertFixedErr, failedOf, evsItemFail, resOf } from './lib/runTools.mjs'


//規格(sgud/rule/rulebook.md第3節R-FSE-06):
//1. 預設funAdd與funModify先於fdResultTemp(fdResult之外)下載與裁切, 全部成功後才替換fdResult/<主鍵值>; 下載、裁切或替換任一步失敗時既有結果逐位元組不變、該項列failed、暫存清除; 成功後只剩新結果
//2. 目標為檔案或連結、fdResult或fdResultTemp無法建立時, 不下載即失敗
//3. fdResultTemp與fdResult跨磁碟(改名回EXDEV)時改於fd旁複製後替換, 失敗時同樣保留舊結果; 移回舊結果亦失敗時舊結果保留於暫存資料夾
//4. fdResult與fdResultTemp本身為連結之既有合法設定照常
//5. (R-FSE-09)結果資料夾位置分不存在、實體資料夾、非實體資料夾與判不出四態, 判不出者不建立亦不改名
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
            let m = mockFail('renameSync', (a, b) => /[\\/]new$/.test(a) && isPath(b, fd), 'EPERM')

            let r1 = await runModify(fds, srv)
            assert.strict.deepEqual(m.hit(), 4, '首次加重試3次')
            assertModifyFail(fds, r1, before)
            assert.strict.deepEqual(r1.evs, evsItemFail('modify', idB, 'failed to replace result folder', 'EPERM'))

            m.restore()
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

        //occupyAfterBuild, 建構通過後(funDownload內)以檔案占住fd, 使其於處理該項時無法建立
        let occupyAfterBuild = (fds, fd, eq) => {
            return async() => {
                fs.rmdirSync(fd)
                fs.writeFileSync(fd, 'occupied', 'utf8')
                return funDownloadOf(fds, eq)()
            }
        }

        it('test renew: 建構後fdResultTemp無法建立時, 該項列failed、舊結果不變且不下載', async function() {
            let fds = initModify('tempOccupied')
            let before = readHash(fds.fdResult)
            let numReqs = srv.reqs.length

            let r1 = await runCapture(fds, { funDownload: occupyAfterBuild(fds, fds.fdResultTemp, genEq(srv.urlBase, eq114116m)) })
            assert.strict.deepEqual(r1.res, resOf({ failed: failedOf('modify', idB) }))
            assert.strict.deepEqual(readHash(fds.fdResult), before)
            assert.strict.deepEqual(srv.reqs.length, numReqs)
            assertFixedErr(r1.errs, 'failed to create temp folder', 'EEXIST', idB)
        })

        it('test renew: 建構後fdResult無法建立時, 該項列failed且不下載', async function() {
            let fds = initFolders(`${fdRoot}/resultOccupied`)
            let numReqs = srv.reqs.length

            let r1 = await runCapture(fds, { funDownload: occupyAfterBuild(fds, fds.fdResult, genEq(srv.urlBase, eq114116)) })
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

        //isPlace、isRestore, 新內容就位(自暫存之new)與舊內容移回(自暫存之old)之改名; part有給時來源路徑另須含之
        let isPlace = (c, part = '') => (a, b) => /[\\/]new$/.test(a) && a.includes(part) && isPath(b, c.fd)
        let isRestore = (c, part = '') => (a, b) => /[\\/]old$/.test(a) && a.includes(part) && isPath(b, c.fd)

        //oldOnly, 舊結果資料夾內之內容
        let oldOnly = (c) => c.before.filter((v) => v.startsWith(`${name}/`) && v !== `${name}/`).map((v) => v.slice(name.length + 1))

        //callDenied, 產出新內容後(目標已通過下載前之檢查)先執行funChange, 再令fd之查詢被拒(denyStat為true時stat亦被拒), 回傳錯誤與以fd為任一端之改名呼叫次數
        let callDenied = async(c, denyStat, funChange = () => {}) => {
            let numRename = 0
            let ms = []
            let err = null
            try {
                await renewFolder(c.fd, c.fdTemp, async(fdNew) => {
                    await funBuild(fdNew)
                    funChange()
                    ms.push(mockFail('renameSync', (a, b) => {
                        if (isPath(a, c.fd) || isPath(b, c.fd)) {
                            numRename++
                        }
                        return false //只計數, 不令改名失敗
                    }, 'EPERM'))
                    ms.push(mockFail('lstatSync', c.fd, 'EACCES'))
                    if (denyStat) {
                        ms.push(mockFail('statSync', c.fd, 'EACCES'))
                    }
                })
            }
            catch (e) {
                err = e
            }
            _.each(ms.reverse(), (m) => m.restore())
            return { err, numRename }
        }

        //toFile, 以檔案取代目標資料夾
        let toFile = (c) => () => {
            fs.rmSync(c.fd, { recursive: true, force: true })
            fs.writeFileSync(c.fd, 'occupied', 'utf8')
        }

        it('test renew: 替換前查詢目標時lstat被拒(stat可取得)時, 拋查詢失敗帶code且不改名, 舊內容不變', async function() {
            let c = init('swapDeniedLstat')
            let r = await callDenied(c, false)
            assert.strict.deepEqual(r.numRename, 0)
            assertKeepOld(c, r.err, 'failed to check result folder', 'EACCES')
        })

        it('test renew: 替換前查詢目標時lstat與stat皆被拒時, 拋查詢失敗帶code且不改名, 舊內容不變', async function() {
            let c = init('swapDeniedBoth')
            let r = await callDenied(c, true)
            assert.strict.deepEqual(r.numRename, 0)
            assertKeepOld(c, r.err, 'failed to check result folder', 'EACCES')
        })

        it('test renew: 產出期間目標成為檔案且lstat與stat皆被拒時, 不當成不存在而改名覆蓋該檔', async function() {
            let c = init('swapDeniedFile', false)
            fs.mkdirSync(c.fd)
            let r = await callDenied(c, true, toFile(c))
            assert.strict.deepEqual(r.numRename, 0)
            assert.strict.deepEqual(fs.readFileSync(c.fd, 'utf8'), 'occupied')
            assertFixedErr([r.err], 'failed to check result folder', 'EACCES', name)
            assert.strict.deepEqual(readTree(c.fdTemp), [])
        })

        it('test renew: 產出期間目標成為檔案時不改名, 該檔保留, 其後之查詢皆被拒亦不覆蓋', async function() {
            let c = init('swapBecameFile', false)
            fs.mkdirSync(c.fd)
            //armed, 改名函數開始查詢其來源(暫存之new)後, 目標之查詢皆被拒: 已判定目標為檔案者不得再交改名函數
            let armed = false
            mockFail('lstatSync', (p) => {
                if (armed) {
                    return isPath(p, c.fd)
                }
                return false
            }, 'EACCES')
            mockFail('statSync', (p) => armed && isPath(p, c.fd), 'EACCES')
            let err = null
            try {
                await renewFolder(c.fd, c.fdTemp, async(fdNew) => {
                    await funBuild(fdNew)
                    toFile(c)()
                    mockFail('lstatSync', (p) => {
                        if (isPath(p, fdNew)) {
                            armed = true
                        }
                        return false
                    }, 'EACCES')
                })
            }
            catch (e) {
                err = e
            }
            armed = false
            assert.strict.deepEqual(fs.readFileSync(c.fd, 'utf8'), 'occupied')
            assertFixedErr([err], 'failed to replace result folder', undefined, name)
            assert.strict.deepEqual(readTree(c.fdTemp), [])
        })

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
            let m = mockFail('renameSync', c.fd, 'EPERM')
            assertKeepOld(c, await call(c), 'failed to replace result folder', 'EPERM')
            assert.strict.deepEqual(m.hit(), 4, '首次加重試3次')
        })

        it('test renew: 新內容無法就位時舊內容移回', async function() {
            let c = init('place')
            let m = mockFail('renameSync', isPlace(c), 'EACCES')
            assertKeepOld(c, await call(c), 'failed to replace result folder', 'EACCES')
            assert.strict.deepEqual(m.hit(), 4, '首次加重試3次')
        })

        it('test renew: 舊內容內之檔案短暫被開著而無法移開時, 重試後替換成功', async function() {
            let c = init('moveOldBrief')
            let h = fs.openSync(`${c.fd}/old.txt`, 'r')
            let codes = []
            let renameOri = fs.renameSync
            addUndo(() => {
                fs.renameSync = renameOri
                if (h !== null) {
                    fs.closeSync(h)
                }
            })
            //首次改名失敗後即關閉該檔, 不以時間對賭
            fs.renameSync = (...args) => {
                try {
                    return renameOri.apply(fs, args)
                }
                catch (err) {
                    codes.push(err.code)
                    if (h !== null) {
                        fs.closeSync(h)
                        h = null
                    }
                    throw err
                }
            }
            assertOk(c, await call(c))
            if (process.platform === 'win32') {
                assert.strict.deepEqual(codes.length, 1, '前提: 首次改名須因檔案被開著而失敗')
                assert.ok(['EPERM', 'EBUSY', 'EACCES'].includes(codes[0]))
            }
        })

        it('test renew: 新內容就位時短暫遭拒, 重試後替換成功', async function() {
            for (let hasOld of [true, false]) {
                let c = init(`placeBrief${hasOld}`, hasOld)
                let m = mockFail('renameSync', isPlace(c), 'EBUSY', 2)
                assertOk(c, await call(c))
                assert.strict.deepEqual(m.hit(), 2)
                m.restore()
            }
        })

        it('test renew: 新內容無法就位而舊內容移回時短暫遭拒, 重試後移回原處, 不判為移回失敗', async function() {
            let c = init('restoreBrief')
            let mp = mockFail('renameSync', isPlace(c), 'EACCES')
            let mr = mockFail('renameSync', isRestore(c), 'EPERM', 2)
            assertKeepOld(c, await call(c), 'failed to replace result folder', 'EACCES')
            assert.strict.deepEqual([mp.hit(), mr.hit()], [4, 2])
        })

        it('test renew: 舊內容亦無法移回時拋出移回失敗, 舊內容保留於暫存資料夾', async function() {
            let c = init('restoreFail')
            let mp = mockFail('renameSync', isPlace(c), 'EACCES')
            let mr = mockFail('renameSync', isRestore(c), 'EPERM')
            let err = await call(c)
            assert.strict.deepEqual([mp.hit(), mr.hit()], [4, 4], '就位與移回各為首次加重試3次')
            assertFixedErr([err], 'failed to restore result folder', 'EPERM', name)
            assert.strict.deepEqual(readTree(c.fdResult), [])
            let kept = fs.readdirSync(c.fdTemp)
            assert.strict.deepEqual(kept.length, 1)
            assert.strict.deepEqual(readHash(`${c.fdTemp}/${kept[0]}/old`), oldOnly(c))
        })

        //就位與移回皆不得覆蓋其間由他方建立之資料夾(改名不給overwrite); 兩者皆因該資料夾已存在而失敗, 故舊內容保留於暫存資料夾
        it('test renew: 舊內容移開後、新內容就位前目標又出現實體資料夾時, 不覆蓋該資料夾, 本次失敗而舊內容保留於暫存資料夾', async function() {
            let c = init('placeAppeared')
            let num = 0
            let renameOri = fs.renameSync
            addUndo(() => {
                fs.renameSync = renameOri
            })
            //舊內容移開之改名完成後, 隨即由他方建立同名資料夾並放入一檔
            fs.renameSync = (...args) => {
                renameOri.apply(fs, args)
                if (num === 0 && isPath(args[0], c.fd)) {
                    num++
                    fs.mkdirSync(c.fd)
                    fs.writeFileSync(`${c.fd}/other.txt`, 'other', 'utf8')
                }
            }
            let err = await call(c)
            assert.strict.deepEqual(num, 1)
            assert.ok(err !== null, '應失敗')
            assertFixedErr([err], 'failed to restore result folder', undefined, name)
            assert.strict.deepEqual(readTree(c.fdResult), [`${name}/`, `${name}/other.txt`])
            assert.strict.deepEqual(fs.readFileSync(`${c.fd}/other.txt`, 'utf8'), 'other')
            let kept = fs.readdirSync(c.fdTemp)
            assert.strict.deepEqual(kept.length, 1)
            assert.strict.deepEqual(readHash(`${c.fdTemp}/${kept[0]}/old`), oldOnly(c))
        })

        it('test renew: 跨磁碟(改名回EXDEV)時於fd旁複製後替換, 不遺留暫存資料夾', async function() {
            for (let hasOld of [true, false]) {
                let c = init(`cross${hasOld}`, hasOld)
                let m = mockFail('renameSync', isCross(c), 'EXDEV')
                let err = await call(c)
                assert.strict.deepEqual(m.hit(), 1, '跨磁碟不重試')
                assertOk(c, err)
                m.restore()
            }
        })

        it('test renew: 跨磁碟時自fd旁就位短暫遭拒, 重試後替換成功', async function() {
            let c = init('crossPlaceBrief')
            mockFail('renameSync', isCross(c), 'EXDEV')
            let m = mockFail('renameSync', isPlace(c, '.tmp-'), 'EBUSY', 2)
            assertOk(c, await call(c))
            assert.strict.deepEqual(m.hit(), 2)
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
            let m = mockFail('renameSync', isPlace(c, '.tmp-'), 'EBUSY')
            let err = await call(c)
            assert.strict.deepEqual(m.hit(), 4, '首次加重試3次')
            assertKeepOld(c, err, 'failed to replace result folder', 'EBUSY')
        })

        it('test renew: 跨磁碟時舊內容亦無法移回, 舊內容保留於fd旁之暫存資料夾', async function() {
            let c = init('crossRestore')
            mockFail('renameSync', isCross(c), 'EXDEV')
            let mp = mockFail('renameSync', isPlace(c, '.tmp-'), 'EACCES')
            let mr = mockFail('renameSync', isRestore(c, '.tmp-'), 'EPERM')
            let err = await call(c)
            assert.strict.deepEqual([mp.hit(), mr.hit()], [4, 4], '就位與移回各為首次加重試3次')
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

    describe('getResultKind', function() {

        let getResultKind = null

        before(async function() {
            getResultKind = (await import('../src/getResultKind.mjs')).default
        })

        //init, 建立空資料夾
        let init = (tag) => {
            let base = `${fdRoot}/kind/${tag}`
            fs.rmSync(base, { recursive: true, force: true })
            fs.mkdirSync(base, { recursive: true })
            return base
        }

        it('test renew: 沒有項目(含上層為檔案)判為none, 實體資料夾為folder, 檔案與junction(含目標已不存在者)為other', function() {
            let base = init('states')
            fs.mkdirSync(`${base}/dir`)
            fs.writeFileSync(`${base}/file`, 'x', 'utf8')
            mkJunction(`${base}/dir`, `${base}/link`)
            mkJunction(`${base}/gone`, `${base}/dangling`)
            let r = _.map(['missing', 'file/child', 'dir', 'file', 'link', 'dangling'], (name) => getResultKind(`${base}/${name}`))
            assert.strict.deepEqual(r, ['none', 'none', 'folder', 'other', 'other', 'other'])
        })

        it('test renew: 兩次查詢之間項目已消失時判為none', function() {
            let base = init('vanish')
            let fd = `${base}/dir`
            fs.mkdirSync(fd)
            let num = 0
            beforeCall(fs, 'lstatSync', (p) => {
                if (isPath(p, fd)) {
                    num++
                    if (num === 2) {
                        fs.rmdirSync(fd)
                    }
                }
            })
            assert.strict.deepEqual(getResultKind(fd), 'none')
            assert.strict.deepEqual(num, 2)
        })

        it('test renew: 實體資料夾之實際路徑最末段與指定名稱不同(如以8.3短名指定)而上層列舉非連結時, 仍判為folder', function() {
            let base = init('alias')
            let fd = `${base}/dir`
            fs.mkdirSync(fd)
            let m = mockRealAs(fd, path.join(fs.realpathSync.native(base), 'longer-name'))
            assert.strict.deepEqual(getResultKind(fd), 'folder')
            assert.strict.deepEqual(m.hit(), 1)
        })

    })

})
