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
| 2026-11-29 | 自有套件 | w-data-scheduler(任務紀錄無法使用時) | 偵測階段因 `fsTaskCp` 拋錯而中止時,`end` 之結果各清單為空、`msgCancel` 為空字串,呼叫端無法與「無事可做」分辨(`funBeforeEnd` 亦不呼叫);`timeToleranceRemove` > 0 時 `coreRetake` 等不到任務物件,約 200 秒(`waitFun` 預設 200 次)後才發 `end`。提案:中止時設 `msgCancel`,偵測階段失敗即結束 `coreRetake` 之等待 | `wsemi` 1.9.86、`w-data-scheduler` 1.0.79 實跑:任務紀錄資料夾位置為檔案,`timeToleranceRemove` 為 1000 時 `end` 於 203 秒後發出,紀錄 `proc-coreDetect` 與 `proc-coreRetake`(`exceeded attemptNum`)兩筆 `error` |
| 2026-11-29 | 自有套件 | wsemi(掛載點型目錄連結作為使用端之工作資料夾) | 1.9.86 起此類資料夾本身視為連結:`fsTreeFolder` 對其回 `invalid fd: must be an existing folder`、`fsCleanFolder` 回錯;掛載磁碟區之資料夾直接作為資料根之設定因此每輪失敗,改用其內之子資料夾可行。提案:變更紀錄與 README 明載此遷移情形,或評估「根本身可為掛載點」 | 本庫以預設處理函數於 1.9.85、1.9.86 各跑兩輪對照:`fdDwAttime`、`fdDwCurrent` 為此類 junction 時 1.9.86 每輪取消;`fdTagRemove`(使用刪除防抖)為此類 junction 時 `funRemove` 照常執行而刪除 tag 不解除、每輪記 `error`;其內子資料夾兩版皆正常 |
| 2026-11-29 | 自有套件 | w-data-scheduler(上列「任務紀錄無法使用時」) | 1.0.80 已處理:任務紀錄資料夾不可用時建構期即拋固定訊息,不再回空結果、不再延後發 `end`。本庫斷言舊行為之案隨之改寫 | `w-data-scheduler` 1.0.80、`w-dwdata-builder` 1.1.49 實跑:本庫工廠函數之 Promise 以固定訊息 reject;`test/unit-fsError.test.mjs` 之「任務紀錄資料夾」 |
| 2026-11-29 | 全域技能 | role-coder-for-validate(L3 新舊對照) | 提案:新舊版各跑之探測,兩邊皆須在輸出驗證夾具前提確已建出(例:列出被占用之位置),否則條件比對失準時舊版那一輪空跑而得假結果 | 本輪以案名前綴區分舊版時,夾具條件以全名比對而略過,舊版結果誤為成功,其後驗證夾具才發現並重跑 |
| 2026-12-03 | 自有套件 | 同系列之基於 `w-dwdata-builder` 之下載套件(各自之主鍵值說明) | 主鍵值為空字串之項不是「逐項失敗、不取消本輪」,而是比對階段(wsemi `ltdtDiffByKey` 要求非空字串)即取消整輪。以主鍵值判定函數把空字串併入「不合格、逐項失敗」之說明與帳本條文者與行為不符。提案:各套件核對其說明並以整輪實跑釘住 | 本庫 R-FSE-07 原文與 `WDwdataTweq` 之 JSDoc 即如此寫(本輪已更正);`test/unit-parseData.test.mjs` 之「比對階段取消」兩案;wsemi 1.9.95、1.9.97 之 `ltdtDiffByKey` 逐位元組相同 |
