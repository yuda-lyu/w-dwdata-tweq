# w-dwdata-tweq 狀態(現況)

> 只記現況,不寫過程(過程見 `sgud/exp/experience.md`)。規則見 `sgud/rule/rulebook.md`。

## 1. wsemi 列舉函數之第 2 參數遷移(R-WS-01、R-WS-02)

- 2026-11-26 完成。現行依賴(`package.json`):`wsemi` ^1.9.125、`w-dwdata-builder` ^1.1.73、`sharp` ^0.35.6、`w-package-tools` ^1.1.42(devDependencies)。
- 站點全集(`src` 僅 1 處,README 與根目錄範例無列舉呼叫):`src/WDwdataTweq.mjs:273` 預設 `funGetCurrent`:`fsTreeFolder(fdDwCurrent, { levelLimit: 1 })`,語意為只列第 1 層,與舊寫法(第 2 參數為數字 1)一致。
- 測試:`test/unit-levelLimit.test.mjs` 為層數語意案;該站點改為省略第 2 參數或 `{ levelLimit: 2 }` 之變異皆使該案轉紅。
- 已知缺口:該站點之消費端逐項讀取並 `JSON.parse`,未濾除資料夾項目,`fdDwCurrent` 第 1 層含子資料夾時預設 `funGetCurrent` 會因讀取資料夾(EISDIR)而失敗(與列舉層數無關,舊寫法亦然);正常流程下 `fdDwCurrent` 只含檔案。屬範圍外,未修。

## 2. 逐項處理失敗之行為(R-IF-01、R-IF-02)

- 2026-11-28:依 `w-dwdata-builder` ^1.1.46(其依賴 `w-data-scheduler` ^1.0.77)之行為改寫測試,`src` 未改(Gitea #216)。
- 現行行為(由依賴提供):`funAdd`、`funModify`、`funRemove` 單項失敗不中止本輪,另發 1 筆 `warn` 事件 `fail-items-stage-main`;`fdDwCurrent` 只收處理成功之項,失敗與未處理者維持前次內容而下輪重試;`end` 事件帶本輪結果 `{ success, failed, msgCancel }`。本庫不提供 `funBeforeEnd` 設定。以預設 `funDownload`、`funGetCurrent` 多輪實跑確認(下輪重試、修好後入庫、下載回應非 2xx 時 `fdDwCurrent` 不變)。
- 測試:`test/unit-srLog.test.mjs` 14 案;全套案數見第 3 節。

## 3. 預設處理函數之檔案操作、選項讀取與下載(R-FSE-01～09、R-OPT-01～04、R-NET-01～02)

- R-FSE-01～09、R-OPT-01～04、R-NET-01～02 已完成。結果資料夾位置由 `src/getResultKind.mjs` 判四態;預設 `funAdd`、`funModify`、`funRemove`、`funDownload` 與 `downloadPics` 之檔案操作皆檢查回傳;預設 `funAdd`、`funModify` 先於 `fdResultTemp` 產出、成功後替換(`src/renewFolder.mjs`;改名遇占用重試,晚於 1.0.123);主鍵值以 wsemi `isFileName` 判定,新增與變更於 Windows 另拒保留裝置名與以點、空白結尾者(`getFdItemNew`,晚於 1.0.125)。行為改變載於 README〈Breaking changes〉。
- 選項:`opt` 經 wsemi `getOptReader` 讀取,`timeToleranceRemove`、`keyId`、七個資料夾與五個處理函數給了而無效即 reject;工作資料夾以 `fsIsPathOverlap` 依實際位置判重疊,建立失敗即 reject(皆在建構期)。
- 下載:氣象署查詢與每張圖檔之 `fetch` 皆有 60 秒時限;圖檔最多 3 次、原子寫入。查詢失敗與圖檔每次嘗試失敗之 console 輸出皆為一列固定訊息(狀態碼,或錯誤類別與代碼),不含原錯誤與回應內容(晚於 1.0.123)。
- 依賴(已安裝):`wsemi` 1.9.125、`w-dwdata-builder` 1.1.73、`w-data-scheduler` 1.0.104。
- 測試期望依 `wsemi` 1.9.128 之行為寫定(狀態不合之錯誤帶 `code`);以較舊之 `wsemi` 執行時 5 案為紅(`unit-downloadFile` 2、`unit-fsError` 1、`unit-renew` 1、`unit-workFolders` 1)。
- 測試:`npm test` 共 13 檔 216 案,Windows 215 通過、1 略過(檔案符號連結案,本機無建立權限;僅 Windows 執行之案:含冒號主鍵值 4、禁用字元主鍵值 5、保留裝置名與尾端點／空白主鍵值 2、磁碟機相對路徑 1、掛載點型 junction 4);本節相關為 `unit-fsError`、`unit-renew`、`unit-itemId`、`unit-workFolders`、`unit-options`、`unit-downloadFile`、`unit-downloadEqs`,共用工具 `test/lib/runTools.mjs`(接線案另以子行程執行 `test/lib/wiringChild.mjs`)。
- 測試期望已隨 `w-data-scheduler` 新版更新:晚於 1.0.104 之版本其 `error` 事件帶原錯誤之 `code`,期望值依造成該失敗之系統錯誤碼寫明(無代碼者不得有此欄);以 1.0.104 執行時 13 案為紅(`unit-fsError` 12、`unit-renew` 1)。
- 依賴行為(`wsemi` 1.9.86、`w-data-scheduler` 1.0.80,實測):指向磁碟區 GUID 路徑之 junction(如掛載磁碟區之資料夾)視為連結:作為 `fdDwAttime`、`fdDwCurrent` 時每輪取消,作為 `fdTagRemove`(使用刪除防抖)時 `funRemove` 照常執行而刪除 tag 不解除、每輪記 `error`;其內之實體子資料夾照常。以模擬之 junction 實測,未以實際掛載之磁碟區測。
- 已知界線:資料夾重疊與可用性只在建構期判一次,建構後才改成連結或被占位者由其後階段失敗;建構期建夾失敗時,先前已建立之資料夾不回收;暫存資料夾於程序被中止或清除失敗時遺留,不影響後續(名稱唯一),不自動清除;掛載點型 junction 之判定範圍依 `wsemi` `fsIsFolder` 之說明;目標已不存在之掛載點型 junction 其 `lstat` 回 `ENOENT`,判為不存在;預設 `funRemove` 於判定之後、刪除之前該位置才讀不到者,wsemi `fsDeleteFolder`(1.9.128 起)回失敗並帶系統錯誤碼,該項列 `failed`、下輪重試。
- 升級影響:改版前已移出下載區間、其後以相同內容重新出現之項,結果缺漏不會自行補回(`fdDwCurrent` 仍含該項而判為無變更),刪除 `fdDwCurrent/<主鍵值>.json` 後下輪判新增。

## 4. 地震時間之判讀(R-TIME-01～03)

- 2026-12-03 完成。`src/parseData.mjs` 以 wsemi `time2day` 判定、固定 `+08:00`,本庫不 `import` `dayjs`。
- 升級影響(載於 README〈Breaking changes〉):原 `time` 偏移非 `+08:00` 之項(UTC 主機即全部)下輪判變更;`Asia/Taipei` 主機只有 1937～1979 年間部分期間之紀錄。
- 測試:`test/unit-parseData.test.mjs`(子行程輔助 `test/lib/parseDataChild.mjs`);全套案數見第 3 節。

## 5. 測試守門(R-TEST-01、R-TEST-02)

- 已完成。`test/lib/netGuard.mjs` 使測試不能對外連線、不能寫入套件根目錄之 `_*`;13 個測試檔與 `test/lib/` 內會載入 `src` 之 4 檔第一行匯入,`test/unit-netGuard.test.mjs`(13 案)驗攔截有效並掃描漏匯入。測試之暫存一律在 `test/_tmp/<案名>/`。
- 已知界線:寫檔只攔套件根目錄之 `_*`,根目錄之其他名稱不攔;守門涵蓋 `fetch`、TCP 連線與 `fs` 之寫入類函數;原生模組自行寫檔或另起外部程式者不在內(本庫 `src` 與其依賴目前無此途徑)。

## 6. tq1098b(2026-12-23)

- 本輪:選項嚴格讀取、下載時限與重試、工作資料夾重疊依實際位置(第 3 節),及測試守門(第 5 節);改動行之機械變異全部判殺。
- 下游掃描:無任何套件引用本套件(含 `w-dwdata-tweqmp`)。
- 版本仍為 1.0.122;上列改動晚於 1.0.122。
