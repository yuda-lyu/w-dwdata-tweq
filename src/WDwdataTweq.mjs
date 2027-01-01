import each from 'lodash-es/each.js'
import reverse from 'lodash-es/reverse.js'
import isbol from 'wsemi/src/isbol.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import isday from 'wsemi/src/isday.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import fsIsPathOverlap from 'wsemi/src/fsIsPathOverlap.mjs'
import fsCleanFolder from 'wsemi/src/fsCleanFolder.mjs'
import fsCreateFolder from 'wsemi/src/fsCreateFolder.mjs'
import fsDeleteFolder from 'wsemi/src/fsDeleteFolder.mjs'
import fsWriteTextAtomic from 'wsemi/src/fsWriteTextAtomic.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import WDwdataBuilder from 'w-dwdata-builder/src/WDwdataBuilder.mjs'
import genIsCaseDup from 'w-dwdata-builder/src/genIsCaseDup.mjs'
import downloadEqs from './downloadEqs.mjs'
import parseData from './parseData.mjs'
import downloadPics from './downloadPics.mjs'
import cropPic from './cropPic.mjs'
import chkPath from './chkPath.mjs'
import toAbsPath from './toAbsPath.mjs'
import chkFolderLink from './chkFolderLink.mjs'
import renewFolder from './renewFolder.mjs'
import getResultKind from './getResultKind.mjs'


/**
 * 基於檔案之下載台灣氣象署地震數據與任務建構器
 *
 * 因各檔案小，真實數據直接視為hash數據做差異比對
 *
 * 預設funDownload所得各項數據之time為'YYYY-MM-DDTHH:mm:ss+08:00'(臺灣時間，不受執行環境之時區影響)，timeTag為'YYYYMMDDHHmmss'；氣象署端之地震時間非'YYYY-MM-DD HH:mm:ss'(亦收以'T'分隔與前後空白)或日期時間不存在者，該項之time、timeTag與id為空字串；地震編號不是正整數者，該項之id為空字串。主鍵值取自地震時間者(預設id，或time、timeTag)，任一項主鍵值為空字串即於比對階段取消本輪(w-data-scheduler之行為)：不呼叫funAdd、funModify與funRemove，不更新fdDwCurrent；主鍵值非取自地震時間者(如tag)該項照常處理，時間欄位為空、圖檔網址缺年月
 *
 * 執行階段最新數據放置於fdDwAttime，結束前只把本輪處理成功之項更新至fdDwCurrent(全部成功時為完全同步；處理失敗或未處理之項維持前次內容、下輪重試；本輪取消時不更新)，見w-dwdata-builder
 *
 * 未給funGetCurrent時由w-dwdata-builder讀取fdDwCurrent，只取第1層之`<主鍵值>.json`檔案，其他檔案與子資料夾略過；內容不是JSON、不是一般物件或主鍵值與檔名不符者視為沒有該項(本輪下載有該項時以新增重新處理)，由change事件(type為warn)與srLog.warn各記一筆(read-data-from-current)；兩者皆於完全同步時自fdDwCurrent清除(本次清單內有不能作檔名之主鍵值之輪不完全同步)。讀取本身失敗(檔案被占用、沒有權限)或fdDwCurrent第1層有連結者，取消本輪
 *
 * 預設之funDownload向氣象署查詢失敗(逾時60秒、連線失敗、HTTP狀態碼非2xx、回應不是JSON)時，取消本輪且不清空fdDwAttime，error事件之msg為固定訊息(不帶網址、回應內容與原錯誤訊息)並帶code(E_TIMEOUT、系統錯誤碼或E_NETWORK、E_HTTP、E_RESPONSE)，已收到狀態碼者(含讀取回應本文時逾時或斷線)另帶httpStatus；查詢成功而沒有數據者以'no data'取消本輪。氣象署之回應有data欄而不是陣列者亦取消本輪(E_RESPONSE)
 *
 * 預設之funDownload、funRemove、funAdd與funModify及fdDwCurrent之讀取，其檔案之讀寫與資料夾之建立、清空、複製、改名、刪除、查詢失敗時拋出固定訊息之錯誤(不帶路徑與原錯誤訊息，原錯誤帶系統錯誤碼者另設於code)：funRemove、funAdd、funModify失敗者該項列為失敗、下輪重試；funDownload與fdDwCurrent之讀取失敗者取消本輪
 *
 * 新增項與變更項之`<主鍵值>`與`<主鍵值>.json`皆須能作為Windows之檔名，各作業系統一致：非空、非`.`與`..`、不含`/`、反斜線、冒號、`<`、`>`、`"`、`|`、`?`、`*`與控制字元，不為保留裝置名(如`CON`、`nul.txt`)，不以點或空白結尾，且`<主鍵值>.json`至多255個字元；同一輪下載清單內與較前之項僅大小寫不同者(逐字元轉小寫後相同)亦視為不符，較前者照常。不符者，預設funDownload不寫該項數據檔但仍列入清單，由w-dwdata-builder列為失敗而不呼叫funAdd、funModify(預設與自訂皆然，既有之同名結果資料夾不變)，本輪不取消、其他項照常。刪除項不作此判定，自訂之funRemove仍會收到，預設funRemove只要求主鍵值於執行平台為單一名稱，故舊版所留之此類結果資料夾仍可刪除。預設funDownload所得之time含冒號，不能直接作為主鍵。例外：主鍵值不是非空字串或有限數字(如''、null、undefined、NaN)者，於比對階段取消該輪(w-data-scheduler之行為)，不列入failed
 *
 * 各工作資料夾(fdTagRemove、fdDwAttime、fdDwCurrent、fdResult、fdResultTemp、fdTaskCpActualSrc、fdTaskCpSrc)須兩兩不同且互不包含，違者拒絕(reject)且不建立任何資料夾；以實際位置判定(跟進junction與符號連結，尚未存在者依最長之既存上層推算)，任一路徑之實際位置無從判定(無權限、懸空連結等)亦拒絕。相對路徑(含預設值)於呼叫當下依工作目錄定案為絕對路徑，其後改變工作目錄不影響各階段。fdDwAttime與fdDwCurrent本身不得為符號連結或junction(指向處不存在者先以實際位置無從判定拒絕)，判定對象為作業系統依該路徑實際到達之項目，路徑以分隔字元結尾者亦同，其他五個資料夾與各資料夾之上層可為連結。每一組設定各用一組資料夾，不得與另一組共用任一個(同一組設定逐次移動起訖日者沿用原資料夾)
 *
 * 參數依序檢查：dayStart、dayEnd、opt各鍵、資料夾是否重疊、fdDwAttime與fdDwCurrent是否為連結，全部通過後才建立資料夾；任一檢查不過即reject且不建立任何資料夾、不呼叫任何處理函數。opt須為一般物件(原型為Object.prototype或null)，只讀其自有屬性且每鍵讀一次；opt未給、null或各鍵為undefined、null者取預設；keyId、各資料夾、各處理函數與timeToleranceRemove給了而無效即reject，useShowLog無效取預設true
 *
 * @param {String} dayStart 輸入數據開始日字串，需為'YYYY-MM-DD'格式之有效日期，如'2022-01-01'，氣象署端為整日含括故當日數據亦會取得
 * @param {String} dayEnd 輸入數據結束日字串，需為'YYYY-MM-DD'格式之有效日期，如'2022-12-31'，氣象署端為整日含括故當日數據亦會取得
 * @param {Object} [opt={}] 輸入設定物件，須為一般物件，預設{}
 * @param {String} [opt.keyId='id'] 輸入各筆數據之主鍵字串，須為非空白字串，各筆主鍵值須能作檔名(見上方說明；time含冒號而不行，須於自訂之funDownload先轉為可作檔名之字串)，預設'id'
 * @param {String} [opt.fdTagRemove='./_tagRemove'] 輸入暫存標記為刪除數據資料夾字串，須為非空白字串(各資料夾同)，預設'./_tagRemove'
 * @param {String} [opt.fdDwAttime='./_dwAttime'] 輸入當前下載數據資料夾字串，各項數據存為<主鍵值>.json，預設funDownload每次執行時清空此資料夾，故勿放置其他檔案或其他工作資料夾，須為實體資料夾(不得為連結)，預設'./_dwAttime'
 * @param {String} [opt.fdDwCurrent='./_dwCurrent'] 輸入已下載數據資料夾字串，須為實體資料夾(不得為連結)，勿放置其他檔案(完全同步時刪除)，預設'./_dwCurrent'
 * @param {String} [opt.fdResult='./_result'] 輸入已下載數據所連動生成數據資料夾字串，預設'./_result'
 * @param {String} [opt.fdResultTemp='./_resultTemp'] 輸入預設funAdd與funModify下載與處理圖檔之暫存資料夾字串，建議與fdResult位於同一磁碟(否則另需複製)，預設'./_resultTemp'
 * @param {String} [opt.fdTaskCpActualSrc='./_taskCpActualSrc'] 輸入任務狀態之來源端完整資料夾字串，預設'./_taskCpActualSrc'
 * @param {String} [opt.fdTaskCpSrc='./_taskCpSrc'] 輸入任務狀態之來源端資料夾字串，預設'./_taskCpSrc'
 * @param {Object} [opt.srLog=null] 輸入事件紀錄物件，需提供函數info、warn與error，各接收一紀錄物件，供偵測數據變更時紀錄各階段事件，未提供時不進行紀錄，warn用於逐項處理有失敗之彙總(fail-items-stage-main)、更新fdDwCurrent時未套用之項(move-data-to-current)與fdDwCurrent內之無效數據檔(read-data-from-current)，預設null
 * @param {Boolean} [opt.useShowLog=true] 輸入是否於偵測過程將錯誤、取消與圖檔下載失敗之訊息輸出至console布林值，false時不輸出任何內容至console，非布林值取預設，預設true
 * @param {Function} [opt.funDownload=null] 輸入取得當前下載數據之函數，回傳資料陣列，未給予時自氣象署下載後清空fdDwAttime，再將各項寫為fdDwAttime/<主鍵值>.json(主鍵值不能作檔名之項不寫檔，仍列入清單)；自定義函數亦須將各項寫入fdDwAttime並自行清除不在本次數據內之舊檔，否則舊檔會於全部成功之輪同步回fdDwCurrent而重複判為刪除，預設null
 * @param {Function} [opt.funGetCurrent=null] 輸入取得已下載數據之函數，回傳資料陣列，未給予時由w-dwdata-builder讀取fdDwCurrent第1層之各數據檔(見上方說明)，預設null
 * @param {Function} [opt.funAdd=null] 輸入當有新資料時，需要連動處理之函數，須可重複執行，未給予時於fdResultTemp下載地震圖檔並裁切，全部成功後才以其替換fdResult/<主鍵值>資料夾(不存在時建立)，任一步失敗時該資料夾既有內容不變且該項失敗(替換時資料夾內有檔案被其他程式開著者，每次改名重試至多3次，同步等待合計約0.3秒；僅於換上新內容及移回舊內容皆失敗時，舊內容保留於暫存資料夾)，該位置為檔案或連結時該項失敗，預設null
 * @param {Function} [opt.funModify=null] 輸入當有資料需更新時，需要連動處理之函數，須可重複執行，未給予時同funAdd之預設處理，預設null
 * @param {Function} [opt.funRemove=null] 輸入當有資料需刪除時，需要連動處理之函數，須可重複執行，未給予時刪除fdResult/<主鍵值>資料夾，該位置不存在視為已刪除，為檔案或連結時不刪除且該項失敗，預設null
 * @param {Number} [opt.timeToleranceRemove=0] 輸入刪除任務之防抖時長，單位ms，須為非負整數(數字字串亦可)，預設0，代表不使用。只延後移除觸發任務紀錄：偵測到缺漏之當輪仍立即呼叫funRemove(預設funRemove即刪除該項之結果資料夾)，見w-data-scheduler之README〈何時用 / 不適用〉
 * @param {Boolean} [opt.debug=false] 輸入是否於opt出現非預期輸入時輸出警告布林值，須恰為true才生效，警告為固定詞彙(不含輸入值)，同一鍵同一行程只警告一次，預設false
 * @param {Function} [opt.funLog=null] 輸入警告之出口函數，格式為(msg, { fn, reason, key })=>{}，其中fn為警告來源之標籤'w-dwdata-tweq WDwdataTweq'，僅opt.debug為true時使用，未給則以console.warn輸出，預設null
 * @returns {Promise} 回傳Promise，resolve回傳事件物件，可呼叫函數on監聽change事件與end事件，end事件之監聽函數接收本輪結果物件{ success, failed, msgCancel, compare }：success為{ add, modify, remove }各為成功之主鍵值陣列，failed為失敗之項，msgCancel為取消原因(未取消為空字串)，compare為比對所得之筆數{ numRemove, numAdd, numModify, numSame }(未完成比對者為null)，格式見w-dwdata-builder；reject回傳Error，訊息為固定詞彙(不帶傳入之值)：'invalid dayStart: must be a valid day in YYYY-MM-DD'(dayEnd同)、'invalid opt: must be a readable object'、'invalid opt.<鍵>: must be <種類>'(資料夾路徑含NUL或含純空白之一段者，與於Windows有一段不能建立者〔含<、>、:、"、|、?、*或控制字元、以點或空白結尾、為保留裝置名如con〕，為'invalid opt.<鍵>: must not contain …')、'invalid working folders: they must not be the same or contain one another'、'invalid working folders: they must be paths whose real location can be read'、'invalid <資料夾鍵>: must not be a symbolic link or junction'(fdDwAttime與fdDwCurrent)、'invalid <資料夾鍵>: can not be created or used as a folder'(系統錯誤碼設於code)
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

    //rdFd, 讀取工作資料夾: 名稱不能建立者(winName, 判定同wsemi之建立資料夾函數)一併拒絕; 檢測後轉為呼叫當下之絕對路徑, 其後各預設函數(由建構器於等待之後呼叫)只用該值, 不受工作目錄之改變影響
    let rdFd = (key, def) => {
        return toAbsPath(rd.strictPath(key, def, { nonBlank: true, winName: true }))
    }

    //fdTagRemove, 暫存標記為刪除數據資料夾
    let fdTagRemove = rdFd('fdTagRemove', './_tagRemove')

    //fdDwAttime
    let fdDwAttime = rdFd('fdDwAttime', './_dwAttime')

    //fdDwCurrent
    let fdDwCurrent = rdFd('fdDwCurrent', './_dwCurrent')

    //fdResult
    let fdResult = rdFd('fdResult', './_result')

    //fdResultTemp, 預設funAdd與funModify下載與處理圖檔之暫存資料夾
    let fdResultTemp = rdFd('fdResultTemp', './_resultTemp')

    //fdTaskCpActualSrc, 儲存完整任務狀態資料夾
    let fdTaskCpActualSrc = rdFd('fdTaskCpActualSrc', './_taskCpActualSrc')

    //fdTaskCpSrc
    let fdTaskCpSrc = rdFd('fdTaskCpSrc', './_taskCpSrc')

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

    //check, fdDwAttime與fdDwCurrent本身為連結(符號連結、junction)者拒絕: 清空、列舉與完全同步皆不跟進連結(目標為連結時不刪除多出之項), 每輪皆不能正常更新; 先於建立任何資料夾
    each({ fdDwAttime, fdDwCurrent }, (fd, name) => {
        chkFolderLink(fd, name)
    })

    //建立工作資料夾, fdTagRemove由排程器於使用刪除防抖時建立; 建不起來或不是資料夾(跟進連結)即reject
    each({ fdDwAttime, fdDwCurrent, fdResult, fdResultTemp, fdTaskCpActualSrc, fdTaskCpSrc }, (fd, name) => {
        try {
            chkFsResult(fsCreateFolder(fd, { followLink: true }), 'failed to create folder')
        }
        catch (err) {
            //固定訊息(不帶路徑與原錯誤訊息, 系統錯誤碼設於code), 格式同w-data-scheduler; 由已轉換之錯誤再轉, 免帶出wsemi之說明字串(reason)
            chkFsResult({ error: err }, `invalid ${name}: can not be created or used as a folder`)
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
        //下載失敗者已於downloadEqs拋錯而不清空; 無數據之輪不同步, 故清空不影響fdDwCurrent
        chkFsResult(fsCleanFolder(fdDwAttime), 'failed to clean fdDwAttime')

        let isCaseDup = genIsCaseDup()
        each(eqs, (v) => {

            //check, 主鍵值不能作檔名者, 與較前之項僅大小寫不同者, 不寫任何檔, 仍列入清單, 由w-dwdata-builder以同一判準判為失敗, 不中止本輪
            if (!isCaseDup(v[keyId]) && chkPath.isItemName(fdDwAttime, v[keyId])) {

                let fp = `${fdDwAttime}/${v[keyId]}.json`

                //原子寫入(同資料夾暫存檔再改名), 失敗時不留半份檔
                chkFsResult(fsWriteTextAtomic(fp, JSON.stringify(v), { createParent: false }), 'failed to write data file to fdDwAttime')

            }

        })

        return eqs
    }
    if (funDownload === null) {
        funDownload = funDownloadDef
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

        await downloadPics(fd, v, { useShowLog })

        let fnIn = 'picEqReport.gif'
        let fpIn = `${fd}/${fnIn}`
        let fnOut = 'picEqIntensityList.gif'
        let fpOut = `${fd}/${fnOut}`
        await cropPic(fpIn, fpOut, 364, 199, 276, 204)

    }

    //renewResult, 預設funAdd與funModify之處理: 於fdResultTemp下載圖檔並裁切, 全部成功後才替換fdResult/<主鍵值>, 任一步失敗時既有結果不變
    let renewResult = async(v) => {

        //fd, 主鍵值不能作檔名與僅大小寫不同者已由w-dwdata-builder判為失敗而不呼叫本函數, 此處另核對組出之位置
        let fd = chkPath.getFdItem(fdResult, v[keyId])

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
        funGetCurrent, //未給(null)時由w-dwdata-builder讀取fdDwCurrent
        funRemove,
        funAdd,
        funModify,
        timeToleranceRemove,
    }
    let ev = await WDwdataBuilder(optBdr)

    return ev
}


export default WDwdataTweq
