//本模組供預設funGetCurrent讀取前次數據: 只取資料夾第1層之數據檔<主鍵值>.json, 分「沒有該項」與「讀不到」, 後者不得當成前者而把全部項目判為新增或刪除
import each from 'lodash-es/each.js'
import isestr from 'wsemi/src/isestr.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import fsTreeFolder from 'wsemi/src/fsTreeFolder.mjs'
import fsGetEntryKind from 'wsemi/src/fsGetEntryKind.mjs'
import fsReadJson from 'wsemi/src/fsReadJson.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'


//listItems, 列舉資料夾fd第1層之項目(fsTreeFolder之格式), 讀不到fd者拋固定訊息之錯誤
let listItems = (fd, name) => {
    let vfps = []
    try {
        vfps = fsTreeFolder(fd, { levelLimit: 1 })
    }
    catch (err) {
        chkFsResult({ error: err }, `failed to list ${name}`)
    }
    return vfps
}


//readDataItems, 讀取資料夾fd(訊息以name稱之)第1層之數據檔<主鍵值>.json, 回傳{ items: 各檔之數據, numInvalid: 名稱為.json而內容無效之檔案數 }
//名稱不以.json結尾者(暫存檔、系統檔)與子資料夾略過; 讀得到而內容不是JSON、不是一般物件、主鍵值不是非空字串或有限數字、主鍵值與檔名不符者為無效, 視為沒有該項
//讀取本身失敗(占用、無權限)者拋固定訊息之錯誤(系統錯誤碼設於code)
let readDataItems = (fd, name, keyId) => {

    //msgRead
    let msgRead = `failed to read ${name}`

    //items, numInvalid
    let items = []
    let numInvalid = 0
    each(listItems(fd, name), (v) => {

        //kind
        let kind = chkFsResult(fsGetEntryKind(v.path), msgRead)

        //check, 完全同步遇目標內之連結即整體失敗而不清除, 不先拒者每輪重複處理全部差異而永不更新
        if (kind === 'link') {
            throw new Error(`invalid ${name}: must not contain a symbolic link or junction`)
        }

        //check
        if (kind !== 'file' || !v.name.endsWith('.json')) {
            return true
        }

        //o, 不是JSON者為null
        let r = fsReadJson(v.path)
        let o = r.state === 'corrupt' ? null : chkFsResult(r, msgRead)

        //check
        if (!isobj(o) || !(isestr(o[keyId]) || Number.isFinite(o[keyId])) || `${o[keyId]}.json` !== v.name) {
            numInvalid++
            return true
        }

        items.push(o)

    })

    return { items, numInvalid }
}


export default readDataItems
