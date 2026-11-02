# Week 05｜Services：讓客戶端穩定找到 Pods

> 狀態：依 Chapter 5 講義整理的學習筆記與待驗證實驗，**尚未冒稱實測完成**。

## 1. 學習目標
理解：為什麼 Pod IP 會變、為什麼需要 Service、ClusterIP 如何使用、DNS 如何解析名稱、selector 和 EndpointSlice 如何決定後端、Readiness 如何影響流量，以及 NodePort / LoadBalancer / Ingress 的分工。

## 2. Service 是什麼？
ReplicaSet 能讓多個 Pod 持續存在，但某個 Pod 刪除後，新 Pod 的 IP 可能改變。如果客戶端直接把某一個 Pod IP 寫死，當 Pod 被替換，連線可能失敗。**Service 把一組 Pod 抽象為穩定的服務入口**，讓客戶端透過 Service 名稱或 ClusterIP 連線。

```text
client
  │ http://web-svc:80
  ▼
Service：web-svc（穩定名稱、ClusterIP）
  │ selector app=demo-web
  │ EndpointSlice 記錄可用後端
  ├── demo-web-xxxxx:80
  ├── demo-web-yyyyy:80
  └── demo-web-zzzzz:80
```

### Service YAML 主要欄位
- `metadata.name`：Service 名稱，本例 `web-svc`。
- `spec.selector`：挑選 `app: demo-web` 的 Pod。
- `spec.ports[].port`：Service 提供的 Port，本例 80。
- `spec.ports[].targetPort`：連往 Pod 上的 Port，本例 80。
- `spec.type`：預設 ClusterIP，適合叢集內部通訊。

注意：ClusterIP 是叢集內的虛擬服務 IP，並不是某個實際 Pod 的 IP；普通 Service 的預設流量分配也**不保證每次請求都換 Pod**，還受到連線重用、實作及 sessionAffinity 影響。

## 3. 實驗 A：建立 ReplicaSet 與 Service
沿用 Week 04 的 nginx ReplicaSet（不需更改任何 Image）：

```powershell
minikube start --driver=docker
kubectl apply -f .\week04\replicaset.yaml
kubectl apply -f .\week05\service.yaml
kubectl get rs demo-web
kubectl get pods -l app=demo-web -o wide
kubectl get svc web-svc
kubectl get endpointslice -l kubernetes.io/service-name=web-svc
```

**預期**：ReplicaSet 維持三份 nginx Pod；Service 取得 ClusterIP；EndpointSlice 記錄與 Service 關聯的後端 Pod 位址和就緒狀態。

## 4. 實驗 B：驗證 Service DNS
先建立測試用客戶端：
```powershell
kubectl run dns-client --image=busybox:1.36 --restart=Never --command -- sleep 36000
kubectl wait --for=condition=Ready pod/dns-client --timeout=120s
kubectl exec dns-client -- nslookup web-svc
kubectl exec dns-client -- wget -qO- http://web-svc:80
kubectl exec dns-client -- wget -qO- http://web-svc.default.svc.cluster.local:80
```

**預期**：同一 Namespace 可以直接用 `web-svc`；完整服務名稱通常是 `web-svc.default.svc.cluster.local`（叢集 Domain 可能另有設定）。`wget` 應回傳 Nginx HTML。

### DNS 與環境變數
課堂另介紹透過 `WEB_SVC_SERVICE_HOST` 類型的環境變數尋找 Service。此變數是否存在會受到 Pod 建立先後和 service link 設定影響；**實務優先使用 DNS 名稱**，避免硬編碼動態 IP。

## 5. 實驗 C：查看 EndpointSlice 並驗證自動更新
```powershell
kubectl get pods -l app=demo-web -o wide
kubectl get endpointslice -l kubernetes.io/service-name=web-svc -o yaml
```

接著刪除其中一個 ReplicaSet 管理的 Pod：
```powershell
kubectl delete pod <請換成真正的Pod名稱>
kubectl get pods -l app=demo-web -o wide
kubectl get endpointslice -l kubernetes.io/service-name=web-svc -o yaml
kubectl exec dns-client -- wget -qO- http://web-svc:80
```

**要回答的問題**：
1. 新的 Pod 名稱及 IP 是否改變？
2. Service 的 ClusterIP 是否保持不變？
3. EndpointSlice 記錄的後端地址是否更新？
4. 客戶端是否仍能使用相同 DNS 名稱存取服務？

## 6. 實驗 D：NodePort 對外連線
檔案：[nodeport.yaml](nodeport.yaml)。

```powershell
kubectl apply -f .\week05\nodeport.yaml
kubectl get svc web-nodeport
minikube service web-nodeport --url
```

在另一個 PowerShell 視窗，將上一步印出的網址代入：
```powershell
curl.exe <請換成實際輸出的URL>
```

**預期**：得到 Nginx HTML。NodePort 在節點上提供對應 Port，但能否從 Windows 主機直接連線，仍取決於 minikube driver 和網路環境。請用 `minikube service ... --url` 的實際網址測試，不要照抄講義上的範例 IP。

## 7. 延伸：Readiness、Session Affinity、Ingress
### Readiness vs. Liveness
| 探針 | 問題 | 失敗處理 |
|---|---|---|
| Readiness | 現在可否處理請求？ | 通常不再列為可用服務後端；不單獨造成容器重啟 |
| Liveness | 容器是否陷入需要重啟的狀態？ | 連續失敗達門檻後，kubelet 依重啟策略處理 |

### Session Affinity
`sessionAffinity: ClientIP` 可使同一來源 IP 的連線在設定期限內偏向固定後端。這並不是使用者登入層級的 Session，也不保證 Pod 故障時仍維持原分配。

### Service 進階類型
- **ClusterIP**：叢集內部的穩定入口。
- **NodePort**：開放節點上的 Port。
- **LoadBalancer**：依雲端／環境的負載平衡器實作取得外部入口；本機不一定自動擁有外部 IP。
- **Ingress**：依 HTTP Host 與 Path 將流量導到不同的 Service，需安裝並設定 Ingress Controller 才會生效。

## 8. Service 連不上時的排錯順序
1. `kubectl get svc web-svc`：Service 是否存在，Port 是否正確？
2. `kubectl get pods -l app=demo-web --show-labels`：Pod labels 是否符合 selector？
3. `kubectl get endpointslice -l kubernetes.io/service-name=web-svc -o yaml`：後端地址與 ready 狀況？
4. `kubectl exec dns-client -- nslookup web-svc`：是否是 DNS 名稱解析問題？
5. `kubectl logs <pod>`、`kubectl describe pod <pod>`：應用程式本身是否正常？
6. 在 Pod 內直接測試後端 Pod IP 與 Port，區分應用程式問題和 Service 網路問題。

## 9. 實驗成果紀錄
| 驗證 | 預期 | 實際結果 |
|---|---|---|
| Service 建立 | web-svc 有 ClusterIP | 待補 |
| DNS 查詢 | web-svc 解析成功 | 待補 |
| wget 測試 | 回傳 Nginx HTML | 待補 |
| 刪除後端 Pod | ReplicaSet 重建，EndpointSlice 更新 | 待補 |
| NodePort | 可從實際提供的 URL 存取 | 待補 |

截圖建議：`get svc`、`nslookup`、`wget`、`get endpointslice`、`minikube service --url`。請在取得真實結果後上傳到 `week05/images/`。

## 10. 本週心得草稿（請依真實測試改寫）
前面學到 ReplicaSet 可以維持 Pod 數量，但 Pod 刪除重建後，IP 不一定相同，因此單靠 Pod IP 無法提供穩定的存取方式。這週認識 Service 後，才理解為什麼需要固定的服務名稱與入口。透過 selector 與 EndpointSlice，Kubernetes 能管理後端 Pod 的位置，客戶端不必自己追蹤每一個 Pod。下一步想進一步了解多個不同服務如何透過 Ingress 使用同一個入口。

## 11. 實驗後清理
```powershell
kubectl delete pod dns-client
kubectl delete -f .\week05\nodeport.yaml
kubectl delete -f .\week05\service.yaml
kubectl delete -f .\week04\replicaset.yaml
```

## 12. 自我檢核
- [ ] 能說明 Pod IP 和 ClusterIP 的差別。
- [ ] 能解釋 selector、EndpointSlice 與 DNS 的角色。
- [ ] 已透過實測驗證 nginx 可用 Service 名稱存取。
- [ ] 已觀察 Pod 重建後，Service 名稱保持穩定。
- [ ] 能區分 ClusterIP、NodePort、LoadBalancer、Ingress。
- [ ] 已附上實際執行日期、結果截圖與心得。
