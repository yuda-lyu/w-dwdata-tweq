# w-dwdata-tweq 回饋

> 只列紀錄與提案(日期、類別、對象、內容、依據);實際修改依流程另行處理。

| 日期 | 類別 | 對象 | 內容 | 依據 |
|---|---|---|---|---|
| 2026-11-28 | 自有套件 | w-dwdata-tweq(預設 `funDownload`;`w-dwdata-builder` 之完全同步) | 預設 `funDownload` 下載前不清空 `fdDwAttime`,已移出下載區間之項其舊檔仍在;全部成功之輪完全同步會把它搬回 `fdDwCurrent`,下輪再判為刪除而重複呼叫 `funRemove`。提案:預設 `funDownload` 寫檔前清空 `fdDwAttime`(下載失敗之輪本就不同步),附多輪測試 | 以預設 `funDownload`、`funGetCurrent` 多輪實跑:第 2、3 輪皆判 `remove`、`success.remove` 有該項而 `fdDwCurrent` 仍含之;舊版依賴(builder 1.1.45、排程器 1.0.76)下相同 |
| 2026-11-29 | 自有套件 | w-dwdata-tweq | 上列 2026-11-28 第 1 列已處理:預設 `funDownload` 寫檔前清空 `fdDwAttime` 並檢查回傳,附多輪測試 | `src/WDwdataTweq.mjs` 之 `funDownloadDef`;`test/unit-fsError.test.mjs` |
| 2026-11-29 | 自有套件 | wsemi(`fsDeleteFolder`) | 目標為「目標已不存在之 junction」時回 `success`(視為資料夾不存在),連結本身仍在;與其文件「路徑存在但不是資料夾回 error」不一致(以 `stat` 判存在)。提案:以 `lstat` 判存在,懸空連結回 `error`(或明載於文件) | wsemi 1.9.84 實跑:`fsDeleteFolder(<懸空 junction>)` 回 `{ success }`、連結仍在;原始碼 `fsExistsCore` 用 `statSync` |
| 2026-11-29 | 自有套件 | w-dwdata-builder(全量同步之前提) | 全部成功之輪把 `fdDwAttime` 整夾同步至 `fdDwCurrent`,而 builder 不清空該夾、說明亦未載明「須僅含本輪下載之項」,`funDownload` 實作者漏清即使移出之項反覆判刪除、重新出現時不重建。提案:builder 之說明載明此前提,或提供清空選項 | builder 1.1.47 `funBeforeEndNec`(`fsSyncFolder(fdDwAttime, fdDwCurrent)`);本庫改前版多輪實跑:移出之項每輪重複判刪除,重新出現時判 `no difference` 而結果不重建 |
| 2026-11-29 | 自有套件 | w-dwdata-tweq(`downloadFile`) | 下載成功後仍固定延遲 `timeDelay`(1 秒)才返回,每項 4 張圖多耗約 4 秒;選項鍵寫為 `retrietimeDelays`。提案:只在重試前延遲,並更正鍵名 | `src/downloadFile.mjs` 之重試迴圈(`await delay(timeDelay)` 在判斷成功之前);本次測試每項處理約 4 秒 |
| 2026-11-29 | 自有套件 | wsemi(路徑包含判定) | 判斷「路徑是否嚴格位於資料夾內」之 `_isPathInside` 為內部模組,同系列多個下載套件各自寫同一判定(含以 `..` 起首之子名稱易誤判之處)。提案:公開該函數 | wsemi 1.9.84 `src/_isPathInside.mjs`;本庫 `src/chkPath.mjs` 之 `isInside` |
| 2026-11-29 | 全域技能 | role-coder-for-test | 提醒:`node:test` 之 `mock.method` 對同一方法疊加兩個以上替身時,清理須反序 `restore`;依建立順序還原會遺留先建之替身,污染其後之測試 | Node 24.22.1 實跑:FIFO 還原後仍回傳第 1 個替身之值,LIFO 還原回原函數 |
| 2026-11-29 | 全域技能 | role-coder-for-validate(輸入空間表) | 提案:以外部值組檔案路徑之功能,輸入空間表之標準軸宜含「平台 × 該平台檔名之特殊字元」;只列分隔字元與 `.`、`..` 會漏掉平台專屬寫法 | 本庫名稱判定於分隔字元與 `.`、`..` 之外另須補 Windows 冒號;`src/chkPath.mjs` 之 `isLocalEntry`、`test/unit-itemId.test.mjs` |
