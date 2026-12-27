import fs from 'fs'
import get from 'lodash-es/get.js'
import each from 'lodash-es/each.js'
import reverse from 'lodash-es/reverse.js'
import isestr from 'wsemi/src/isestr.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import isday from 'wsemi/src/isday.mjs'
import genErr from 'wsemi/src/genErr.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import fsIsPathOverlap from 'wsemi/src/fsIsPathOverlap.mjs'
import fsCleanFolder from 'wsemi/src/fsCleanFolder.mjs'
import fsCreateFolder from 'wsemi/src/fsCreateFolder.mjs'
import fsDeleteFolder from 'wsemi/src/fsDeleteFolder.mjs'
import fsTreeFolder from 'wsemi/src/fsTreeFolder.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import WDwdataBuilder from 'w-dwdata-builder/src/WDwdataBuilder.mjs'
import downloadEqs from './downloadEqs.mjs'
import parseData from './parseData.mjs'
import downloadPics from './downloadPics.mjs'
import cropPic from './cropPic.mjs'
import chkPath from './chkPath.mjs'
import renewFolder from './renewFolder.mjs'
import getResultKind from './getResultKind.mjs'


//mkFolderErr, 工作資料夾無法建立或使用之固定訊息(不帶路徑與原錯誤訊息, 系統錯誤碼設於code), 格式同w-data-scheduler
let mkFolderErr = (name, err) => {
    let msg = `invalid ${name}: can not be created or used as a folder`
    let code = get(err, 'code')
    if (isestr(code)) {
        return genErr(code, msg)
    }
    return new Error(msg)
}


/**
 * 基於檔案之下載台灣氣象署地震數據與任務建構器
 *
 * 因各檔案小，真實數據直接視為hash數據做差異比對
 *
 * 預設funDownload所得各項數據之time為'YYYY-MM-DDTHH:mm:ss+08:00'(臺灣時間，不受執行環境之時區影響)，timeTag為'YYYYMMDDHHmmss'；氣象署端之地震時間非'YYYY-MM-DD HH:mm:ss'(亦收以'T'分隔與前後空白)或日期時間不存在者，該項之time、timeTag與id為空字串。主鍵值取自地震時間者(預設id，或time、timeTag)，任一項主鍵值為空字串即於比對階段取消本輪(w-data-scheduler之行為)：不呼叫funAdd、funModify與funRemove，不更新fdDwCurrent；主鍵值非取自地震時間者(如tag)該項照常處理，時間欄位為空、圖檔網址缺年月
 *
 * 執行階段最新數據放置於fdDwAttime，結束前只把本輪處理成功之項更新至fdDwCurrent(全部成功時為完全同步；處理失敗或未處理之項維持前次內容、下輪重試；本輪取消時不更新)，見w-dwdata-builder
 *
 * 預設之funDownload、funRemove、funAdd與funModify，其資料夾之建立、清空、複製、改名、刪除與查詢失敗時拋出固定訊息之錯誤(不帶路徑與原錯誤訊息，原錯誤帶系統錯誤碼者另設於code)：funRemove、funAdd、funModify失敗者該項列為失敗、下輪重試；funDownload失敗者取消本輪
 *
 * 預設之funDownload、funRemove、funAdd與funModify，其主鍵值字串化後須為單一名稱(以wsemi之isFileName判定：非空、非'.'與'..'、不含'/'、反斜線與NUL，Windows另不得含冒號、'<'、'>'、'"'、'|'、'?'、'*'與控制字元)，不符者不以其寫入或刪除任何檔案：funDownload不寫該項數據檔但仍列入清單，由funRemove、funAdd、funModify將該項列為失敗(本輪不取消)；Windows之保留裝置名(如'CON'、'nul.txt')與以點或空白結尾者，預設funAdd、funModify列為失敗(不下載圖檔，既有之同名結果資料夾不變)，預設funRemove仍可刪除；例外：主鍵值不是非空字串或有限數字(如''、null、undefined、NaN)者，於比對階段取消該輪(w-data-scheduler之行為)，不列入failed
 *
 * 各工作資料夾(fdTagRemove、fdDwAttime、fdDwCurrent、fdResult、fdResultTemp、fdTaskCpActualSrc、fdTaskCpSrc)須兩兩不同且互不包含，違者拒絕(reject)且不建立任何資料夾；以實際位置判定(跟進junction與符號連結，尚未存在者依最長之既存上層推算)，任一路徑之實際位置無從判定(無權限、懸空連結等)亦拒絕
 *
 * 參數依序檢查：dayStart、dayEnd、opt各鍵、資料夾是否重疊，全部通過後才建立資料夾；任一檢查不過即reject且不建立任何資料夾、不呼叫任何處理函數。opt須為一般物件(原型為Object.prototype或null)，只讀其自有屬性且每鍵讀一次；opt未給、null或各鍵為undefined、null者取預設；keyId、各資料夾、各處理函數與timeToleranceRemove給了而無效即reject，useShowLog無效取預設true
 *
 * @param {String} dayStart 輸入數據開始日字串，需為'YYYY-MM-DD'格式之有效日期，如'2022-01-01'，氣象署端為整日含括故當日數據亦會取得
 * @param {String} dayEnd 輸入數據結束日字串，需為'YYYY-MM-DD'格式之有效日期，如'2022-12-31'，氣象署端為整日含括故當日數據亦會取得
 * @param {Object} [opt={}] 輸入設定物件，須為一般物件，預設{}
 * @param {String} [opt.keyId='id'] 輸入各筆數據之主鍵字串，須為非空白字串，使用預設funDownload、funRemove、funAdd或funModify時各筆主鍵值須為單一名稱(見上方說明)，預設'id'
 * @param {String} [opt.fdTagRemove='./_tagRemove'] 輸入暫存標記為刪除數據資料夾字串，須為非空白字串(各資料夾同)，預設'./_tagRemove'
 * @param {String} [opt.fdDwAttime='./_dwAttime'] 輸入當前下載數據資料夾字串，各項數據存為<主鍵值>.json，預設funDownload每次執行時清空此資料夾，故勿放置其他檔案或其他工作資料夾，須為實體資料夾(不得為連結)，預設'./_dwAttime'
 * @param {String} [opt.fdDwCurrent='./_dwCurrent'] 輸入已下載數據資料夾字串，預設'./_dwCurrent'
 * @param {String} [opt.fdResult='./_result'] 輸入已下載數據所連動生成數據資料夾字串，預設'./_result'
 * @param {String} [opt.fdResultTemp='./_resultTemp'] 輸入預設funAdd與funModify下載與處理圖檔之暫存資料夾字串，建議與fdResult位於同一磁碟(否則另需複製)，預設'./_resultTemp'
 * @param {String} [opt.fdTaskCpActualSrc='./_taskCpActualSrc'] 輸入任務狀態之來源端完整資料夾字串，預設'./_taskCpActualSrc'
 * @param {String} [opt.fdTaskCpSrc='./_taskCpSrc'] 輸入任務狀態之來源端資料夾字串，預設'./_taskCpSrc'
 * @param {Object} [opt.srLog=null] 輸入事件紀錄物件，需提供函數info、warn與error，各接收一紀錄物件，供偵測數據變更時紀錄各階段事件，未提供時不進行紀錄，warn用於逐項處理有失敗之彙總(fail-items-stage-main)與更新fdDwCurrent時未套用之項(move-data-to-current)，預設null
 * @param {Boolean} [opt.useShowLog=true] 輸入是否於偵測過程將錯誤與取消訊息輸出至console布林值，非布林值取預設，預設true
 * @param {Function} [opt.funDownload=null] 輸入取得當前下載數據之函數，回傳資料陣列，未給予時自氣象署下載後清空fdDwAttime，再將各項寫為fdDwAttime/<主鍵值>.json(主鍵值不能作為單一名稱之項不寫檔，仍列入清單)；自定義函數亦須將各項寫入fdDwAttime並自行清除不在本次數據內之舊檔，否則舊檔會於全部成功之輪同步回fdDwCurrent而重複判為刪除，預設null
 * @param {Function} [opt.funGetCurrent=null] 輸入取得已下載數據之函數，回傳資料陣列，未給予時讀取fdDwCurrent第1層之各數據檔，預設null
 * @param {Function} [opt.funAdd=null] 輸入當有新資料時，需要連動處理之函數，須可重複執行，未給予時於fdResultTemp下載地震圖檔並裁切，全部成功後才以其替換fdResult/<主鍵值>資料夾(不存在時建立)，任一步失敗時該資料夾既有內容不變且該項失敗(替換時資料夾內有檔案被其他程式開著者，每次改名重試至多3次，同步等待合計約0.3秒；僅於換上新內容及移回舊內容皆失敗時，舊內容保留於暫存資料夾)，該位置為檔案或連結時該項失敗，預設null
 * @param {Function} [opt.funModify=null] 輸入當有資料需更新時，需要連動處理之函數，須可重複執行，未給予時同funAdd之預設處理，預設null
 * @param {Function} [opt.funRemove=null] 輸入當有資料需刪除時，需要連動處理之函數，須可重複執行，未給予時刪除fdResult/<主鍵值>資料夾，該位置不存在視為已刪除，為檔案或連結時不刪除且該項失敗，預設null
 * @param {Number} [opt.timeToleranceRemove=0] 輸入刪除任務之防抖時長，單位ms，須為非負整數(數字字串亦可)，預設0，代表不使用。只延後移除觸發任務紀錄：偵測到缺漏之當輪仍立即呼叫funRemove(預設funRemove即刪除該項之結果資料夾)，見w-data-scheduler之README〈何時用 / 不適用〉
 * @returns {Promise} 回傳Promise，resolve回傳事件物件，可呼叫函數on監聽change事件與end事件，end事件之監聽函數接收本輪結果物件{ success, failed, msgCancel }(格式見w-dwdata-builder)；reject回傳Error，訊息為固定詞彙(不帶傳入之值)：'invalid dayStart: must be a valid day in YYYY-MM-DD'(dayEnd同)、'invalid opt: must be a readable object'、'invalid opt.<鍵>: must be <種類>'、'invalid working folders: they must not be the same or contain one another'、'invalid working folders: they must be paths whose real location can be read'、'invalid <資料夾鍵>: can not be created or used as a folder'(系統錯誤碼設於code)
 * @example
 *
 * import w from 'wsemi'
 * import WDwdataTweq from './src/WDwdataTweq.mjs'
 *
 * //fdTagRemove
 * let fdTagRemove = `./_tagRemove`
 * w.fsCleanFolder(fdTagRemove)
 *
 * //fdDwAttime
 * let fdDwAttime = `./_dwAttime`
 * w.fsCleanFolder(fdDwAttime)
 *
 * //fdDwCurrent
 * let fdDwCurrent = `./_dwCurrent`
 * w.fsCleanFolder(fdDwCurrent)
 *
 * //fdResult
 * let fdResult = `./_result`
 * w.fsCleanFolder(fdResult)
 *
 * //fdResultTemp
 * let fdResultTemp = `./_resultTemp`
 * w.fsCleanFolder(fdResultTemp)
 *
 * //fdTaskCpActualSrc
 * let fdTaskCpActualSrc = `./_taskCpActualSrc`
 * w.fsCleanFolder(fdTaskCpActualSrc)
 *
 * //fdTaskCpSrc
 * let fdTaskCpSrc = `./_taskCpSrc`
 * w.fsCleanFolder(fdTaskCpSrc)
 *
 * let dayStart = '2022-01-01'
 * let dayEnd = '2022-12-31'
 * let opt = {
 *     fdTagRemove,
 *     fdDwAttime,
 *     fdDwCurrent,
 *     fdResult,
 *     fdResultTemp,
 *     fdTaskCpActualSrc,
 *     fdTaskCpSrc,
 *     // srLog,
 *     // useShowLog,
 *     // funDownload,
 *     // funGetCurrent,
 *     // funRemove,
 *     // funAdd,
 *     // funModify,
 * }
 * let ev = await WDwdataTweq(dayStart, dayEnd, opt)
 *     .catch((err) => {
 *         console.log(err)
 *     })
 * ev.on('change', (msg) => {
 *     delete msg.type
 *     console.log('change', msg)
 * })
 * // change { event: 'start', msg: 'running...' }
 * // change { event: 'proc-callfun-afterStart', msg: 'start...' }
 * // change { event: 'proc-callfun-afterStart', msg: 'done' }
 * // change { event: 'proc-callfun-download', msg: 'start...' }
 * // change { event: 'proc-callfun-download', num: 2, msg: 'done' }
 * // change { event: 'proc-callfun-getCurrent', msg: 'start...' }
 * // change { event: 'proc-callfun-getCurrent', num: 0, msg: 'done' }
 * // change { event: 'proc-compare', msg: 'start...' }
 * // change { event: 'proc-compare', numRemove: 0, numAdd: 2, numModify: 0, numSame: 0, msg: 'done' }
 * // change { event: 'proc-add-callfun-add', id: '111001', msg: 'start...' }
 * // change { event: 'proc-add-callfun-add', id: '111001', msg: 'done' }
 * // change { event: 'proc-add-callfun-add', id: '111002', msg: 'start...' }
 * // change { event: 'proc-add-callfun-add', id: '111002', msg: 'done' }
 * // ...
 *
 */
let WDwdataTweq = async(dayStart, dayEnd, opt = {}) => {

    //check dayStart, isday須為'YYYY-MM-DD'格式且日期確實存在; 必須參數之檢查先於opt
    if (!isday(dayStart)) {
        throw new Error(`invalid dayStart: must be a valid day in YYYY-MM-DD`)
    }

    //check dayEnd
    if (!isday(dayEnd)) {
        throw new Error(`invalid dayEnd: must be a valid day in YYYY-MM-DD`)
    }

    //rd, 讀取選項(wsemi getOptReader: opt須為一般物件, 只讀其自有屬性, 每鍵只讀一次); 影響刪除時機、資料口徑、寫入目標或呼叫之函數之鍵以嚴格讀取, 給了而無效即reject, 未給(undefined與null)取預設; useShowLog無效取預設; 全部檢測通過後才建立任何資料夾
    let rd = getOptReader('w-dwdata-tweq WDwdataTweq', opt)

    //isestrNonBlank
    let isestrNonBlank = (v) => {
        return typeof v === 'string' && v.trim() !== ''
    }

    //timeToleranceRemove, 刪除任務之防抖時長(ms), 0代表不使用; 數字字串照收, 非負整數以外拒絕, 不得靜默變成0(關閉防抖)
    let timeToleranceRemove = rd.strictInt('timeToleranceRemove', 0, { min: 0 }, 'a non-negative integer')

    //keyId, 各筆數據之主鍵字串
    let keyId = rd.strict('keyId', 'id', isestrNonBlank, 'a non-empty string')

    //fdTagRemove, 暫存標記為刪除數據資料夾
    let fdTagRemove = rd.strictPath('fdTagRemove', './_tagRemove', { nonBlank: true })

    //fdDwAttime
    let fdDwAttime = rd.strictPath('fdDwAttime', './_dwAttime', { nonBlank: true })

    //fdDwCurrent
    let fdDwCurrent = rd.strictPath('fdDwCurrent', './_dwCurrent', { nonBlank: true })

    //fdResult
    let fdResult = rd.strictPath('fdResult', './_result', { nonBlank: true })

    //fdResultTemp, 預設funAdd與funModify下載與處理圖檔之暫存資料夾
    let fdResultTemp = rd.strictPath('fdResultTemp', './_resultTemp', { nonBlank: true })

    //fdTaskCpActualSrc, 儲存完整任務狀態資料夾
    let fdTaskCpActualSrc = rd.strictPath('fdTaskCpActualSrc', './_taskCpActualSrc', { nonBlank: true })

    //fdTaskCpSrc
    let fdTaskCpSrc = rd.strictPath('fdTaskCpSrc', './_taskCpSrc', { nonBlank: true })

    //funDownload, funGetCurrent, funAdd, funModify, funRemove, 未給(null)才用預設函數; 給了而非函數即拒絕, 不得改跑會刪檔或連網之預設函數
    let funDownload = rd.strict('funDownload', null, isfun, 'a function')
    let funGetCurrent = rd.strict('funGetCurrent', null, isfun, 'a function')
    let funAdd = rd.strict('funAdd', null, isfun, 'a function')
    let funModify = rd.strict('funModify', null, isfun, 'a function')
    let funRemove = rd.strict('funRemove', null, isfun, 'a function')

    //useShowLog
    let useShowLog = rd('useShowLog', true, isbol, 'a boolean', 'true')

    //srLog, 原值轉交
    let srLog = rd.read('srLog')

    //check, 各工作資料夾須兩兩不同且互不包含(預設funDownload清空fdDwAttime、預設funRemove等刪除fdResult內之資料夾), 依實際位置判定(跟進junction與符號連結), 判不出者拒絕, 先於建立任何資料夾
    let hasOverlap = null
    try {
        hasOverlap = fsIsPathOverlap([fdTagRemove, fdDwAttime, fdDwCurrent, fdResult, fdResultTemp, fdTaskCpActualSrc, fdTaskCpSrc])
    }
    catch (err) {
        throw new Error(chkPath.msgUnreadable)
    }
    if (hasOverlap) {
        throw new Error(chkPath.msgOverlap)
    }

    //建立工作資料夾, fdTagRemove由排程器於使用刪除防抖時建立; 建不起來或不是資料夾(跟進連結)即reject
    each({ fdDwAttime, fdDwCurrent, fdResult, fdResultTemp, fdTaskCpActualSrc, fdTaskCpSrc }, (fd, name) => {
        try {
            chkFsResult(fsCreateFolder(fd, { followLink: true }), 'failed to create folder')
        }
        catch (err) {
            throw mkFolderErr(name, err)
        }
    })

    //funDownloadDef
    let funDownloadDef = async() => {

        //downloadEqs
        let v = await downloadEqs(dayStart, dayEnd)
        // console.log('downloadEqs', v)

        //parseData
        let eqs = parseData(v)
        // console.log('eqsAtt', eqsAtt, size(eqsAtt))

        //reverse
        eqs = reverse(eqs)

        //清空fdDwAttime使其僅含本次下載之項, 否則已移出下載區間之舊檔於全部成功之輪會被同步回fdDwCurrent, 下輪再次判為刪除; 清空失敗即取消本輪
        //下載失敗或無數據之輪不同步, 故清空不影響fdDwCurrent
        chkFsResult(fsCleanFolder(fdDwAttime), 'failed to clean fdDwAttime')

        each(eqs, (v) => {

            //check, 主鍵值不能作為fdDwAttime內之單一名稱者不寫任何檔, 仍列入清單, 由逐項處理函數判為失敗, 不中止本輪
            if (chkPath.isItemName(fdDwAttime, v[keyId])) {

                let fp = `${fdDwAttime}/${v[keyId]}.json`

                fs.writeFileSync(fp, JSON.stringify(v), 'utf8')

            }

        })

        return eqs
    }
    if (funDownload === null) {
        funDownload = funDownloadDef
    }

    //funGetCurrentDef
    let funGetCurrentDef = async() => {

        //vfps
        let vfps = fsTreeFolder(fdDwCurrent, { levelLimit: 1 })
        // console.log('vfps', vfps)

        //eqs
        let eqs = []
        each(vfps, (v) => {

            let j = fs.readFileSync(v.path, 'utf8')
            let eq = JSON.parse(j)

            eqs.push(eq)

        })

        return eqs
    }
    if (funGetCurrent === null) {
        funGetCurrent = funGetCurrentDef
    }

    //funRemoveDef
    let funRemoveDef = async(v) => {

        //fd, 主鍵值不能作為單一名稱者拋錯
        let fd = chkPath.getFdItem(fdResult, v[keyId])

        //kind, 判不出者getResultKind拋錯, 不刪除
        let kind = getResultKind(fd)

        //check
        if (kind === 'none') {
            return //目標不存在視為已刪除
        }

        //check, 存在而非實體資料夾(檔案、符號連結、junction含掛載點型者)不刪除且判為失敗
        if (kind === 'other') {
            throw new Error('result folder is not a folder')
        }

        chkFsResult(fsDeleteFolder(fd), 'failed to delete result folder')

    }
    if (funRemove === null) {
        funRemove = funRemoveDef
    }

    //downloadAndCropPics
    let downloadAndCropPics = async(fd, v) => {

        await downloadPics(fd, v)

        let fnIn = 'picEqReport.gif'
        let fpIn = `${fd}/${fnIn}`
        let fnOut = 'picEqIntensityList.gif'
        let fpOut = `${fd}/${fnOut}`
        await cropPic(fpIn, fpOut, 364, 199, 276, 204)

    }

    //renewResult, 預設funAdd與funModify之處理: 於fdResultTemp下載圖檔並裁切, 全部成功後才替換fdResult/<主鍵值>, 任一步失敗時既有結果不變
    let renewResult = async(v) => {

        //fd, 主鍵值不能作為單一名稱者, 或於Windows為保留裝置名、以點或空白結尾者拋錯
        let fd = chkPath.getFdItemNew(fdResult, v[keyId])

        await renewFolder(fd, fdResultTemp, async(fdNew) => {
            await downloadAndCropPics(fdNew, v)
        })

    }

    //funAddDef
    let funAddDef = async(v) => {

        await renewResult(v)

    }
    if (funAdd === null) {
        funAdd = funAddDef
    }

    //funModifyDef
    let funModifyDef = async(v) => {

        await renewResult(v)

    }
    if (funModify === null) {
        funModify = funModifyDef
    }

    let optBdr = {
        keyId,
        fdTagRemove,
        fdDwAttime,
        fdDwCurrent,
        // fdResult, //WDwdataBuilder不需要
        fdTaskCpActualSrc,
        fdTaskCpSrc,
        srLog,
        useShowLog,
        funDownload,
        funGetCurrent,
        funRemove,
        funAdd,
        funModify,
        timeToleranceRemove,
    }
    let ev = await WDwdataBuilder(optBdr)

    return ev
}


export default WDwdataTweq
