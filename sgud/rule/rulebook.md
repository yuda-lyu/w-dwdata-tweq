# w-dwdata-tweq 規則帳本(藍圖)

> 本檔為程式碼須長成什麼樣之規則,附判準與對應測試;**現況**(各條做到哪裡)見 `sgud/state/state.md`。
> 套件定位:`WDwdataTweq`——基於檔案之下載台灣氣象署地震數據與任務建構器(下載、比對、依新增/變更/刪除處理、搬移結果)。

## 1. wsemi 列舉函數之用法(`fsTreeFolder` 等)

> 需求出處:wsemi 1.9.80 起列舉函數(`fsTreeFolder`、`fsTreeFolderWithHash`、`fsGetFilesInFolder`、`fsGetFilesWithHashInFolder`、`fsGetFoldersInFolder` 及各 `*Core`)之第 2 參數由 `levelLimit`(舊預設 1 層)改為 `opt = {}`,`opt.levelLimit` 為有效正整數才限層,**未給即窮舉全部層級**;給了而非物件(含舊寫法之數字)拋 `invalid opt: must be an object`;Gitea #220。
> 盤點指令(每處須為 `{ levelLimit: n }` 或表意窮舉之省略,不得為數字):`git grep -nE "\b(fsTreeFolder|fsTreeFolderWithHash|fsGetFilesInFolder|fsGetFilesWithHashInFolder|fsGetFoldersInFolder)(Core)?\s*\(" -- . ':!dist' ':!docs'`

| 條號 | 規則 | 判準 / 對應測試 | 狀態 |
|---|---|---|---|
| R-WS-01 | 前次數據之列舉(`src/readDataItems.mjs` 之 `listItems`,供預設 `funGetCurrent`)僅列 `fdDwCurrent` 第 1 層之項目,寫為 `fsTreeFolder(fd, { levelLimit: 1 })`,**不得省略第 2 參數**(省略即窮舉)、**不得傳數字** | 盤點指令見本節表上方(`src` 恰 1 處);`test/unit-levelLimit.test.mjs`:子資料夾內之 `<主鍵值>.json` 不列為前次數據(不判刪除、不判變更),`proc-callfun-getCurrent` 之 `num` 只計第 1 層;改為省略或 `{ levelLimit: 2 }` 皆轉紅 | 已做 |
| R-WS-02 | 依賴 `wsemi` ≥ 1.9.80 | `package.json` 之版本範圍 | 已做 |

## 2. 逐項處理失敗之行為

> 需求出處:Gitea #216;行為由依賴 `w-data-scheduler`(1.0.77 起)與 `w-dwdata-builder`(1.1.46 起)提供,本庫不另行處理。

| 條號 | 規則 | 判準 / 對應測試 | 狀態 |
|---|---|---|---|
| R-IF-01 | `funAdd`、`funModify`、`funRemove` 單項失敗不取消本輪:該項記 `error`,逐項處理結束後發 1 筆 `warn` 事件 `fail-items-stage-main`,結束前階段照常執行;階段層級錯誤(如 `funDownload` 拋錯)仍取消本輪 | `test/unit-srLog.test.mjs`:`funAdd` 拋錯時之完整事件序列(無 `cancel-stage-main`、`cancel-stage-beforeEnd`,含 `warn`)、`srLog.warn` 紀錄、console 只輸出 1 筆錯誤;`funDownload` 拋錯時之取消事件與 console 取消訊息;依賴之 `warn` 轉交、`warn` 事件發送、取消訊息受 `useShowLog` 控制,各植變異皆轉紅。`funModify`、`funRemove` 之單項失敗另由 `test/unit-fsError.test.mjs`(第 3 節之預設處理函數)涵蓋 | 已做 |
| R-IF-02 | 依賴 `w-dwdata-builder` ≥ 1.1.78(1.1.46 起為本節之行為;1.1.78 起本輪結果另含 `compare`,且主鍵值不能作 Windows 檔名者各平台皆不搬移,與 R-FSE-07 同口徑) | `package.json` 之版本範圍;各測試檔對結果物件之斷言含 `compare` 之實際筆數(`test/lib/runTools.mjs` 之 `resOf`),不得只比部分欄位 | 已做 |

## 3. 預設處理函數之檔案操作與下載資料夾

> 需求出處:wsemi 之檔案函數(`fsCleanFolder`、`fsDeleteFolder`、`fsCreateFolder` 等)失敗時回傳 `{ error }` 而不拋錯,忽略回傳即靜默遺失(失敗項列成功而不重試);作法比照同系列之 `w-dwdata-tweqod` 1.0.94。R-FSE-05～07 為使用端需求之收尾裁定(同系列套件一致)。
> 盤點指令(每處呼叫須經 wsemi `chkFsResult` 檢查回傳;唯一例外為 `renewFolder` 清除暫存資料夾之 `fsDeleteFolder`,清除失敗不影響該項結果):`git grep --untracked -nE "fs(CreateFolder|CleanFolder|DeleteFolder|DeleteFile|CopyFile|CopyFolder|RenameFolderSafe|WriteBufferAtomic|WriteTextAtomic|ReadJson|GetEntryKind)\(" -- src`(`src` 程式碼 15 處,另有 JSDoc 範例 7 處);`git grep --untracked -nE "renameSync|fsRenameFolder\(|(write|append|copy)File(Sync)?\(" -- src` 須無輸出(改名一律用有占用重試之 `fsRenameFolderSafe`,R-FSE-06;寫檔一律原子寫入,R-FSE-11)
> 測試共同事項:不連外部網站(以 `fetch` 替身回覆氣象署端回應、圖檔請求轉至本機假伺服器、其餘網址拋錯);建立、改名、複製、清空、刪除、查詢被拒以 `fs` 替身對指定路徑拋系統錯誤;共用工具 `test/lib/runTools.mjs`。

| 條號 | 規則 | 判準 / 對應測試 | 狀態 |
|---|---|---|---|
| R-FSE-01 | 預設 `funAdd`、`funModify` 與 `downloadPics` 之檔案操作,有 `error` 即拋出固定訊息之錯誤(wsemi `chkFsResult`:不帶路徑、主鍵值與原錯誤訊息,不附 `cause`,原錯誤帶系統錯誤碼者設於 `code`);逐項函數失敗者該項列 `failed`、不進 `fdDwCurrent`、下輪重試。`fdResult/<主鍵值>` 為檔案或連結(含掛載點型 junction)者該項失敗,不經連結寫入、不下載。產出前與替換前皆依 R-FSE-09 判定該位置:判不出者以固定訊息 `failed to check result folder` 失敗,不建立、不改名;產出期間該位置已成為檔案或連結者不改名,以 `failed to replace result folder` 失敗 | `test/unit-fsError.test.mjs` 之「預設funAdd」「預設funModify」「downloadPics」各案、`test/unit-renew.test.mjs`;各檢查點拿掉皆轉紅 | 已做 |
| R-FSE-02 | 預設 `funRemove`:目標依 R-FSE-09 判定(不跟隨連結);不存在(`ENOENT`,上層非資料夾時其他平台回 `ENOTDIR`;含兩次查詢之間已被他方移除者)視為已刪除;判不出、目標存在而非實體資料夾(檔案、符號連結、junction,含目標已不存在者與掛載點型 junction)、刪除回 `error` 者,拋固定訊息錯誤(依序 `failed to check result folder`、`result folder is not a folder`、`failed to delete result folder`)而該項失敗,不刪除連結亦不跟隨 | `test/unit-fsError.test.mjs` 之「預設funRemove」各案;檔案符號連結案於無建立權限(Windows `EPERM`)時略過(與 junction 同一分支);掛載點型 junction 案僅 Windows | 已做 |
| R-FSE-03 | 預設 `funDownload` 於下載後、寫檔前清空 `fdDwAttime`,清空失敗即取消本輪;各項之寫檔見 R-FSE-11;移出下載區間之項只判刪除一次,舊檔不留於 `fdDwCurrent`,重新出現時判新增。下載失敗、無數據、寫檔失敗之輪不同步,`fdDwCurrent` 與結果維持前次內容(依賴行為) | `test/unit-fsError.test.mjs` 之「預設funDownload」各案(多輪區間移動、重新出現、清空失敗、非 2xx 與空回應與寫檔失敗、刪除防抖、各函數皆預設);不清空、清空不檢查、清空移到寫檔後皆轉紅 | 已做 |
| R-FSE-04 | 建構期建夾(`fdDwAttime`、`fdDwCurrent`、`fdResult`、`fdResultTemp`、`fdTaskCpActualSrc`、`fdTaskCpSrc`;`fdTagRemove` 由排程器於使用刪除防抖時建立)以 `chkFsResult(fsCreateFolder(fd, { followLink: true }))` 檢查:建不起來或不是資料夾(跟進連結)即 reject `invalid <鍵名>: can not be created or used as a folder`(系統錯誤碼設於 `code`,不帶路徑;格式同 `w-data-scheduler`),不進行偵測。先前已建立之資料夾不回收 | `test/unit-workFolders.test.mjs`:六夾各被檔案占位、上層為檔案、`fdDwAttime` 與 `fdDwCurrent` 以外之各夾皆為 junction 之合法案(照常執行而不取消;該二夾見 R-FSE-12);`test/unit-fsError.test.mjs` 之「任務紀錄資料夾」;建構後才被占位者由逐項失敗(`test/unit-renew.test.mjs`) | 已做 |
| R-FSE-05 | 各工作資料夾(`fdTagRemove`、`fdDwAttime`、`fdDwCurrent`、`fdResult`、`fdResultTemp`、`fdTaskCpActualSrc`、`fdTaskCpSrc`)兩兩不同且互不包含,違者建構以固定訊息拒絕且不建立任何資料夾:以 wsemi `fsIsPathOverlap` 依**實際位置**判定(跟進連結,尚未存在者依最長之既存上層推算);函數拋錯(懸空連結、無權限)即以 `invalid working folders: they must be paths whose real location can be read` 拒絕,不得當成沒有重疊 | `test/unit-workFolders.test.mjs`:任兩鍵之相同、包含、被包含;不同寫法;連到另一夾之內之 junction(含對調)、兩 junction 同指一夾、junction 之下尚未建立之子夾、懸空 junction、查詢實際位置 EACCES;合法之並列夾與連結照舊。`test/unit-itemId.test.mjs` 之路徑寫法表列案與 NUL 案 | 已做 |
| R-FSE-06 | 預設 `funAdd`、`funModify` 先於 `fdResultTemp`(`fdResult` 之外)下載與裁切,全部成功後才以改名替換 `fdResult/<主鍵值>`(`src/renewFolder.mjs`)。替換之三次改名(舊內容移開、新內容就位、就位失敗時舊內容移回)皆用 wsemi `fsRenameFolderSafe`:遇占用(資料夾內有檔案被開著等,`EPERM`、`EBUSY`、`EACCES`)各重試至多 3 次(同步等待合計約 0.3 秒),重試用盡才算該步失敗,其他錯誤(含 `EXDEV`)不重試;下載、裁切、替換任一步失敗時既有內容逐位元組不變、該項 `failed`、暫存清除;成功後只剩新結果。跨磁碟或掛載點(`EXDEV`)改於目標旁之 `.tmp-` 暫存夾複製後替換;僅換上與移回皆失敗時舊內容保留於暫存夾。就位與移回皆**不給 `overwrite`**:舊內容移開後、就位前目標又出現實體資料夾(他方建立)者不得覆蓋,該次失敗、該資料夾不變,舊內容保留於暫存夾 | `test/unit-renew.test.mjs`(含三步各自短暫遭拒而重試成功:移開〔Windows 以真的開著舊檔重現〕、就位、移回,及跨磁碟之就位;持續遭拒者斷言各步恰試 4 次、`EXDEV` 恰試 1 次;就位前目標又出現實體資料夾之案,就位或移回任一改給 `overwrite` 皆轉紅)、`test/unit-fsError.test.mjs`。模擬改名失敗之替身須持續拒絕,只拒絕一次者會因重試而成功 | 已做 |
| R-FSE-07 | 本庫以主鍵值組本機路徑之站點一律先判定名稱。**新增與變更**(預設 `funDownload` 之 `isItemName`、預設 `funAdd` 與 `funModify` 之 `getFdItemNew`,同用 `isIdName`):字串化後 `<主鍵值>` 與 `<主鍵值>.json` 皆須通過 wsemi `isFileName(名稱, { platform: 'win32', win32Strict: true })`,且 `<主鍵值>.json` 至多 255 個字元;**不依執行平台**。兩者皆驗之理由:`CON.1` 本身合格而 `CON.1.json` 為保留裝置名,`w-dwdata-builder` 以後者判定搬移,只驗前者會成為[本輪列成功而數據未搬移],每輪重複處理。**刪除**(預設 `funRemove` 之 `getFdItem`):只要求於執行平台為單一名稱(不啟用 `win32Strict`,不計長度):另拒則舊版所留之結果夾永遠刪不掉。先拒之理由:`wsemi` 之建立與改名函數不以此類名稱為目標,不先拒者每輪下載圖檔後才失敗,且變更時舊結果已移至暫存資料夾而無法移回。組出之結果路徑另須嚴格位於 `fdResult` 內(wsemi `isPathInside`)。不符者該項 `failed`(固定訊息,不回顯主鍵值),不動任何檔案;預設 `funDownload` 不寫該項之檔而仍列入清單,本輪不取消。**例外**:主鍵值不是非空字串或有限數字(如 `''`、`null`、`undefined`、`NaN`)者,於比對階段(`w-data-scheduler` 所用之 wsemi `ltdtDiffByKey`)取消該輪(`error at proc-compare`),不列入 `failed`,不呼叫任何處理函數(見 R-TIME-02);JSDoc 與 README 不得把此類值寫成逐項失敗,亦不得寫成只有空字串 | 盤點指令:`git grep --untracked -nE "isFileName\(\|isItemName\(\|getFdItem(New)?\(\|isIdName\(" -- src`。`test/unit-itemId.test.mjs`(上列 4 值各與正常項同批之案、保留名與逾長之預設 `funDownload` 案、部分項目失敗之輪列為成功者皆已搬移之案;新增與變更之表列案於各種 `process.platform` 結果相同,刪除之表列案依平台) | 已做 |
| R-FSE-08 | 名稱、路徑包含、檔案結果檢查與資料夾型別之判定一律用 wsemi 之 `isFileName`、`isPathInside`、`chkFsResult`、`fsIsFolder`(須分辨查詢失敗者用其 `fsIsFolderCore`,見 R-FSE-09),不自寫複本;本庫自行呼叫之 `lstat` 只用於判定目標存在與否;數據檔之讀取與項目種類用 `fsReadJson`、`fsGetEntryKind`(R-FSE-10)。依賴 `wsemi` ≥ 1.9.129 | 盤點指令:`git grep -nE "isDirectory\(\|isSymbolicLink\(\|path\.relative\(" -- src` 無結果;`package.json` 之版本範圍 | 已做 |
| R-FSE-09 | 結果資料夾位置(`fdResult/<主鍵值>`)於刪除、建立、替換前之判定一律經 `src/getResultKind.mjs`,分四態:不存在、實體資料夾、非實體資料夾、判不出(拋固定訊息 `failed to check result folder`,原錯誤帶系統錯誤碼者設於 `code`)。**不得以回布林之查詢函數(`fsIsFolder`、`fsIsFile`、`fsExists`)回 `false` 當成「不存在」或「不是資料夾」而刪除、建立或改名**:wsemi 1.9.105 起 `fsIsFile`、`fsIsFolder` 於查詢失敗時一律回 `false` 不拋錯(其破壞性變更第 114 項①),與「不是」同值。作法:先以 `fs.lstatSync` 分出不存在與判不出;型別以 `fsIsFolderCore` 注入「記錄拋錯」之 `fs` 取得失敗原因,判定規則仍全由 wsemi 提供。需求出處:wsemi 上述變更使查詢失敗被報成建立失敗(查詢被拒時之訊息不實),且兩種查詢皆被拒時替換步驟會把該位置當成不存在而改名覆蓋 | 盤點指令:`git grep --untracked -nE "fsIsFolder\|fsIsFile\|fsExists\|lstatSync\|fsGetEntryKind" -- src`,除 `src/getResultKind.mjs` 外,`fsGetEntryKind` 2 處(建構期之 R-FSE-12 與 `src/readDataItems.mjs`,判不出者皆拋錯)與 `fsIsFolder` 1 處,皆非結果資料夾位置;後者為 `downloadPics`(目的夾為 `renewFolder` 剛建立之暫存夾),回 `false` 後只接建立,不刪除、不改名。`test/unit-fsError.test.mjs`(「lstat被拒」「lstat與stat皆被拒」「兩次查詢之間」「核對目標實際位置」「掛載點型junction」各案)、`test/unit-renew.test.mjs`(「替換前查詢目標」「產出期間目標成為檔案」各案與 `getResultKind` 3 案:四態、兩次查詢之間消失、實際路徑最末段不同之實體資料夾) | 已做 |
| R-FSE-10 | 預設 `funGetCurrent` 經 `src/readDataItems.mjs` 讀取 `fdDwCurrent`,分[沒有該項]與[讀不到],後者不得當成前者(會把全部項目判為新增,或把未讀到者誤留)。①只取第 1 層名稱以 `.json` 結尾之一般檔案,其他檔案與子資料夾略過而不記錄。②以 wsemi `fsReadJson` 讀取(去檔首標記一個),不自行 `JSON.parse`。③讀得到而內容不是 JSON、不是一般物件、主鍵值不是非空字串或有限數字、`<主鍵值>.json` 與檔名不符者視為沒有該項,每輪以 `srLog.warn` 記 1 筆 `{ event: 'read-data-from-current', num, msg }`(固定訊息,不帶檔名與內容);`srLog.warn` 之拋錯與 reject 皆接住,不影響本輪。④讀取、取種類、列舉失敗以 `failed to read fdDwCurrent`、`failed to list fdDwCurrent` 取消本輪(系統錯誤碼設於 `code`)。⑤第 1 層有連結者以 `invalid fdDwCurrent: must not contain a symbolic link or junction` 取消本輪:完全同步遇目標內之連結即整體失敗而不清除,不先拒者每輪重複處理全部差異。略過者與無效者由全部成功之輪之完全同步清除,本庫不自行刪除。需求出處:使用端;同系列之 `w-dwdata-tweqod` 作法與訊息相同 | 盤點指令:`git grep --untracked -nE "readFileSync\|JSON\.parse" -- src` 僅 `src/cropPic.mjs` 讀圖檔 1 處。`test/unit-current.test.mjs`(無效內容 12 種、檔首標記、占用、列舉遭拒、取狀態逐次遭拒之掃描、連結、`srLog.warn` 之各種失效) | 已做 |
| R-FSE-11 | 寫檔一律用 wsemi 之原子寫入(`fsWriteTextAtomic`、`fsWriteBufferAtomic`,皆給 `createParent: false`)並以 `chkFsResult` 給固定訊息,失敗時既有之檔不變、不留半份檔:數據檔 `failed to write data file to fdDwAttime`(取消本輪)、下載之圖檔 `failed to write file`、裁切後之圖檔 `failed to write picture file`。`cropPic` 之讀檔與裁切失敗亦為固定訊息(`failed to read picture file`、`failed to crop picture`);錯誤事件與紀錄不得含路徑、主鍵值與系統原訊息 | 盤點指令見本節表上方;`test/unit-cropPic.test.mjs`、`test/unit-downloadFile.test.mjs`(寫入中途 ENOSPC)、`test/unit-fsError.test.mjs` 之「寫檔失敗」案 | 已做 |
| R-FSE-12 | `fdDwAttime`、`fdDwCurrent` 本身為連結(符號連結、junction 含掛載點型)者,建構以 `invalid <鍵名>: must not be a symbolic link or junction` 拒絕,種類判不出者以 `invalid <鍵名>: can not be created or used as a folder`(帶 `code`)拒絕;皆先於建立任何資料夾。路徑先經 `path.resolve`,免尾端之分隔字元使連結被跟進。其上層為連結者照收,其他五夾可為連結。依據:清空與列舉不以連結為目標,故每輪取消;完全同步之目標為連結時回成功而不刪除多出之項 | `test/unit-workFolders.test.mjs`(四種路徑寫法、掛載點型、上層為連結、取狀態遭拒) | 已做 |
| R-FSE-13 | 同一輪下載清單內,主鍵值與較前之項僅大小寫不同者(轉小寫後相同而原字串不同,`chkPath.genIsCaseDup`)視同不能作檔名:不寫任何檔、不下載圖檔,該項 `failed`(訊息同 R-FSE-07),本輪不取消;較前者照常,各平台一致。清單取自預設或自訂之 `funDownload`(`funDownloadNec`),故自訂清單經預設 `funAdd`、`funModify` 亦適用;自訂之逐項函數仍收到該項。完全相同之主鍵值不屬此條(依賴於比對階段取消本輪)。依據:不分大小寫之檔案系統上兩者為同一檔與同一結果夾,各輪互相覆蓋 | `test/unit-itemId.test.mjs` 之「僅大小寫不同」各案與 `genIsCaseDup` 案 | 已做 |

## 4. 地震時間之判讀(`src/parseData.mjs`)

> 需求出處:使用者 2026-12-03 裁示(日期處理優先用 wsemi 之日期函數、不自寫曆法運算;`dayjs` 由 wsemi 統一提供,自有套件不另宣告);原寫法以主機本機時間解析氣象署之臺灣時間。

| 條號 | 規則 | 判準 / 對應測試 | 狀態 |
|---|---|---|---|
| R-TIME-01 | 氣象署之地震時間為臺灣時間,一律固定 `+08:00`,**不經主機時區解析**:`timeRec` 為字串者去前後空白、空格換 `T` 後以 wsemi `time2day` 判定(只收 `YYYY-MM-DD HH:mm:ss` 或以 `T` 分隔,年 0000～9999,日期時間須存在);有效者 `time` = 該字串加 `+08:00`,`timeTag`、年、年月由同一字串取得(民國年 = 年 − 1911 不變);`timeRec` 照原值輸出 | `test/unit-parseData.test.mjs`:有效與無效各案;子行程以 `TZ` 設 6 個時區(含 UTC、`America/New_York`、半小時與 45 分鐘偏移、`Pacific/Apia`)結果逐欄相同,並以偏移分鐘確認 `TZ` 確實生效 | 已做 |
| R-TIME-02 | 無效者 `time`、`timeTag`、`id` 與各網址之年、年月為 `''`。主鍵值取自地震時間者(預設 `id`,或 `time`、`timeTag`)任一項為空即於比對階段取消整輪:不呼叫 `funAdd`、`funModify`、`funRemove`,不更新 `fdDwCurrent`(`fdDwAttime` 照常重建,刪除防抖之補掃照常);主鍵值非取自時間者(如 `tag`)該項照常進入處理函數 | 同檔之「比對階段取消」兩案(部分項目、全部項目)與「keyId 為 tag」案 | 已做 |
| R-TIME-03 | 日期處理用 wsemi 之函數;本庫 `src` 不 `import` `dayjs`、不以 `new Date` 解析時間字串,`package.json` 不宣告 `dayjs` | 盤點指令:`git grep -nE "dayjs'\|new Date\(\|Date\.UTC\|Date\.parse" -- src` 無結果 | 已做 |

## 5. 改動範圍與所跑之測試

本庫無瀏覽器 e2e;`test/` 皆為非瀏覽器測試,任何改動一律 `npm test` 全跑(約 1～2 分鐘)。

## 6. 選項讀取、下載之重試與逾時

> 需求出處:使用端要求給錯之設定即拒,不得靜默改用預設或預設之刪檔函數;伺服器不回應不得使一輪永不結束(跨套件之輸入參數檢測規格:安全、刪除時機、資料口徑與寫入目標之鍵用嚴格讀取)。作法與訊息同 `w-data-scheduler`。
> 盤點指令:選項讀取 `git grep -nE "\brd(\.(strict|strictInt|strictPath|read))?\(" -- src` 共 16 處(`src/WDwdataTweq.mjs`),`git grep -nE "get\(opt" -- src` 只有內部函數 `downloadEqs`、`downloadFile` 之 `useShowLog` 各 1 處;下載 `git grep -nE "\bfetch\(" -- src` 共 2 處,每處之參數須含 `signal: AbortSignal.timeout(TIMEOUT_MS)`(`git grep -nE "AbortSignal\.timeout" -- src` 亦 2 處),非 2xx 之分支須呼叫 `cancelBody`(`git grep --untracked -nE "cancelBody\(" -- src` 亦 2 處);輸出 `git grep -nE "^[^/*]*console\.(log|info|warn|error)\(" -- src` 共 4 處,皆在 `useShowLog` 之判斷內。

| 條號 | 規則 | 判準 / 對應測試 | 狀態 |
|---|---|---|---|
| R-OPT-01 | 選項統一經 wsemi `getOptReader('w-dwdata-tweq WDwdataTweq', opt)`:`opt` 未給或 `null` 視為全部未給,須為一般物件(原型為 `Object.prototype` 或 `null`),只讀自有屬性、每鍵讀一次;新增選項亦經此讀取,不得以 lodash `get(opt, …)` | `test/unit-options.test.mjs` 之「opt本身」各案 | 已做 |
| R-OPT-02 | 嚴格讀取(給了而無效即 reject,`undefined`、`null` 取預設):`timeToleranceRemove`(非負整數,數字字串照收)、`keyId`(非空白字串)、七個資料夾(`strictPath` 之 `nonBlank`)、五個處理函數(函數)。`useShowLog` 無效取預設 `true`;`srLog` 原值轉交 | 同檔各鍵之「無效」案(不建立資料夾、不呼叫處理函數)與「有效」案 | 已做 |
| R-OPT-03 | 次序:必須參數(`dayStart`、`dayEnd`,訊息 `invalid <名稱>: must be a valid day in YYYY-MM-DD`)→ 全部選項 → 資料夾重疊(R-FSE-05)→ 建立資料夾(R-FSE-04)→ 建構器;任一檢測不過不建立任何資料夾 | 同檔之「次序」各案;`test/unit-once.test.mjs`、`test/unit-downloadEqs.test.mjs` 之日期訊息案 | 已做 |
| R-OPT-04 | `timeToleranceRemove` 只延後移除觸發任務紀錄(`w-data-scheduler` 之行為),偵測到缺漏之當輪仍呼叫 `funRemove`;JSDoc 與 README〈何時用 / 不適用〉須寫明,不得寫成延後刪除 | `test/unit-options.test.mjs` 之 `timeToleranceRemove`「有效值照收」案:有無啟用防抖,缺漏項當輪皆列 `success.remove` 且結果資料夾已刪除 | 已做 |
| R-NET-01 | 每個 `fetch` 帶 `AbortSignal.timeout(60000)`(涵蓋回應本文);`downloadEqs` 失敗(含逾時)於 console 輸出一列固定訊息後 resolve `null`:非 2xx 為 `can not download eqs, status[<狀態碼>]`,其他為 `can not download eqs ` 加 wsemi `getDiagBriefErr` 之摘要(錯誤類別與白名單內之代碼;逾時為 `(DOMException)`)。不印原錯誤物件、其訊息、`statusText`、回應內容與位址 | `test/unit-downloadEqs.test.mjs` 之「對端不回應」「本文停住」案(以替身縮短時限,斷言收到之毫秒為 60000)、「回應非JSON」「連線中斷」「回應非2xx」案(輸出逐字比對) | 已做 |
| R-NET-02 | `downloadFile` 為內部函數,選項只有 `useShowLog`(R-NET-03);嘗試次數與間隔須明給 `pmRetry`,不靠其預設:wsemi `pmRetry` 最多 3 次、兩次之間 1000 ms、成功即返回;寫檔以 wsemi `fsWriteBufferAtomic`(`createParent: false`),失敗不留半份檔;reject 最後一次嘗試之原錯誤,惟訊息含完整網址者(網址不能解析或帶帳密)改固定訊息 `can not download file, invalid url`。每次嘗試失敗於 console 輸出一列固定訊息,形式同 `downloadEqs`(R-NET-01):非 2xx 為 `can not download file, status[<狀態碼>]`,其他為 `can not download file ` 加 `getDiagBriefErr` 之摘要;不印原錯誤物件、其訊息、`statusText`、位址、本機路徑與網址。不用 wsemi `fsDownloadFile`:無逾時選項 | `test/unit-downloadFile.test.mjs`(本機假伺服器:500 後成功、三次皆敗、中途斷線、寫入中途 ENOSPC、連線未回應即中斷、不回應、本文停住、網址無效,各案之輸出逐字比對;接線案斷言交給 `pmRetry` 之值) | 已做 |
| R-NET-03 | 預設下載流程之 console 輸出一律依 `useShowLog`:`downloadEqs`、`downloadPics`、`downloadFile` 之第 3 參數 `opt.useShowLog` 為布林 `false` 者不輸出,其餘(含未給)視同預設 `true`;`WDwdataTweq` 將已判定之值逐層交出。任何情形不輸出整份回應或整筆原始紀錄 | 盤點指令見本節表上方;`test/unit-useShowLog.test.mjs`(各函數逐值、整輪之查詢失敗與圖檔失敗,`false` 時 console 各函數皆 0 筆) | 已做 |
| R-NET-04 | 回應非 2xx 而不讀其本文者,於放棄前以 `src/cancelBody.mjs` 取消本文(沒有本文、取消失敗皆忽略,不改變結果與訊息),免對端持續傳送而占用連線 | 同檔之「取消其本文」案(每次嘗試各取消 1 次) | 已做 |
| R-NET-05 | `parseData` 之輸入有 `data` 而不是陣列者拋 `invalid downloaded data: must be an array`(取消本輪,先於清空 `fdDwAttime`,各資料夾不變);沒有該欄、`null` 與空陣列為無數據。依據:逐項走訪會把字串之字元、物件之屬性當成地震 | `test/unit-useShowLog.test.mjs` 之 `data` 兩案、`test/unit-parseData.test.mjs` | 已做 |

## 7. 測試守門

> 需求出處:選項未被採用時(程式缺陷或變異)會退回預設下載函數與預設資料夾,測試因此實際連到氣象署網站並改寫套件根目錄之執行產物(經過見 `sgud/exp/experience.md` 第 9 節)。
> 盤點指令(除 `test/lib/netGuard.mjs` 自身、只供子行程載入之 `test/lib/netRecord.mjs` 與不載入 `src` 之共用工具外,不得列出檔案):`git grep --untracked -LE "^import (.+ from )?'\./(lib/)?netGuard\.mjs'" -- "test/*.mjs"`

| 條號 | 規則 | 判準 / 對應測試 | 狀態 |
|---|---|---|---|
| R-TEST-01 | 測試不得對外連線:每個 `test/*.test.mjs` 與 `test/lib/` 內會載入 `src` 者(含以子行程執行者,子行程不繼承父行程之改寫)**第一行**匯入 `test/lib/netGuard.mjs`。該模組改寫全域 `fetch`,以解析後之主機名只放行 `http://127.0.0.1` 與 `http://localhost`,其餘以固定訊息 `network blocked by test` 拒絕而不送出;另包 `net.Socket.prototype.connect` 為第二層(`http`、`https`、`tls`、轉址)。測試內替換 `fetch` 者,原函數於匯入守門之後取得,復原即為守門後之版本 | `test/unit-netGuard.test.mjs` 之「連線」「匯入」各案;含無守門之對照組(同一情境確會送出請求)、漏匯入即紅之掃描 | 已做 |
| R-TEST-02 | 測試不得寫入套件根目錄之 `_*`(預設資料夾,屬使用者之執行產物):由同一模組攔下 `fs` 各寫入、建立、改名、刪除函數(同步、回呼、promises)對該處之呼叫,以固定訊息 `write to root artifact folder blocked by test` 拒絕,讀取不受限。測試之暫存一律置於 `test/_tmp/<案名>/`,由該檔 `after` 清除;新增寫入途徑(直接呼叫原生模組、子行程寫檔)時須同步擴充守門 | 同檔之「寫檔」各案;含無守門之對照組(同一情境會建立預設資料夾、清空並覆寫既有內容) | 已做 |

## 8. 公開文件

> 需求出處:使用端;README 所列訊息與範例須與實際相同,不靠人工核對。

| 條號 | 規則 | 判準 / 對應測試 | 狀態 |
|---|---|---|---|
| R-DOC-01 | README〈建立時之拒絕訊息〉逐列為實際訊息(表中以一鍵為例);〈執行中之錯誤訊息〉與 `src` 內之固定訊息一一對應,新增或改寫訊息即須同步改表;各範例於空資料夾實際執行,輸出與所載相同 | `test/unit-readme.test.mjs` | 已做 |
| R-DOC-02 | 使用界限只以文件載明,不加執行期檢查:每一組設定各用一組資料夾,不得與另一組共用任一個(不加互斥鎖);任務紀錄每項處理後即寫入檔案,約需 7～14 毫秒(依賴之成本);舊版以保留裝置名或以點、空白結尾之主鍵值所留之項目,以 `timeToleranceRemove: 0` 執行一輪清除(防抖之標記檔不以此類名稱為目標);預設處理函數不能直接以 `time` 為主鍵(含冒號) | README〈本輪結果〉〈主鍵值〉〈資料夾〉;〈主鍵值〉之範例由 `test/unit-readme.test.mjs` 執行 | 已做 |
