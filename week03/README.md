# Week 03｜Pods：在 Kubernetes 中執行容器

> 狀態：**教材整理與可執行範例已準備；實測結果與截圖待補**。課堂參考：Chapter 3 Pods 投影片。

## 一、學習目標
本週要理解 Pod 是 Kubernetes 最小的可部署單位、為什麼一個 Pod 可以放多個 Container、同一 Pod 的 Container 如何透過 `localhost` 互相連線、如何透過 Volume 共享檔案，以及 Pod 與 Container 在生命週期上的差別。

## 二、核心觀念：Pod、Container 和 Node
- **Node** 是 Kubernetes 用來執行工作負載的節點。
- **Pod** 是一個或多個緊密相關的 Container 所組成的部署單位。
- **Container** 是實際執行應用程式的環境。
- 同一個 Pod 的 Container 共享網路命名空間、Pod IP 和 Port 空間，因此兩個 Container 不能同時監聽相同 IP 的同一個 Port。
- 共享檔案必須明確宣告 Volume，並在需要它的 Container 掛載；不代表同 Pod Container 自動共用整個檔案系統。

### 生活化比喻
把 Node 想成一棟大樓、Pod 想成一間房間、Container 想成一起工作的成員。住在同一房間的成員共用房間地址（Pod IP），也可以在安排共同儲物櫃（Volume）後分享檔案。

## 三、實驗 A：兩個 Container 用 localhost 溝通
檔案：[pod-network.yaml](pod-network.yaml)，內有 `nginx`（web）與 `busybox`（client）。client 不需要知道 web 的 Pod IP，只要連 `http://localhost:80`。

```powershell
minikube start --driver=docker
kubectl apply -f .\week03\pod-network.yaml
kubectl wait --for=condition=Ready pod/network-test --timeout=120s
kubectl get pod network-test -o wide
kubectl exec network-test -c client -- wget -qO- http://localhost:80
```

**預期結果**：終端機顯示 Nginx 的 HTML，證明 client 容器可以透過同 Pod 的 localhost 存取 web 容器。這是預期行為，並非本文件已在你的電腦實測的輸出。

### 指令逐項解釋
| 片段 | 說明 |
|---|---|
| `kubectl exec` | 在現有容器內執行指令 |
| `network-test` | 目標 Pod 名稱 |
| `-c client` | 指定這個 Pod 中的 client 容器 |
| `--` | 將 kubectl 參數與容器內指令隔開 |
| `wget -qO-` | 安靜模式抓取 URL，並將回應印到螢幕 |
| `localhost:80` | 同一 Pod 共用網路命名空間中的 80 Port |

可額外執行：
```powershell
kubectl describe pod network-test
kubectl logs network-test -c web
kubectl delete -f .\week03\pod-network.yaml
```

## 四、實驗 B：使用 emptyDir 共用檔案
檔案：[pod-volume.yaml](pod-volume.yaml)。writer 容器每隔幾秒將現在的日期時間寫到共享的 `/shared/time.txt`；reader 容器也掛載同一個 `emptyDir`，所以能讀取這個檔案。

```powershell
kubectl apply -f .\week03\pod-volume.yaml
kubectl wait --for=condition=Ready pod/volume-demo --timeout=120s
kubectl exec volume-demo -c reader -- cat /shared/time.txt
kubectl logs volume-demo -c writer
kubectl delete -f .\week03\pod-volume.yaml
```

**預期結果**：`cat` 能讀出 writer 寫入的時間。因 writer 會持續更新，實際內容會隨時間改變。重要觀察：`emptyDir` 在 Pod 存在期間保留資料，即使單一容器重啟也仍可使用；但 Pod 從節點移除後，該 `emptyDir` 的資料不應被當作持久儲存。

## 五、為什麼 `Running` 不等於服務一定正常？
Pod 處於 Running 時，Container 仍可能沒有準備好接收流量；下一章會學到 liveness/readiness probes。請額外觀察：
```powershell
kubectl get pods
kubectl describe pod network-test
```

## 六、實測紀錄
| 檢查項目 | 預期 | 實際結果 |
|---|---|---|
| Pod 兩個 Container | `2/2` Ready | 待補 |
| client 存取 localhost | Nginx HTML | 待補 |
| writer 寫入檔案 | `/shared/time.txt` 存在 | 待補 |
| reader 讀共享檔案 | 可顯示時間 | 待補 |

請在本資料夾建立 `images/` 上傳真正的終端機截圖，並記錄日期與環境，不要用預期結果充當實驗結果。

## 七、常見問題
- **ImagePullBackOff**：檢查網路連線、Image 名稱與 registry。
- **ContainerCreating**：查看 `kubectl describe pod <名稱>` 底部 Events。
- **client 連不到 Nginx**：確認 web 容器 Ready，查看 `kubectl logs network-test -c web`。
- **找不到檔案**：確認兩個 Container 的 volumeMounts 都指向同一個宣告的 Volume，並確認 writer 已寫入。

## 八、學習反思草稿（請按實際經驗修改）
先前只知道 Docker 可以執行單一容器，但這週開始理解 Pod 才是 Kubernetes 管理應用程式的基本單位。把 Nginx 和 client 放在同一 Pod 後，可以透過 localhost 溝通；使用 emptyDir 也能在兩個容器之間分享檔案。這讓我發現容器分工不一定需要各自建立 Pod，但也要考慮它們是不是需要共用生命週期。下週希望知道：如果 Pod 故障，Kubernetes 怎麼讓它回復？

## 九、自我檢核
- [ ] 說清楚 Node、Pod、Container 各代表什麼。
- [ ] 成功執行 localhost 網路實驗並截圖。
- [ ] 成功執行 emptyDir 檔案共用實驗並截圖。
- [ ] 能解釋 Pod IP 與 localhost 的使用範圍。
- [ ] 完成真實心得與錯誤紀錄。
