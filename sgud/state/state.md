# w-dwdata-tweq 狀態(現況)

> 只記現況,不寫過程(過程見 `sgud/exp/experience.md`)。規則見 `sgud/rule/rulebook.md`。

## 1. wsemi 列舉函數之第 2 參數遷移(R-WS-01、R-WS-02)

- 2026-11-26 完成。現行依賴(`package.json`):`wsemi` ^1.9.106、`w-dwdata-builder` ^1.1.60、`sharp` ^0.35.6、`w-package-tools` ^1.1.36(devDependencies)。
- 站點全集(`src` 僅 1 處,README 與根目錄範例無列舉呼叫):`src/WDwdataTweq.mjs:281` 預設 `funGetCurrent`:`fsTreeFolder(fdDwCurrent, { levelLimit: 1 })`,語意為只列第 1 層,與舊寫法(第 2 參數為數字 1)一致。
- 測試:`test/unit-levelLimit.test.mjs` 為層數語意案;該站點改為省略第 2 參數或 `{ levelLimit: 2 }` 之變異皆使該案轉紅;修前版(舊寫法)對 wsemi 1.9.80 之既有測試為 13 綠、11 紅(`invalid opt: must be an object`)。
- 已知缺口:該站點之消費端逐項讀取並 `JSON.parse`,未濾除資料夾項目,`fdDwCurrent` 第 1 層含子資料夾時預設 `funGetCurrent` 會因讀取資料夾(EISDIR)而失敗(與列舉層數無關,舊寫法亦然);正常流程下 `fdDwCurrent` 只含檔案。屬範圍外,未修。

## 2. 逐項處理失敗之行為(R-IF-01、R-IF-02)

- 2026-11-28:依 `w-dwdata-builder` ^1.1.46(其依賴 `w-data-scheduler` ^1.0.77)之行為改寫測試,`src` 未改(Gitea #216)。
- 現行行為(由依賴提供):`funAdd`、`funModify`、`funRemove` 單項失敗不中止本輪,另發 1 筆 `warn` 事件 `fail-items-stage-main`;`fdDwCurrent` 只收處理成功之項,失敗與未處理者維持前次內容而下輪重試;`end` 事件帶本輪結果 `{ success, failed, msgCancel }`。本庫不提供 `funBeforeEnd` 設定。以預設 `funDownload`、`funGetCurrent` 多輪實跑確認(下輪重試、修好後入庫、下載回應非 2xx 時 `fdDwCurrent` 不變)。
- 測試:`test/unit-srLog.test.mjs` 14 案;全套案數見第 3 節。

## 3. 預設處理函數之檔案操作與下載資料夾(R-FSE-01～09)

- R-FSE-01～03、05～08 已完成並提交。2026-12-07 R-FSE-09 完成(未提交、未發布,版本仍 1.0.109):結果資料夾位置改由 `src/getResultKind.mjs` 判為不存在、實體資料夾、非實體資料夾、判不出四態,wsemi 1.9.105 起查詢失敗回 `false` 後,查詢失敗仍回報 `failed to check result folder`(帶 `code`),替換前判不出者不改名;README 未改(未新增訊息,回到其已載之行為)。預設 `funAdd`、`funModify`、`funRemove`、`funDownload` 與 `downloadPics` 之檔案操作皆檢查回傳(wsemi `chkFsResult`);預設 `funDownload` 寫檔前清空 `fdDwAttime`;預設 `funAdd`、`funModify` 先於選項 `fdResultTemp`(預設 `./_resultTemp`)產出、成功後替換(`src/renewFolder.mjs`);主鍵值(wsemi `isFileName`;不合格之項不寫檔、逐項失敗、不取消本輪;Windows 另拒冒號、禁用字元與控制字元)與工作資料夾重疊之檢查(`src/chkPath.mjs`,wsemi `isPathInside`)。行為改變載於 README〈Breaking changes〉首兩節。
- 依賴(已安裝):`wsemi` 1.9.106、`w-dwdata-builder` 1.1.60、`w-data-scheduler` 1.0.91。
- 測試:`npm test` 共 10 檔,Windows 142 通過、1 略過(檔案符號連結案,本機無建立權限;僅 Windows 執行之案:含冒號主鍵值 4、禁用字元主鍵值 5、磁碟機相對路徑 1、掛載點型 junction 4);本節相關為 `unit-fsError`(39)、`unit-renew`(29)、`unit-itemId`(24)、`unit-workFolders`(5),共用工具 `test/lib/runTools.mjs`。
- 部分:任務紀錄資料夾(`fdTaskCpActualSrc`、`fdTaskCpSrc`)不可用時工廠函數之 Promise 以固定訊息 reject(依賴行為);其餘工作資料夾建構期建夾仍不檢查回傳(R-FSE-04)。
- 依賴行為(`wsemi` 1.9.86、`w-data-scheduler` 1.0.80,實測):指向磁碟區 GUID 路徑之 junction(如掛載磁碟區之資料夾)視為連結:作為 `fdDwAttime`、`fdDwCurrent` 時每輪取消,作為 `fdTagRemove`(使用刪除防抖)時 `funRemove` 照常執行而刪除 tag 不解除、每輪記 `error`;其內之實體子資料夾照常。以模擬之 junction 實測,未以實際掛載之磁碟區測。
- 已知界線:資料夾重疊檢查只比字面路徑,不解析連結;暫存資料夾於程序被中止或清除失敗時遺留,不影響後續(名稱唯一),不自動清除;掛載點型 junction 之判定範圍依 `wsemi` `fsIsFolder` 之說明;工作資料夾路徑解析後仍含 NUL 字元者,重疊檢查不拒(任何檔案操作皆失敗);目標已不存在之掛載點型 junction 其 `lstat` 回 `ENOENT`,判為不存在;預設 `funRemove` 於判定之後、刪除之前該位置之 `lstat` 與 `stat` 才同時被拒者,wsemi `fsDeleteFolder` 回成功(視為不存在),該項列成功而資料夾仍在;建構期建工作資料夾時查詢被拒者不拒絕建構,由其後階段失敗(R-FSE-04)。
- 升級影響:改版前已移出下載區間、其後以相同內容重新出現之項,結果缺漏不會自行補回(`fdDwCurrent` 仍含該項而判為無變更),刪除 `fdDwCurrent/<主鍵值>.json` 後下輪判新增。

## 4. 地震時間之判讀(R-TIME-01～03)

- 2026-12-03 完成(未提交、未發布,版本仍 1.0.104)。`src/parseData.mjs` 改以 wsemi `time2day` 判定、固定 `+08:00`,本庫不再 `import` `dayjs`。依賴 `wsemi` 1.9.97。
- 升級影響(載於 README〈Breaking changes〉首節):原 `time` 偏移非 `+08:00` 之項(UTC 主機即全部)下輪判變更;`Asia/Taipei` 主機只有 1937～1979 年間部分期間之紀錄。
- 測試:`test/unit-parseData.test.mjs` 14 案(子行程輔助 `test/lib/parseDataChild.mjs`);全套案數見第 3 節。
