# 教師手冊 · 操作、解說與驗收

## 課前準備

1. 在教室實際設備預跑 `setup.cmd`、`integration-test.cmd`。確認 Docker RAM 與 CPU、映像下載、GitHub 私人 repo 學生存取權。不要把開發機通過直接當作全班電腦都通過。
2. 測試結束會回到 baseline，執行 `start.cmd`，保留 CMD。打開 `/`、`/ops`、`/teacher`；把 Teacher token 貼入教師頁。
3. VPA 推薦需要實際使用量與觀測時間。可先暖機訂單流量 3–5 分鐘，再停止；這只是建議，請以 Recommendation 是否存在為準。若要完全乾淨的初始狀態，reset 後需重新暖機。
4. 所有事故限制在 `shop-lab`；不操作現有 `ca-lab` 或 `kind`。不要把教師 token 或 `.runtime` 放上投影或 GitHub。

## 建議 45 分鐘教學節奏

| 時間 | 教師操作 | 學生任務 |
| --- | --- | --- |
| 0–5 分 | 正常瀏覽、模擬送單，解說三個視窗 | 建立 Ready、CPU、HPA、VPA、Node 基準 |
| 5–15 分 | 「啟動商品流量」 | 提出假設、讀 HPA conditions、修復 maxReplicas |
| 15–27 分 | 停止商品流量，啟動訂單流量 | 比較 VPA recommendation、UID、requests，啟用 Recreate |
| 27–37 分 | 停止訂單流量，待 HPA 縮回 2，再「建立容量事故」 | 找 FailedScheduling 原因、確認 reserve 容量、uncordon |
| 37–45 分 | 「結束購物節」 | 確認 scale-down、drain 預備節點、重新購物與送單 |

時間只作授課規劃，不能保證控制器在指定秒數完成。若時間不足，讓學生解釋目前 conditions、推薦與下一步觀測，不應手工寫入假推薦或假數據。

## 事故 1：HPA 上限

教師按「啟動商品流量」，會開啟 1 個 load-product Pod，以 12 並行連線送出真實 HTTP 請求，最多 15 分鐘。重按啟動會重新建立流量 Pod，重新開始計時與統計。

先只說「商品服務變慢」。分級提示：

1. 是負載變化，還是服務完全無法使用？有哪些實測指標？
2. HPA 能否取得 Metrics？ScalingActive 是否 True？
3. Desired、Current、Max 的關係是什麼？ScalingLimited 原因是什麼？

解答：`k.cmd -n shop-lab patch hpa product --type=merge --patch-file k8s\hpa-fix.json`。這只放寬上限 2→6，不固定副本數。當流量過低或 CPU 指標未達門檻，副本不增加也可能正確。用 describe / top 找證據，不要把手動 scale 當作 HPA 成功。

## 事故 2：VPA Off

先停止商品負載，再啟動訂單負載。請學生比較 recommendation、實際 CPU、requests、limits 與 updateMode。

提示：「控制器已告訴你建議值，但目前的模式允許它修改 Pod 嗎？」

解答：`k.cmd -n shop-lab patch vpa order --type=merge --patch-file k8s\vpa-fix.json`。由 Off 改為 Recreate，RequestsOnly 限制 VPA 只改 requests；CPU 上限 800m，memory 上限 256Mi，避免推薦無限膨脹。order 有兩副本及 minAvailable=1 的 PDB。

驗證必須包含新的 Pod UID、實際 requests 與 Deployment replicas=2。VPA admission 是改 Pod，不是把 Deployment template 改成推薦值。第一次可能只更新一個 Pod；觀察後續更新，不要求兩個 UID 同時變更。VPA 的安全邊界與保守估計可能使推薦記憶體高於觀察值。

不要說「增加 request 就一定加速」。本實驗的驗收是配置與控制器行為，效能仍須比較相同負載下的延遲和錯誤。

## 事故 3：CPU 排程容量

停止負載，等待 HPA 縮回 2，避免資源快速變動干擾容量估算。教師點「建立容量事故」。工具讀取各節點 allocatable CPU，扣除所有 namespace 非終止 Pod 的 requests（含 init container、sidecar 與 overhead），計算 campaign request 與副本數，再套用到真實排程器。

若同名 campaign 已存在或 reserve worker 已開放，會拒絕重複觸發。先結束活動或 reset。若容量不足以安全建構事故會回報錯誤，不硬寫固定 2500m。

學生應證明 `Insufficient cpu`，也應注意事件同時可能列出 control-plane taint、worker2 unschedulable。解答：確認第二台 Ready 及容量後，`k.cmd uncordon shop-lab-worker2`。

清楚說明：加入的是預建節點的可排程容量，並非真正雲端 CA 新增 VM。

## 結束與回收

「結束購物節」只停止兩個負載 Deployment 並移除 campaign，不替學生執行 HPA/VPA 修復或 drain。

1. 等 HPA 自動縮回 2（教學 stabilizationWindow=60 秒，仍加上採樣與 reconciliation 時間）。
2. 檢查剩餘節點 Requests、PDB 與服務健康。
3. `k.cmd drain shop-lab-worker2 --ignore-daemonsets --delete-emptydir-data --timeout=180s`。
4. 確認 Ready 與購物流程仍成功。drain 只關閉排程/驅逐，不會刪除 kind node 容器。

## CLI 備援與重設

網頁控制台若無法操作，可在 CMD 執行相同事故：

```cmd
node ops.mjs incident product-start
node ops.mjs incident product-stop
node ops.mjs incident order-start
node ops.mjs incident order-stop
node ops.mjs incident capacity
node ops.mjs incident end
```

`reset.cmd` 會移除整個 shop-lab namespace 並重建初始設定。它會中斷目前實驗，請在下一組開始前使用，不要讓一組還在蒐證時重設。

## 評量方式

正確命令只占一部分。建議每個事故各給「合理假設、排除反例、採取變更、驗證恢復」四個面向，要求保留真實輸出。看到學生直接複製修復命令時，追問：「哪個觀察讓你決定改這個設定？如果這個觀察不存在，你還會做嗎？」

## 原始碼來源與授課限制

使用者已確認沒有下載前次對話的 ZIP，本版是依需求重建，沒有聲稱完成舊 ZIP 差異審查。實測與未測項目請以 TEST-REPORT 為準。瀏覽器 UI 端到端點擊若未驗證，課前須補做商品搜尋、購物車數量、移除、送單、事故按鈕、Dashboard 更新與窄視窗顯示。
