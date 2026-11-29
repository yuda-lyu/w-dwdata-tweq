import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'


//chkFsResult, wsemi之檔案函數(fsCleanFolder、fsDeleteFolder等)失敗時回傳{ error }而不拋錯, 預設處理函數須檢查回傳, 有error即拋出, 使該項(逐項函數)或本輪(階段函數)判為失敗
//拋出之錯誤訊息為固定詞彙msg, 不帶路徑、主鍵值與原錯誤訊息; 原錯誤帶系統錯誤碼(如EPERM、EBUSY、ENOSPC)者另設於code
let chkFsResult = (r, msg) => {

    //check
    if (!r.error) {
        return
    }

    //err
    let err = new Error(msg)
    let code = getDiagBriefErr(r.error).errCode
    if (code !== undefined) {
        err.code = code
    }

    throw err
}


export default chkFsResult
