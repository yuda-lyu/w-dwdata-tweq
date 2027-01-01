# w-dwdata-tweq 狀態(現況)

> 只記現況,不寫過程(過程見 `sgud/exp/experience.md`)。規則見 `sgud/rule/rulebook.md`。

## 1. wsemi 列舉函數之第 2 參數遷移(R-WS-01、R-WS-02)

- 2026-11-26 完成。現行依賴(`package.json`):`wsemi` ^1.9.135、`w-dwdata-builder` ^1.1.80、`sharp`、`w-package-tools`(devDependencies)。
- 站點全集:`src`、README 與根目錄範例皆無列舉呼叫;前次數據由 `w-dwdata-builder` 列舉,只列第 1 層(晚於 1.0.128)。
- 測試:`test/unit-levelLimit.test.mjs` 為層數語意案(黑箱),釘住所依賴之行為。
- 前次數據之讀取(R-FSE-10)略過子資料夾與名稱不以 `.json` 結尾者,第 1 層含此類項目時照常執行。

## 2. 逐項處理失敗之行為(R-IF-01、R-IF-02)

- 行為由 `w-dwdata-builder`(現行 ^1.1.80)與其依賴 `w-data-scheduler` 提供(Gitea #216)。
- 現行行為(由依賴提供):`funAdd`、`funModify`、`funRemove` 單項失敗不中止本輪,另發 1 筆 `warn` 事件 `fail-items-stage-main`;`fdDwCurrent` 只收處理成功之項,失敗與未處理者維持前次內容而下輪重試;`end` 事件帶本輪結果 `{ success, failed, msgCancel, compare }`(`compare` 為比對所得之筆數,未完成比對者為 `null`)。本庫不提供 `funBeforeEnd` 設定。以預設 `funDownload`、`funGetCurrent` 多輪實跑確認(下輪重試、修好後入庫、下載失敗時 `fdDwAttime` 與 `fdDwCurrent` 皆不變)。
- 測試:`test/unit-srLog.test.mjs` 14 案;全套案數見第 3 節。

## 3. 預設處理函數之檔案操作、選項讀取與下載(R-FSE-01～13、R-OPT-01～05、R-NET-01～06、R-DOC-01～02)

- 標題所列各條已完成。結果資料夾位置由 `src/getResultKind.mjs` 判四態;預設處理函數與 `downloadPics`、`cropPic` 之檔案操作皆檢查回傳並給固定訊息;寫檔皆為原子寫入;預設 `funAdd`、`funModify` 先於 `fdResultTemp` 產出、成功後替換(`src/renewFolder.mjs`)。行為改變載於 README〈Breaking changes〉。
- 主鍵值(晚於 1.0.127):`<主鍵值>` 與 `<主鍵值>.json` 皆須能作 Windows 檔名,各平台一致;同一輪清單內與較前者僅大小寫不同者同列。不符之新增與變更項由 `w-dwdata-builder` 判失敗而不呼叫 `funAdd`、`funModify`(自給者亦同,晚於 1.0.128);判定函數 `isIdName`、`genIsCaseDup` 用建構器者。刪除項照常呼叫 `funRemove`,預設者只要求為單一名稱,舊版所留之結果可刪除。
- 前次數據:未給 `funGetCurrent` 時由 `w-dwdata-builder` 讀取(晚於 1.0.128),他檔略過、無效者視為沒有並各記 1 筆 `srLog.warn` 與 `warn` 事件、讀不到或第 1 層有連結即取消本輪;`fdDwAttime`、`fdDwCurrent` 本身為連結者建構即拒絕。
- 選項:`opt` 經 wsemi `getOptReader` 讀取,`timeToleranceRemove`、`keyId`、七個資料夾與五個處理函數給了而無效即 reject;工作資料夾以 `fsIsPathOverlap` 依實際位置判重疊,建立失敗即 reject(皆在建構期)。晚於 1.0.129:於 Windows 不能建立之名稱於入口拒絕;相對路徑於呼叫當下定案為絕對路徑(`rdFd`、`src/toAbsPath.mjs`);本身是否為連結依作業系統實際所到之處判定(`src/chkFolderLink.mjs`)。兩檔與 `w-dwdata-builder` 內容相同,共用函數之提案見回饋 #35。
- Windows 以外,`fdDwAttime`、`fdDwCurrent` 為「連結/../x」者:`w-dwdata-builder` 1.1.80 起與本庫相同,依系統實際所到之處判定。
- 下載:氣象署查詢與每張圖檔之 `fetch` 皆有 60 秒時限;圖檔最多 3 次、原子寫入;非 2xx 者取消本文而不等待(晚於 1.0.129)。氣象署查詢失敗(連線、逾時、非 2xx、內容不是 JSON、`data` 不是陣列)一律以固定訊息與 `code` 取消本輪,`fdDwAttime` 不清空,不輸出 console(R-NET-01～03,晚於 1.0.128);已收到狀態碼者(含讀取本文失敗,晚於 1.0.129)另帶 `httpStatus`;沒有數據(空陣列)仍為 `no data`。圖檔失敗之 console 輸出為一列固定訊息,`useShowLog: false` 時不輸出(晚於 1.0.127)。
- 依賴(已安裝):`wsemi` 1.9.135、`w-dwdata-builder` 1.1.80、`w-data-scheduler` 1.0.110。
- 測試:`npm test` 共 19 檔 378 案,Windows 377 通過、1 略過(檔案符號連結案,本機無建立權限);僅 Windows 執行之案為不能建立之資料夾名稱、掛載點型 junction、磁碟機相對路徑,及預設 `funRemove` 對含冒號、禁用字元之主鍵值。本節相關為 `unit-fsError`、`unit-renew`、`unit-itemId`、`unit-current`、`unit-cropPic`、`unit-useShowLog`、`unit-readme`、`unit-workFolders`、`unit-paths`、`unit-cwd`、`unit-options`、`unit-downloadFile`、`unit-downloadEqs`,共用工具 `test/lib/runTools.mjs`(接線案與改變工作目錄之案另以子行程執行 `test/lib/wiringChild.mjs`、`test/lib/cwdChild.mjs`)。
- 測試期望依上列已安裝之依賴版本寫定;以較舊之 `wsemi`、`w-data-scheduler` 或 `w-dwdata-builder` 執行時會有紅案(錯誤代碼、`httpStatus`、`compare` 欄、主鍵值之判定)。
- 依賴行為(`wsemi` 1.9.86、`w-data-scheduler` 1.0.80,實測):指向磁碟區 GUID 路徑之 junction(如掛載磁碟區之資料夾)視為連結:作為 `fdDwAttime`、`fdDwCurrent` 時建構即拒絕(R-FSE-12),作為 `fdTagRemove`(使用刪除防抖)時 `funRemove` 照常執行而刪除 tag 不解除、每輪記 `error`;其內之實體子資料夾照常。以模擬之 junction 實測,未以實際掛載之磁碟區測。
- 已知界線:資料夾重疊與可用性只在建構期判一次,建構後才改成連結或被占位者由其後階段失敗;建構期建夾失敗時,先前已建立之資料夾不回收;暫存資料夾於程序被中止或清除失敗時遺留,不影響後續(名稱唯一),不自動清除;掛載點型 junction 之判定範圍依 `wsemi` `fsIsFolder` 之說明;目標已不存在之掛載點型 junction 其 `lstat` 回 `ENOENT`,判為不存在;預設 `funRemove` 於判定之後、刪除之前該位置才讀不到者,wsemi `fsDeleteFolder`(1.9.128 起)回失敗並帶系統錯誤碼,該項列 `failed`、下輪重試。
- 已知界線(晚於 1.0.127):清單含不能作檔名之主鍵值之輪不完全同步,`fdDwCurrent` 內之其他檔案不清除;只差大小寫之兩項,若下載清單把新項排在既有項之前,既有項於完全同步之輪自 `fdDwCurrent` 移除,其後每輪列 `failed`(建構器之行為,回饋 #32);`fdDwCurrent` 之子資料夾內含連結者,完全同步每輪失敗並發 `error` 事件,移除該連結後恢復;非 Windows 之檔名上限為 255 位元組,`<主鍵值>.json` 未逾 255 個字元而逾該上限者,寫檔失敗而取消本輪。
- 升級影響:改版前已移出下載區間、其後以相同內容重新出現之項,結果缺漏不會自行補回(`fdDwCurrent` 仍含該項而判為無變更),刪除 `fdDwCurrent/<主鍵值>.json` 後下輪判新增。

## 4. 地震時間與編號之判讀(R-TIME-01～04)

- 2026-12-03 完成。`src/parseData.mjs` 以 wsemi `time2day` 判定、固定 `+08:00`,本庫不 `import` `dayjs`。
- 地震編號須為正整數,否則 `id` 為 `''`(R-TIME-04,晚於 1.0.128)。
- 升級影響(載於 README〈Breaking changes〉):原 `time` 偏移非 `+08:00` 之項(UTC 主機即全部)下輪判變更;`Asia/Taipei` 主機只有 1937～1979 年間部分期間之紀錄。
- 測試:`test/unit-parseData.test.mjs`(子行程輔助 `test/lib/parseDataChild.mjs`);全套案數見第 3 節。

## 5. 測試守門(R-TEST-01、R-TEST-02)

- 已完成。`test/lib/netGuard.mjs` 使測試不能對外連線、不能寫入套件根目錄之 `_*`;19 個測試檔與 `test/lib/` 內會載入 `src` 之 5 檔第一行匯入,`test/unit-netGuard.test.mjs`(13 案)驗攔截有效並掃描漏匯入。測試之暫存一律在 `test/_tmp/<案名>/`。
- 已知界線:寫檔只攔套件根目錄之 `_*`,根目錄之其他名稱不攔;守門涵蓋 `fetch`、TCP 連線與 `fs` 之寫入類函數;原生模組自行寫檔或另起外部程式者不在內(本庫 `src` 與其依賴目前無此途徑)。

## 6. tq1098b(2026-12-23)

- 本輪:選項嚴格讀取、下載時限與重試、工作資料夾重疊依實際位置(第 3 節),及測試守門(第 5 節);改動行之機械變異全部判殺。
- 下游掃描:無任何套件引用本套件(含 `w-dwdata-tweqmp`)。

## 7. tq1795(2026-12-29)

- 本輪:四件外審之發現逐條重現與處理(第 1、3 節之[晚於 1.0.127]各點),README 新增〈本輪結果〉〈主鍵值〉〈資料夾〉與兩張訊息表,並以測試比對。
- 下游掃描:無任何套件引用本套件。
- 只以文件載明、不改程式者見 R-DOC-02;提請上游考量者見回饋 #24、#25、#27(處置見 #28～#30)。

## 8. tq1984(2026-12-31)

- 本輪(晚於 1.0.128):前次數據之讀取與主鍵值判定換用 `w-dwdata-builder` 1.1.79 所提供者,刪除本庫自寫之同義函數;下載失敗改為取消本輪並帶固定訊息;四件外審發現處理完畢(第 3、4 節)。
- 保留於本庫者:本身為連結之檢查與六個工作資料夾之建立(皆先於建構器執行,交由建構器時訊息或已建立之資料夾不同)、`renewFolder` 之三步改名(R-FSE-06)。
- 主鍵值合格之輸入以新舊多輪對拍確認結果不變(刻意改變者除外)。

## 9. dw2080(2027-01-01)

- 本輪(晚於 1.0.129):連結檢查依作業系統實際所到之處(R-FSE-12)、相對路徑於呼叫當下定案(R-OPT-05)、不能建立之資料夾名稱於入口拒絕(R-OPT-02)。
- 非 2xx 之回應取消其本文而不等待,`src/cancelBody.mjs` 已併入呼叫處並刪除(R-NET-04);讀取本文失敗者帶 `httpStatus`(R-NET-01);`downloadPics` 之目的資料夾跟進連結(R-FSE-01)。
- 有效輸入之新舊多輪對拍 0 處不同;機械變異無未處置者。

## 10. gt2142(2027-01-01)

- 本輪(晚於 1.0.130):圖檔之回應為 204、205 或本文 0 位元組者視為該次嘗試失敗,依既有次數重試,不寫檔(R-NET-06);`getResultKind` 改用 wsemi `fsGetEntryKind`,本庫不再自行呼叫 `lstat`(R-FSE-09)。
- 新舊對拍:有內容之回應、四態與讀取被拒者結果不變;改變者只有 README〈Breaking changes〉所列各點。機械變異無未處置者。
- 最近一次驗證:全套 385 passing、1 pending(建立檔案之符號連結須系統權限)、0 failing;eslint 0。
