import './lib/netGuard.mjs'
import fs from 'fs'
import _ from 'lodash-es'
import w from 'wsemi'
import assert from 'assert'
import WDwdataTweq from '../src/WDwdataTweq.mjs'
import { eq114115, eq114116 } from './lib/genEqs.mjs'
import { cleanRoot } from './lib/runTools.mjs'


describe('srLog', function() {

    //fdRoot, 本檔測試資料夾
    let fdRoot = './test/_tmp/srLog'

    after(function() {
        cleanRoot(fdRoot)
    })

    //msgErrFunAdd, funAdd拋出之錯誤訊息
    let msgErrFunAdd = 'mock error from funAdd'

    //msgErrFunDownload, funDownload拋出之錯誤訊息
    let msgErrFunDownload = 'mock error from funDownload'

    //eqsDownload, 下載數據, 因funAdd與funModify皆已於各測試覆寫故無須提供圖檔網址
    let eqsDownload = [
        eq114115,
        eq114116,
    ]

    //eqsCurrent, 前次數據, 預置於fdDwCurrent, 故差異為新增1筆id[114116]
    let eqsCurrent = [
        eqsDownload[0],
    ]

    //rmTime, 移除紀錄內之執行時間欄位
    let rmTime = (v) => {
        let r = { ...v }
        delete r.timeRunStart
        delete r.timeRunEnd
        delete r.timeRunSpent
        return r
    }

    //test, 執行一次偵測並蒐集srLog各函數與change事件所收到之紀錄
    let test = async(opt = {}) => {

        //useSrLog, 是否提供srLog
        let useSrLog = _.get(opt, 'useSrLog', true)

        //keysSrLog, srLog內所提供之函數
        let keysSrLog = _.get(opt, 'keysSrLog', ['info', 'warn', 'error'])

        //errFunAdd, funAdd是否拋錯
        let errFunAdd = _.get(opt, 'errFunAdd', false)

        //errFunDownload, funDownload是否拋錯
        let errFunDownload = _.get(opt, 'errFunDownload', false)

        //useShowLog, 未給予時不傳入optTweq, 用以驗證預設值
        let useShowLog = _.get(opt, 'useShowLog', null)

        //tag, 各測試使用獨立資料夾
        let tag = _.get(opt, 'tag', 'c0')

        let pm = w.genPm()

        //msChange, msInfo, msWarn, msError
        let msChange = []
        let msInfo = []
        let msWarn = []
        let msError = []

        //nArgs, 各次呼叫srLog函數所接收之參數數量
        let nArgs = []

        //msConsole, 攔截console.log之輸出
        let msConsole = []
        let consoleLogOri = console.log
        console.log = (...args) => {
            msConsole.push(args)
        }

        //fdTagRemove
        let fdTagRemove = `${fdRoot}/${tag}_tagRemove`
        w.fsCleanFolder(fdTagRemove)

        //fdDwAttime
        let fdDwAttime = `${fdRoot}/${tag}_dwAttime`
        w.fsCleanFolder(fdDwAttime)

        //fdDwCurrent, 預置前次數據, 供funGetCurrent取得
        let fdDwCurrent = `${fdRoot}/${tag}_dwCurrent`
        w.fsCleanFolder(fdDwCurrent)
        _.each(eqsCurrent, (v) => {
            fs.writeFileSync(`${fdDwCurrent}/${v.id}.json`, JSON.stringify(v), 'utf8')
        })

        //fdResult
        let fdResult = `${fdRoot}/${tag}_result`
        w.fsCleanFolder(fdResult)

        //fdResultTemp
        let fdResultTemp = `${fdRoot}/${tag}_resultTemp`
        w.fsCleanFolder(fdResultTemp)

        //fdTaskCpActualSrc
        let fdTaskCpActualSrc = `${fdRoot}/${tag}_taskCpActualSrc`
        w.fsCleanFolder(fdTaskCpActualSrc)

        //fdTaskCpSrc
        let fdTaskCpSrc = `${fdRoot}/${tag}_taskCpSrc`
        w.fsCleanFolder(fdTaskCpSrc)

        //funDownload
        let funDownload = async() => {

            if (errFunDownload) {
                throw new Error(msgErrFunDownload)
            }

            //eqs
            let eqs = eqsDownload

            _.each(eqs, (v) => {

                let fp = `${fdDwAttime}/${v.id}.json`

                fs.writeFileSync(fp, JSON.stringify(v), 'utf8')

            })

            return eqs
        }

        //funRemove, 覆寫為不下載圖檔
        let funRemove = async(v) => {

            let fd = `${fdResult}/${v.id}`

            if (w.fsIsFolder(fd)) {
                w.fsDeleteFolder(fd)
            }

        }

        //funAdd, 覆寫為不下載圖檔
        let funAdd = async(v) => {

            let fd = `${fdResult}/${v.id}`

            if (w.fsIsFolder(fd)) {
                w.fsCleanFolder(fd)
            }

            //do somethings, 模擬處理時拋錯
            if (errFunAdd) {
                throw new Error(msgErrFunAdd)
            }

        }

        //funModify, 覆寫為不下載圖檔
        let funModify = async(v) => {

            let fd = `${fdResult}/${v.id}`

            if (w.fsIsFolder(fd)) {
                w.fsCleanFolder(fd)
            }

            //do somethings

        }

        //srLog
        let srLogAll = {
            info: (...args) => {
                nArgs.push(_.size(args))
                msInfo.push({ ...args[0] })
            },
            warn: (...args) => {
                nArgs.push(_.size(args))
                msWarn.push({ ...args[0] })
            },
            error: (...args) => {
                nArgs.push(_.size(args))
                msError.push({ ...args[0] })
            },
        }
        let srLog = null
        if (useSrLog) {
            srLog = _.pick(srLogAll, keysSrLog)
        }

        let dayStart = '2022-01-01'
        let dayEnd = '2022-12-31'
        let optTweq = {
            fdTagRemove,
            fdDwAttime,
            fdDwCurrent,
            fdResult,
            fdResultTemp,
            fdTaskCpActualSrc,
            fdTaskCpSrc,
            srLog,
            funDownload,
            funRemove,
            funAdd,
            funModify,
        }
        if (_.isBoolean(useShowLog)) {
            optTweq.useShowLog = useShowLog
        }
        let ev = await WDwdataTweq(dayStart, dayEnd, optTweq)
            .catch((err) => {
                console.log(err)
            })
        ev.on('change', (msg) => {
            msChange.push({ ...msg })
        })
        ev.on('end', () => {

            w.fsDeleteFolder(fdTagRemove)
            w.fsDeleteFolder(fdDwAttime)
            w.fsDeleteFolder(fdDwCurrent)
            w.fsDeleteFolder(fdResult)
            w.fsDeleteFolder(fdResultTemp)
            w.fsDeleteFolder(fdTaskCpActualSrc)
            w.fsDeleteFolder(fdTaskCpSrc)

            console.log = consoleLogOri

            pm.resolve({ msChange, msInfo, msWarn, msError, nArgs, msConsole })
        })

        return pm
    }

    //msChangeNormal, 無錯誤時各階段所發送之紀錄
    let msChangeNormal = [
        { type: 'info', event: 'start', msg: 'running...' },
        { type: 'info', event: 'proc-callfun-afterStart', msg: 'start...' },
        { type: 'info', event: 'proc-callfun-afterStart', msg: 'done' },
        { type: 'info', event: 'proc-callfun-download', msg: 'start...' },
        { type: 'info', event: 'proc-callfun-download', num: 2, msg: 'done' },
        { type: 'info', event: 'proc-callfun-getCurrent', msg: 'start...' },
        { type: 'info', event: 'proc-callfun-getCurrent', num: 1, msg: 'done' },
        { type: 'info', event: 'proc-compare', msg: 'start...' },
        {
            type: 'info',
            event: 'proc-compare',
            numRemove: 0,
            numAdd: 1,
            numModify: 0,
            numSame: 1,
            msg: 'done'
        },
        { type: 'info', event: 'proc-add-callfun-add', id: '114116', msg: 'start...' },
        { type: 'info', event: 'proc-add-callfun-add', id: '114116', msg: 'done' },
        { type: 'info', event: 'proc-callfun-beforeEnd', msg: 'start...' },
        { type: 'info', event: 'proc-callfun-beforeEnd', msg: 'done' },
        { type: 'info', event: 'end', msg: 'done' },
    ]

    //msChangeError, funAdd拋錯時各階段所發送之紀錄, 單項處理失敗不取消本輪(w-data-scheduler 1.0.77起), 故無cancel-stage-main與cancel-stage-beforeEnd; 逐項處理結束後另發出1筆warn彙總紀錄fail-items-stage-main, 其後照常執行beforeEnd
    let msChangeError = [
        { type: 'info', event: 'start', msg: 'running...' },
        { type: 'info', event: 'proc-callfun-afterStart', msg: 'start...' },
        { type: 'info', event: 'proc-callfun-afterStart', msg: 'done' },
        { type: 'info', event: 'proc-callfun-download', msg: 'start...' },
        { type: 'info', event: 'proc-callfun-download', num: 2, msg: 'done' },
        { type: 'info', event: 'proc-callfun-getCurrent', msg: 'start...' },
        { type: 'info', event: 'proc-callfun-getCurrent', num: 1, msg: 'done' },
        { type: 'info', event: 'proc-compare', msg: 'start...' },
        {
            type: 'info',
            event: 'proc-compare',
            numRemove: 0,
            numAdd: 1,
            numModify: 0,
            numSame: 1,
            msg: 'done'
        },
        { type: 'info', event: 'proc-add-callfun-add', id: '114116', msg: 'start...' },
        { type: 'error', event: 'proc-add-callfun-add', id: '114116', msg: msgErrFunAdd },
        {
            type: 'warn',
            event: 'fail-items-stage-main',
            numFail: 1,
            items: [{ id: '114116', mode: 'add', event: 'proc-add-callfun-add', msg: 'funAdd failed' }],
            msg: 'some items failed'
        },
        { type: 'info', event: 'proc-callfun-beforeEnd', msg: 'start...' },
        { type: 'info', event: 'proc-callfun-beforeEnd', msg: 'done' },
        { type: 'info', event: 'end', msg: 'done' },
    ]

    //msChangeErrDownload, funDownload拋錯時各階段所發送之紀錄, 因下載階段事件名固定為proc-callfun-download, 故取消訊息亦須為error at proc-callfun-download
    let msChangeErrDownload = [
        { type: 'info', event: 'start', msg: 'running...' },
        { type: 'info', event: 'proc-callfun-afterStart', msg: 'start...' },
        { type: 'info', event: 'proc-callfun-afterStart', msg: 'done' },
        { type: 'info', event: 'proc-callfun-download', msg: 'start...' },
        { type: 'error', event: 'proc-callfun-download', msg: msgErrFunDownload },
        { type: 'info', event: 'cancel-stage-main', msg: 'error at proc-callfun-download' },
        { type: 'info', event: 'proc-callfun-beforeEnd', msg: 'start...' },
        { type: 'info', event: 'proc-callfun-beforeEnd', msg: 'done' },
        { type: 'info', event: 'cancel-stage-beforeEnd', msg: 'error at proc-callfun-download' },
        { type: 'info', event: 'end', msg: 'done' },
    ]

    //pickByType, 自change紀錄取出指定type者, 並還原成srLog所接收之紀錄(不含type)
    let pickByType = (ms, type) => {
        return ms
            .filter((v) => {
                return v.type === type
            })
            .map((v) => {
                let r = { ...v }
                delete r.type
                return r
            })
    }

    it('test srLog: 提供info與warn與error時, 各階段事件紀錄於srLog.info', async () => {
        let r = await test({ tag: 'c1' })
        let rr = pickByType(msChangeNormal, 'info')
        assert.strict.deepEqual(r.msInfo.map(rmTime), rr)
    })

    it('test srLog: 提供info與warn與error時, srLog各函數僅接收一紀錄物件', async () => {
        let r = await test({ tag: 'c2' })
        let rr = _.uniq(r.nArgs)
        assert.strict.deepEqual(rr, [1])
    })

    it('test srLog: 提供info與warn與error時, srLog紀錄與change事件內容一致且type為info', async () => {
        let r = await test({ tag: 'c3' })
        let rr = r.msInfo.map((v) => {
            return { type: 'info', ...v }
        })
        assert.strict.deepEqual(r.msChange, rr)
    })

    it('test srLog: 無錯誤時不呼叫srLog.warn與srLog.error', async () => {
        let r = await test({ tag: 'c4' })
        let rr = { numWarn: 0, numError: 0 }
        assert.strict.deepEqual({ numWarn: _.size(r.msWarn), numError: _.size(r.msError) }, rr)
    })

    it('test srLog: funAdd拋錯時, 錯誤紀錄於srLog.error且change事件type為error', async () => {
        let r = await test({ tag: 'c5', errFunAdd: true })
        let rr = pickByType(msChangeError, 'error')
        assert.strict.deepEqual(r.msError, rr)
        assert.strict.deepEqual(pickByType(r.msChange, 'error'), rr)
    })

    it('test srLog: funAdd拋錯時, 不取消本輪, 結束階段仍紀錄於srLog.info', async () => {
        let r = await test({ tag: 'c6', errFunAdd: true })
        let rr = pickByType(msChangeError, 'info')
        assert.strict.deepEqual(r.msInfo.map(rmTime), rr)
    })

    it('test srLog: funAdd拋錯時, 失敗彙總紀錄於srLog.warn且change事件type為warn', async () => {
        let r = await test({ tag: 'c13', errFunAdd: true })
        let rr = pickByType(msChangeError, 'warn')
        assert.strict.deepEqual(r.msWarn, rr)
        assert.strict.deepEqual(pickByType(r.msChange, 'warn'), rr)
    })

    it('test srLog: 僅提供info時, 未提供之warn與error不影響change事件發送', async () => {
        let r = await test({ tag: 'c7', errFunAdd: true, keysSrLog: ['info'] })
        let rr = msChangeError
        assert.strict.deepEqual(r.msChange.map(rmTime), rr)
        assert.strict.deepEqual(r.msInfo.map(rmTime), pickByType(msChangeError, 'info'))
        assert.strict.deepEqual(_.size(r.msWarn), 0)
        assert.strict.deepEqual(_.size(r.msError), 0)
    })

    it('test srLog: 未提供srLog時, change事件仍完整發送', async () => {
        let r = await test({ tag: 'c8', errFunAdd: true, useSrLog: false })
        let rr = msChangeError
        assert.strict.deepEqual(r.msChange.map(rmTime), rr)
    })

    //cntConsole, 統計console.log所收到之輸出類別
    let cntConsole = (ms) => {
        let numErr = _.size(ms.filter((v) => {
            return _.get(v, [0]) instanceof Error
        }))
        let numCancel = _.size(ms.filter((v) => {
            return _.get(v, [0]) === 'error occurred, task canceled'
        }))
        return { numErr, numCancel, numAll: _.size(ms) }
    }

    it('test useShowLog: 預設為true時, funAdd拋錯之錯誤輸出至console, 本輪不取消故無取消訊息', async () => {
        let r = await test({ tag: 'c9', errFunAdd: true })
        let rr = { numErr: 1, numCancel: 0, numAll: 1 } //funAdd之catch輸出1次錯誤, 單項失敗不取消本輪
        assert.strict.deepEqual(cntConsole(r.msConsole), rr)
    })

    it('test useShowLog: 預設為true時, funDownload拋錯之錯誤與取消訊息輸出至console', async () => {
        let r = await test({ tag: 'c14', errFunDownload: true })
        let rr = { numErr: 1, numCancel: 2, numAll: 3 } //funDownload之catch輸出1次錯誤, 主階段與結束前階段各輸出1次取消訊息
        assert.strict.deepEqual(cntConsole(r.msConsole), rr)
    })

    it('test useShowLog: 為false時, 不輸出至console', async () => {
        let rr = { numErr: 0, numCancel: 0, numAll: 0 }
        let r = await test({ tag: 'c10', errFunAdd: true, useShowLog: false })
        assert.strict.deepEqual(cntConsole(r.msConsole), rr)
        let rDl = await test({ tag: 'c10dl', errFunDownload: true, useShowLog: false })
        assert.strict.deepEqual(cntConsole(rDl.msConsole), rr)
    })

    it('test useShowLog: 為false時, srLog紀錄不受影響', async () => {
        let r = await test({ tag: 'c11', errFunAdd: true, useShowLog: false })
        assert.strict.deepEqual(r.msInfo.map(rmTime), pickByType(msChangeError, 'info'))
        assert.strict.deepEqual(r.msWarn, pickByType(msChangeError, 'warn'))
        assert.strict.deepEqual(r.msError, pickByType(msChangeError, 'error'))
    })

    it('test srLog: funDownload拋錯時, 取消訊息使用下載階段事件名', async () => {
        let r = await test({ tag: 'c12', errFunDownload: true })
        let rr = msChangeErrDownload
        assert.strict.deepEqual(r.msChange.map(rmTime), rr)
    })

})
