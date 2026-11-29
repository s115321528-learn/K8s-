# 學生手冊 · 你是購物節維運工程師

你的工作不是改網站程式，而是確認服務是否正常，提出原因假設，用證據選擇維運手段，再驗證結果。每次事故先寫下「我認為問題在哪一層」；不要看到 Pending 就直接擴展節點。

## 0. 工作桌面

依 README 完成 setup / start。開啟三個視窗：購物網站、維運中心、CMD。所有 CMD 指令在 `week15` 執行。`k.cmd` 固定連到 `kind-shop-lab`，不影響其他叢集。

先實際操作：搜尋「鍵盤」→ 加入購物車 → 修改數量 → 模擬送單。記下訂單金額、回應時間、Pod 名稱。這不是正式購物，不會付款。

```cmd
k.cmd -n shop-lab get pods -o wide
k.cmd -n shop-lab get hpa,vpa
k.cmd -n shop-lab top pods
k.cmd get nodes
```

基準：product 2、order 2、gateway 1，HPA min/max 2/2，VPA Off，worker2 SchedulingDisabled。Metrics 剛啟動時可能尚無資料，不能把「沒有資料」當成 CPU 為零。

## 1. 商品頁變慢

教師啟動商品流量。先回答：如果 CPU utilization 高於目標，但副本沒有持續增加，你至少能提出哪兩種原因？請使用觀察資料排除一種。

```cmd
k.cmd -n shop-lab get hpa product
k.cmd -n shop-lab describe hpa product
k.cmd -n shop-lab top pods -l app=product
k.cmd -n shop-lab get deployment product
```

請記錄 CPU 使用率、目標、min/max、ScalingActive、ScalingLimited 及事件。確認你的證據支持「上限限制」後，使用提供的修正檔：

```cmd
type k8s\hpa-fix.json
k.cmd -n shop-lab patch hpa product --type=merge --patch-file k8s\hpa-fix.json
k.cmd -n shop-lab get hpa product -w
```

按 Ctrl+C 只停止 watch。另開 CMD 觀察 Pod 與 top。不要用 `scale deployment product` 代替 HPA 的決策。

**驗收**：上限變成 6，負載持續時由 HPA 自動增加至超過 2 個副本；記錄實際值與時間，不能把 max=6 當作一定會有 6 個 Ready Pod。回到購物頁重新載入商品，比較延遲與成功率；單次回應較快不等於已證明整體效能改善。

## 2. 訂單資源配置不匹配

教師停止商品流量、啟動訂單流量。先提出假設：Requests、Limits、實際使用量各代表什麼？VPA 有推薦但 Pod 沒改變，可能是哪個設定？

```cmd
k.cmd -n shop-lab get vpa order -o yaml
k.cmd -n shop-lab describe vpa order
k.cmd -n shop-lab top pods -l app=order
k.cmd -n shop-lab get pods -l app=order -o custom-columns=NAME:.metadata.name,UID:.metadata.uid,CPU:.spec.containers[0].resources.requests.cpu,MEMORY:.spec.containers[0].resources.requests.memory
```

等待真實 Recommendation，截取目前 Pod UID 與 Requests。若還沒有推薦，先檢查 Metrics Server，不要填入投影片的範例數字。

```cmd
type k8s\vpa-fix.json
k.cmd -n shop-lab patch vpa order --type=merge --patch-file k8s\vpa-fix.json
k.cmd -n shop-lab get pods -l app=order -w
```

再次列出 UID/Requests。觀察是否出現替代 Pod、資源是否改變，且 Deployment 副本仍是 2。VPA 可能逐一更新，兩個 Pod 不一定同時完成。

**驗收**：證明至少一個 Pod 由控制器自動重建且新 Requests 與原始 100m / 64Mi 不同。記錄推薦值、實際值與差異原因。不要手動刪 Pod 後宣稱是 updater 自動驅逐。提高 CPU request 不一定縮短回應時間；Limits、CPU 競爭與程式工作量仍會影響結果。

## 3. 活動批次一直 Pending

教師建立容量事故。你能先提出 CPU、不相容 node selector、taint、image pull 與 PVC 等不同假設嗎？哪個證據能區分它們？

```cmd
k.cmd -n shop-lab get pods -o wide
k.cmd -n shop-lab get events --field-selector reason=FailedScheduling --sort-by=.lastTimestamp
k.cmd -n shop-lab describe pods -l app=campaign
k.cmd describe node shop-lab-worker
k.cmd describe node shop-lab-worker2
```

請從事件找到實際原因。確認第一台 Worker 的 CPU Requests 不足、第二台有足夠容量且 Ready 後：

```cmd
k.cmd uncordon shop-lab-worker2
k.cmd -n shop-lab rollout status deployment/campaign --timeout=180s
k.cmd -n shop-lab get pods -l app=campaign -o wide
```

**驗收**：原本 Pending 的活動 Pod 成為 Running，至少一個排到 worker2。請用自己的話解釋為什麼 HPA 增加 Pod 數量，無法解決所有節點的 Requests 容量不足。

這是 **CA 容量模擬**：第二個 Worker 本來就存在，沒有雲端節點群組或真正 CA。真實的是 Kubernetes 排程失敗與恢復。

## 4. 最後任務：購物節結束

教師停止負載並移除活動批次。公司要求你在保留正常服務的前提下回收容量。請先寫出順序及你會檢查的條件，再參考下列工具：

```cmd
k.cmd -n shop-lab get hpa product -w
k.cmd -n shop-lab get pods -o wide
k.cmd describe node shop-lab-worker
k.cmd -n shop-lab get pdb
k.cmd drain shop-lab-worker2 --ignore-daemonsets --delete-emptydir-data --timeout=180s
```

drain 會先 cordon 並驅逐可驅逐工作負載，尊重 PDB；`--delete-emptydir-data` 只適用於本教材的可丟棄實驗 Pod。不要對其他叢集照抄這個操作。若剩餘節點不足或 PDB 擋住，先找原因，不要直接加 `--force` 或關閉 eviction 保護。

**最終驗收 7 項**：

1. 商品能搜尋、加入購物車、變更數量。
2. 真實 HTTP 模擬送單成功，金額正確。
3. HPA 曾在負載下自動增加副本，有前後證據。
4. VPA 有真實推薦，且自動重建的 Pod Requests 有變化。
5. 有 Pending 的 `Insufficient cpu` 證據與恢復排程的證據。
6. 活動結束後 HPA 縮回 2，worker2 SchedulingDisabled，核心服務仍 Ready。
7. 用自己的話說明 HPA、VPA、CA 各自改變什麼，以及這次哪部分是模擬。

## 繳交紀錄

每個事件保存：時間、症狀、第一個假設、反例/排除證據、執行的命令、變更前後輸出、服務驗證結果。若未成功也要保留實際錯誤，不用預期輸出取代實測。

最後請回答：「如果再發生同樣的症狀，但原因不同，我的診斷流程是否仍能找到它？」
