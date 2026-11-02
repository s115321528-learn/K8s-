# Week 04｜Replication and Other Controllers：讓 Kubernetes 維持應用程式正常執行

> 狀態：教材與實作範例整理完成，**尚待在你的環境驗證**。依據課堂 Chapter 4 講義（Bare Pods、Liveness Probe、ReplicaSet、DaemonSet、Job、CronJob）。

## 一、學習目標
這一週的核心問題是「Kubernetes 怎麼知道程式是否健康，又如何在故障後恢復？」要清楚區分容器層級重啟與 Pod 層級重建。

## 二、重要觀念
| 機制 | 目的 | 異常時的行為 |
|---|---|---|
| Bare Pod | 直接建立工作負載 | 刪除 Pod 後不會由控制器重建 |
| Liveness Probe | 檢查容器是否健康 | 探針連續失敗達門檻後，kubelet 重啟容器（依 restartPolicy） |
| Readiness Probe | 判斷是否準備接收流量 | 失敗會使 Pod 不被當作可用後端，**不因 readiness 失敗而重啟** |
| ReplicaSet | 維持符合 selector 的 Pod 副本數 | Pod 不足就補建新 Pod |
| DaemonSet | 在符合條件的節點上部署 Pod | 常用於每個 Node 的日誌／監控代理 |
| Job | 執行有結束狀態的任務 | 達成指定成功次數後完成 |
| CronJob | 按排程建立 Job | 定時執行一次性工作 |

### 兩種故障處理的差別
```text
Container 還活著但應用無法正常回應
→ Liveness Probe 失敗
→ kubelet 重啟該 Container
→ Pod 名稱通常不變，RESTARTS 增加

有 ReplicaSet 管理的整個 Pod 被刪除
→ ReplicaSet 發現副本數不足
→ 建立新的 Pod
→ 新 Pod 名稱通常不同
```

## 三、實驗 A：Bare Pod 沒有自動重建
```powershell
minikube start --driver=docker
kubectl run bare-pod --image=nginx:1.27-alpine
kubectl get pod bare-pod
kubectl delete pod bare-pod
kubectl get pods
```

預期：刪除後，裸 Pod 不會被自動補回。注意：這與「裸 Pod 裡的容器行程停止時，kubelet 可能依 restartPolicy 重啟容器」是不同層次。

## 四、實驗 B：HTTP Liveness Probe
檔案：[liveness-pod.yaml](liveness-pod.yaml)。

```powershell
kubectl apply -f .\week04\liveness-pod.yaml
kubectl wait --for=condition=Ready pod/http-demo --timeout=120s
kubectl get pod http-demo
kubectl exec http-demo -- rm /usr/share/nginx/html/health.html
kubectl get pods -w
```

預期：刪除 `health.html` 後健康檢查失敗；連續失敗達門檻後，容器被重啟，`RESTARTS` 增加。觀察完用 `Ctrl+C` 停止 watch，再執行：

```powershell
kubectl describe pod http-demo
kubectl logs http-demo --previous
kubectl delete pod http-demo
```

**重要：** `--previous` 會顯示前一個已終止容器的日誌（若保留），日誌不一定會明確包含「探針失敗」，應以 `kubectl describe pod` 的 Events 佐證。

### Liveness 的三種形式
1. HTTP Get：對指定 path:port 發送 HTTP 請求。
2. TCP Socket：測試可否建立 TCP 連線；連得上不代表程式所有功能正常。
3. Exec：在容器中執行指令，退出碼 0 為成功，其餘為失敗。

## 五、實驗 C：ReplicaSet 自我修復與擴縮
檔案：[replicaset.yaml](replicaset.yaml)，設定 `replicas: 3`，匹配 `app: demo-web`。

```powershell
kubectl apply -f .\week04\replicaset.yaml
kubectl get rs
kubectl get pods -l app=demo-web -o wide
kubectl get pods -l app=demo-web -w
```

另開終端機找到其中一個 Pod 名稱，然後：
```powershell
kubectl delete pod <請換成實際Pod名稱>
kubectl get pods -l app=demo-web
kubectl scale rs demo-web --replicas=5
kubectl get rs demo-web
kubectl get pods -l app=demo-web
```

預期：刪掉一個 Pod 後，ReplicaSet 建立替代 Pod；擴充到五個副本後，`DESIRED` 顯示 5，等待所有副本就緒，`READY` 才會到 5。

### ReplicaSet YAML 的三個最重要欄位
- `replicas`：希望保持的 Pod 數量。
- `selector.matchLabels`：用 Pod label 判斷哪些 Pod 由它管理。
- `template`：當需要建立新 Pod 時，使用的規格。

**常見陷阱**：如果 template 的 Pod label 不符合 selector，就無法正確建立 ReplicaSet。

結束後：
```powershell
kubectl delete -f .\week04\replicaset.yaml
```

## 六、延伸：DaemonSet、Job、CronJob
這三種 Controllers 的用途不同：
- **DaemonSet**：例如讓日誌採集程式在每個符合條件的節點上各執行一份（並不保證每個 Node 無條件都有一份）。
- **Job**：例如執行匯入資料、報表批次運算；完成後可停止。
- **CronJob**：例如每天晚上建立一個備份 Job，使用 Cron 排程。

示範建立 Job（這是延伸練習）：
```powershell
kubectl create job demo-job --image=busybox:1.36 -- sh -c "echo hello; sleep 2; echo done"
kubectl get jobs
kubectl logs job/demo-job
kubectl delete job demo-job
```

## 七、問題排除
- `CrashLoopBackOff`：可能是程式反覆退出或健康檢查失敗；使用 `describe`、`logs --previous` 進一步診斷。
- `Pending`：先查看 Events；可能是資源或排程條件不滿足。
- Pod 沒有自動補回：確認它由 ReplicaSet 管理，使用 `kubectl get pod -o yaml` 查看 ownerReferences。
- 刪除單一 Pod 後又出現：要確認管理者是否是 ReplicaSet / Deployment，而不是直接把它當作命令失效。

## 八、需要補充的實測證據
| 實驗 | 觀察重點 | 實測／截圖 |
|---|---|---|
| Bare Pod 刪除 | 不被重建 | 待補 |
| Liveness | 同一 Pod 的 RESTARTS 增加 | 待補 |
| ReplicaSet | 3 個 Pod 中刪 1 補 1 | 待補 |
| 擴縮 | replicas 3 → 5 | 待補 |
| Job | Completed | 待補 |

## 九、本週心得草稿（請依實測改寫）
我原本以為只要 Docker 容器停止，Kubernetes 就會重新建立一個 Pod。但這週學到 Kubernetes 其實有不同層級的管理機制：Liveness Probe 讓 kubelet 判斷容器是否需要重啟；ReplicaSet 則會持續確認指定數量的 Pod 是否存在。從這兩種機制的差異，我比較能理解 Kubernetes 的自動修復不是單一功能，而是多個控制機制一起完成。

## 十、自我檢核
- [ ] 能解釋 Bare Pod 與 ReplicaSet 的差異。
- [ ] 能說明 Liveness、Readiness 的不同。
- [ ] 能用自己實測的 `RESTARTS` 證明容器重啟。
- [ ] 能用 Pod 名稱變化證明 ReplicaSet 建立替代 Pod。
- [ ] 能解釋 DaemonSet、Job、CronJob 的適用情境。
