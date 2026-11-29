# w-dwdata-tweq 狀態(現況)

> 只記現況,不寫過程(過程見 `sgud/exp/experience.md`)。規則見 `sgud/rule/rulebook.md`。

## 1. wsemi 列舉函數之第 2 參數遷移(R-WS-01、R-WS-02)

- 2026-11-26 完成。現行依賴(`package.json`):`wsemi` ^1.9.84、`w-dwdata-builder` ^1.1.47、`w-package-tools` ^1.1.32(devDependencies)。
- 站點全集(`src` 僅 1 處,README 與根目錄範例無列舉呼叫):`src/WDwdataTweq.mjs:258` 預設 `funGetCurrent`:`fsTreeFolder(fdDwCurrent, { levelLimit: 1 })`,語意為只列第 1 層,與舊寫法(第 2 參數為數字 1)一致。
- 測試:`test/unit-levelLimit.test.mjs` 為層數語意案;該站點改為省略第 2 參數或 `{ levelLimit: 2 }` 之變異皆使該案轉紅;修前版(舊寫法)對 wsemi 1.9.80 之既有測試為 13 綠、11 紅(`invalid opt: must be an object`)。
- 已知缺口:該站點之消費端逐項讀取並 `JSON.parse`,未濾除資料夾項目,`fdDwCurrent` 第 1 層含子資料夾時預設 `funGetCurrent` 會因讀取資料夾(EISDIR)而失敗(與列舉層數無關,舊寫法亦然);正常流程下 `fdDwCurrent` 只含檔案。屬範圍外,未修。

## 2. 逐項處理失敗之行為(R-IF-01、R-IF-02)

- 2026-11-28:依 `w-dwdata-builder` ^1.1.46(其依賴 `w-data-scheduler` ^1.0.77)之行為改寫測試,`src` 未改(Gitea #216)。
- 現行行為(由依賴提供):`funAdd`、`funModify`、`funRemove` 單項失敗不中止本輪,另發 1 筆 `warn` 事件 `fail-items-stage-main`;`fdDwCurrent` 只收處理成功之項,失敗與未處理者維持前次內容而下輪重試;`end` 事件帶本輪結果 `{ success, failed, msgCancel }`。本庫不提供 `funBeforeEnd` 設定。以預設 `funDownload`、`funGetCurrent` 多輪實跑確認(下輪重試、修好後入庫、下載回應非 2xx 時 `fdDwCurrent` 不變)。
- 測試:`test/unit-srLog.test.mjs` 14 案;全套案數見第 3 節。

## 3. 預設處理函數之檔案操作與下載資料夾(R-FSE-01～07)

- 2026-11-29 完成 R-FSE-01～03、05～07,未提交、未發布(版本仍 1.0.93)。預設 `funAdd`、`funModify`、`funRemove`、`funDownload` 與 `downloadPics` 之檔案操作皆檢查回傳(`src/chkFsResult.mjs`);預設 `funRemove` 以 `lstat` 判定目標;預設 `funDownload` 寫檔前清空 `fdDwAttime`;預設 `funAdd`、`funModify` 先於新選項 `fdResultTemp`(預設 `./_resultTemp`)產出、成功後替換(`src/renewFolder.mjs`);主鍵值(含預設 `funDownload`:不合格之項不寫檔、逐項失敗、不取消本輪;Windows 另拒冒號)與工作資料夾重疊之檢查(`src/chkPath.mjs`)。行為改變載於 README〈Breaking changes〉首節。
- 依賴(已安裝):`wsemi` 1.9.84、`w-dwdata-builder` 1.1.47、`w-data-scheduler` 1.0.78。
- 測試:`npm test` 共 9 檔 100 案(檔案符號連結案於無建立權限時略過;含冒號主鍵值之 4 個行為案只於 Windows 執行);本節相關為 `unit-fsError`(25)、`unit-renew`(22)、`unit-itemId`(16)、`unit-workFolders`(5),共用工具 `test/lib/runTools.mjs`。
- 未做:建構期建夾不檢查回傳(R-FSE-04,`fdTaskCp*` 兩處被占用時全程無聲),併第 725 項。
- 未做:主鍵值名稱判定未涵蓋 Windows 不允許之其他檔名字元,含此類字元之主鍵值使預設 `funDownload` 寫檔失敗而取消本輪,併第 728 項(wsemi 共用之單一名稱判定)。
- 已知界線:資料夾重疊檢查只比字面路徑,不解析連結;暫存資料夾於程序被中止或清除失敗時遺留,不影響後續(名稱唯一),不自動清除。
- 升級影響:改版前已移出下載區間、其後以相同內容重新出現之項,結果缺漏不會自行補回(`fdDwCurrent` 仍含該項而判為無變更),刪除 `fdDwCurrent/<主鍵值>.json` 後下輪判新增。
