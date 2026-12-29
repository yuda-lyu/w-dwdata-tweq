# w-dwdata-tweq 狀態(現況)

> 只記現況,不寫過程(過程見 `sgud/exp/experience.md`)。規則見 `sgud/rule/rulebook.md`。

## 1. wsemi 列舉函數之第 2 參數遷移(R-WS-01、R-WS-02)

- 2026-11-26 完成。現行依賴(`package.json`):`wsemi` ^1.9.129、`w-dwdata-builder` ^1.1.78、`sharp`、`w-package-tools`(devDependencies)。
- 站點全集(`src` 僅 1 處,README 與根目錄範例無列舉呼叫):`src/readDataItems.mjs` 之 `listItems`:`fsTreeFolder(fd, { levelLimit: 1 })`,只列第 1 層。
- 測試:`test/unit-levelLimit.test.mjs` 為層數語意案(黑箱);該站點改為省略第 2 參數或 `{ levelLimit: 2 }` 之變異皆使該案轉紅。
- 前次數據之讀取(R-FSE-10)略過子資料夾與名稱不以 `.json` 結尾者,第 1 層含此類項目時照常執行。

## 2. 逐項處理失敗之行為(R-IF-01、R-IF-02)

- 行為由 `w-dwdata-builder`(現行 ^1.1.78)與其依賴 `w-data-scheduler` 提供(Gitea #216)。
- 現行行為(由依賴提供):`funAdd`、`funModify`、`funRemove` 單項失敗不中止本輪,另發 1 筆 `warn` 事件 `fail-items-stage-main`;`fdDwCurrent` 只收處理成功之項,失敗與未處理者維持前次內容而下輪重試;`end` 事件帶本輪結果 `{ success, failed, msgCancel, compare }`(`compare` 為比對所得之筆數,未完成比對者為 `null`)。本庫不提供 `funBeforeEnd` 設定。以預設 `funDownload`、`funGetCurrent` 多輪實跑確認(下輪重試、修好後入庫、下載回應非 2xx 時 `fdDwCurrent` 不變)。
- 測試:`test/unit-srLog.test.mjs` 14 案;全套案數見第 3 節。

## 3. 預設處理函數之檔案操作、選項讀取與下載(R-FSE-01～13、R-OPT-01～04、R-NET-01～05、R-DOC-01～02)

- 標題所列各條已完成。結果資料夾位置由 `src/getResultKind.mjs` 判四態;預設處理函數與 `downloadPics`、`cropPic` 之檔案操作皆檢查回傳並給固定訊息;寫檔皆為原子寫入;預設 `funAdd`、`funModify` 先於 `fdResultTemp` 產出、成功後替換(`src/renewFolder.mjs`)。行為改變載於 README〈Breaking changes〉。
- 主鍵值(晚於 1.0.127):`<主鍵值>` 與 `<主鍵值>.json` 皆須能作 Windows 檔名,各平台一致;同一輪清單內與較前者僅大小寫不同者同列。不符者由預設 `funAdd`、`funModify` 判失敗;預設 `funRemove` 只要求為單一名稱,舊版所留之結果可刪除。
- 前次數據(晚於 1.0.127):由 `src/readDataItems.mjs` 讀取,他檔略過、無效者視為沒有並記 1 筆 `srLog.warn`、讀不到或第 1 層有連結即取消本輪;`fdDwAttime`、`fdDwCurrent` 本身為連結者建構即拒絕。
- 選項:`opt` 經 wsemi `getOptReader` 讀取,`timeToleranceRemove`、`keyId`、七個資料夾與五個處理函數給了而無效即 reject;工作資料夾以 `fsIsPathOverlap` 依實際位置判重疊,建立失敗即 reject(皆在建構期)。
- 下載:氣象署查詢與每張圖檔之 `fetch` 皆有 60 秒時限;圖檔最多 3 次、原子寫入;非 2xx 者取消本文。失敗之 console 輸出為一列固定訊息(狀態碼,或錯誤類別與代碼),`useShowLog: false` 時不輸出(晚於 1.0.127)。回應之 `data` 不是陣列即取消本輪。
- 依賴(已安裝):`wsemi` 1.9.129、`w-dwdata-builder` 1.1.78、`w-data-scheduler` 1.0.108。
- 測試:`npm test` 共 17 檔 283 案,Windows 282 通過、1 略過(檔案符號連結案,本機無建立權限);僅 Windows 執行之案為掛載點型 junction、磁碟機相對路徑,及預設 `funRemove` 對含冒號、禁用字元之主鍵值。本節相關為 `unit-fsError`、`unit-renew`、`unit-itemId`、`unit-current`、`unit-cropPic`、`unit-useShowLog`、`unit-readme`、`unit-workFolders`、`unit-options`、`unit-downloadFile`、`unit-downloadEqs`,共用工具 `test/lib/runTools.mjs`(接線案另以子行程執行 `test/lib/wiringChild.mjs`)。
- 測試期望依上列已安裝之依賴版本寫定;以較舊之 `wsemi`、`w-data-scheduler` 或 `w-dwdata-builder` 執行時會有紅案(錯誤代碼、`compare` 欄)。
- 依賴行為(`wsemi` 1.9.86、`w-data-scheduler` 1.0.80,實測):指向磁碟區 GUID 路徑之 junction(如掛載磁碟區之資料夾)視為連結:作為 `fdDwAttime`、`fdDwCurrent` 時建構即拒絕(R-FSE-12),作為 `fdTagRemove`(使用刪除防抖)時 `funRemove` 照常執行而刪除 tag 不解除、每輪記 `error`;其內之實體子資料夾照常。以模擬之 junction 實測,未以實際掛載之磁碟區測。
- 已知界線:資料夾重疊與可用性只在建構期判一次,建構後才改成連結或被占位者由其後階段失敗;建構期建夾失敗時,先前已建立之資料夾不回收;暫存資料夾於程序被中止或清除失敗時遺留,不影響後續(名稱唯一),不自動清除;掛載點型 junction 之判定範圍依 `wsemi` `fsIsFolder` 之說明;目標已不存在之掛載點型 junction 其 `lstat` 回 `ENOENT`,判為不存在;預設 `funRemove` 於判定之後、刪除之前該位置才讀不到者,wsemi `fsDeleteFolder`(1.9.128 起)回失敗並帶系統錯誤碼,該項列 `failed`、下輪重試。
- 已知界線(晚於 1.0.127):不符主鍵值規則之項,自給之 `funAdd`、`funModify`、`funRemove` 仍會收到,自給函數成功者列為成功而其數據不進 `fdDwCurrent`,下輪再判新增;`fdDwCurrent` 之子資料夾內含連結者,完全同步每輪失敗並發 `error` 事件,移除該連結後恢復;非 Windows 之檔名上限為 255 位元組,`<主鍵值>.json` 未逾 255 個字元而逾該上限者,寫檔失敗而取消本輪。
- 升級影響:改版前已移出下載區間、其後以相同內容重新出現之項,結果缺漏不會自行補回(`fdDwCurrent` 仍含該項而判為無變更),刪除 `fdDwCurrent/<主鍵值>.json` 後下輪判新增。

## 4. 地震時間之判讀(R-TIME-01～03)

- 2026-12-03 完成。`src/parseData.mjs` 以 wsemi `time2day` 判定、固定 `+08:00`,本庫不 `import` `dayjs`。
- 升級影響(載於 README〈Breaking changes〉):原 `time` 偏移非 `+08:00` 之項(UTC 主機即全部)下輪判變更;`Asia/Taipei` 主機只有 1937～1979 年間部分期間之紀錄。
- 測試:`test/unit-parseData.test.mjs`(子行程輔助 `test/lib/parseDataChild.mjs`);全套案數見第 3 節。

## 5. 測試守門(R-TEST-01、R-TEST-02)

- 已完成。`test/lib/netGuard.mjs` 使測試不能對外連線、不能寫入套件根目錄之 `_*`;17 個測試檔與 `test/lib/` 內會載入 `src` 之 4 檔第一行匯入,`test/unit-netGuard.test.mjs`(13 案)驗攔截有效並掃描漏匯入。測試之暫存一律在 `test/_tmp/<案名>/`。
- 已知界線:寫檔只攔套件根目錄之 `_*`,根目錄之其他名稱不攔;守門涵蓋 `fetch`、TCP 連線與 `fs` 之寫入類函數;原生模組自行寫檔或另起外部程式者不在內(本庫 `src` 與其依賴目前無此途徑)。

## 6. tq1098b(2026-12-23)

- 本輪:選項嚴格讀取、下載時限與重試、工作資料夾重疊依實際位置(第 3 節),及測試守門(第 5 節);改動行之機械變異全部判殺。
- 下游掃描:無任何套件引用本套件(含 `w-dwdata-tweqmp`)。

## 7. tq1795(2026-12-29)

- 本輪:四件外審之發現逐條重現與處理(第 1、3 節之[晚於 1.0.127]各點),README 新增〈本輪結果〉〈主鍵值〉〈資料夾〉與兩張訊息表,並以測試比對。
- 下游掃描:無任何套件引用本套件。
- 只以文件載明、不改程式者見 R-DOC-02;提請上游考量者見回饋 #24、#25、#27。
