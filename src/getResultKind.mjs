//本模組判定結果資料夾位置之項目種類, 供預設funRemove、funAdd與funModify於刪除或替換前判定
//不存在、是實體資料夾、不是實體資料夾、判不出四者須分開: 判不出者不得當成另外三者而繼續刪除、建立或改名
import fsGetEntryKind from 'wsemi/src/fsGetEntryKind.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'


//getResultKind, 回傳'none'(不存在)、'folder'(實體資料夾)或'other'(存在而非實體資料夾: 檔案、符號連結、junction含掛載點型者)
//判不出者拋固定訊息之錯誤(原錯誤帶系統錯誤碼者設於code)
let getResultKind = (fd) => {
    let kind = chkFsResult(fsGetEntryKind(fd), 'failed to check result folder')
    return kind === 'none' || kind === 'folder' ? kind : 'other'
}


export default getResultKind
