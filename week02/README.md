# Week 02｜Dockerfile、Docker Image 與 Kubernetes 初體驗

> 文件性質：**學習教學＋待實作檢核表**。請親自執行，補入真實輸出、截圖和心得，再標記完成。  
> 教材對應：課堂 Dockerfile、Flask、Docker Hub、minikube、kubectl、Pod、Service、kind 講義。

## 1. 本週目標
學完後應該能回答：
- Docker Image 與 Container 有什麼不同？
- Dockerfile 用什麼方式製作自己的 Image？
- 為什麼 Flask 必須監聽 `0.0.0.0` 才方便讓容器外部連線？
- Docker `-p 53500:5000` 為什麼左右是不同的 Port？
- Kubernetes 的 Pod 與 Docker Container 又有什麼差別？
- `kubectl` 為何需要連到 Kubernetes cluster？

## 2. 觀念解說
### 2.1 Dockerfile、Image、Container
- **Dockerfile**：建置 Image 的步驟配方，例如使用 Python、安裝套件、複製程式、設定啟動指令。
- **Image**：由 Dockerfile 建置出的應用程式封裝，通常含程式與相依環境。
- **Container**：由 Image 啟動的執行個體；同一個 Image 可以啟動多個 Container。
- **Port Mapping**：讓主機的某個 Port 對應容器內程式所監聽的 Port。

以本週為例：
```text
瀏覽器／curl.exe → Windows 127.0.0.1:53500
                → Docker 映射
                → Container :5000
                → Flask "/" 回傳 You've hit <hostname>
```

### 2.2 Kubernetes 的必要性
Docker 可以啟動容器；Kubernetes 則負責在叢集內安排和管理以 Pod 為單位的工作負載。`kubectl` 是操作 Kubernetes API 的 CLI，`minikube` 能在本機建立練習叢集。課堂也介紹 `kind`（Kubernetes in Docker），兩者都是本地練習方式，但不是同一個叢集。

## 3. 環境前置檢查（Windows PowerShell）
Docker Desktop 必須先啟動。

```powershell
docker version
docker info
kubectl version --client
minikube version
kubectl config current-context
```

將實際版本記錄在這裡：
- Windows 版本：待填
- Docker 版本：待填
- kubectl 版本：待填
- minikube 版本：待填
- 實作日期：待填

## 4. 實作 A：建立 Docker Image
本資料夾包含 `index.py`、`requirements.txt` 和 `Dockerfile`。為了可重現性，這份延伸範例使用 `python:3.12-slim`；課堂教材以 `python:3` 做示範。

在儲存庫根目錄執行：

```powershell
cd .\week02
docker build -t k8s-flask:v1 .
docker images k8s-flask
docker run --rm --name week02-flask -p 53500:5000 k8s-flask:v1
```

開啟**第二個** PowerShell 視窗，測試：

```powershell
curl.exe http://127.0.0.1:53500/
```

**預期結果**：出現 `You've hit ...`，其中 `...` 是容器內可見的 hostname；其實際文字依環境而異。

**必須觀察**：
1. `docker build` 會依 Dockerfile 的步驟建立 Image。
2. `docker images` 能列出剛才命名為 `k8s-flask:v1` 的 Image。
3. 前景 `docker run` 會持續執行 Flask，直到中止；**它不是背景模式**。
4. 外部存取的是 `53500`，Flask 實際監聽的是容器內 `5000`。

停止方式：回到執行 Flask 的終端機按 `Ctrl+C`。

### 4.1 指令拆解
| 指令部分 | 意義 |
|---|---|
| `docker build` | 根據 Dockerfile 建置 Image |
| `-t k8s-flask:v1` | 指定 Image 名稱與版本標籤 |
| `.` | 將目前資料夾作為 build context |
| `docker run` | 用 Image 啟動 Container |
| `--rm` | Container 停止後自動刪除 Container，不會刪除 Image |
| `-p 53500:5000` | 主機 Port 53500 → 容器 Port 5000 |
| `curl.exe` | 在 Windows PowerShell 明確執行 curl 程式 |

## 5. 實作 B：Minikube 建立 Pod
先確定 Docker Desktop 正常執行。**使用本機 Image 時，必須將 Image 載入 minikube**；否則 Pod 可能遇到 `ImagePullBackOff`。

```powershell
minikube start --driver=docker
kubectl config current-context
kubectl get nodes
minikube image load k8s-flask:v1
kubectl run week02-flask --image=k8s-flask:v1 --image-pull-policy=Never --port=5000
kubectl wait --for=condition=Ready pod/week02-flask --timeout=120s
kubectl get pods -o wide
```

**預期結果**：能看到一個 `week02-flask` Pod，狀態顯示為 Ready / Running（實際建立時間與 Pod IP 由環境決定）。

使用另一個終端機執行：

```powershell
kubectl port-forward pod/week02-flask 53511:5000
```

再開一個視窗：
```powershell
curl.exe http://127.0.0.1:53511/
```

**觀察**：這次請求進入的是 Kubernetes Pod，而不是先前由 `docker run` 啟動的容器。

結束後：
```powershell
kubectl logs week02-flask
kubectl describe pod week02-flask
kubectl delete pod week02-flask
```

如需關閉本機叢集：
```powershell
minikube stop
```

## 6. 實作結果紀錄（請在操作後填入）
| 驗證項目 | 預期 | 實際結果 | 證據 |
|---|---|---|---|
| `docker build` | 完成建置 | 待測 | 待截圖 |
| `docker images` | 列出 k8s-flask:v1 | 待測 | 待截圖 |
| Docker curl | 回應 hostname | 待測 | 待截圖 |
| `kubectl get nodes` | 節點 Ready | 待測 | 待截圖 |
| `kubectl get pods` | week02-flask Ready | 待測 | 待截圖 |
| port-forward curl | 回應 hostname | 待測 | 待截圖 |

建議把圖片放在 `week02/images/`，並在此補上 Markdown 圖片，例如：`![Docker build 結果](images/docker-build.png)`。

## 7. 常見問題
### Q1. `docker version` 無法連接 Daemon？
檢查 Docker Desktop 是否啟動、是否切到 Linux Containers，並執行 `docker info`。如果 Windows pipe `dockerDesktopLinuxEngine` 不存在，應先處理 Docker Engine，而不是重裝 kubectl。

### Q2. Pod 顯示 `ImagePullBackOff`？
檢查 Image 名稱和版本一致，並用 `minikube image load k8s-flask:v1` 載入；本例將 imagePullPolicy 設為 Never 以使用本地 Image。

### Q3. curl 無法連線？
分別檢查 Flask 是否在執行、容器內 Port 5000、主機映射 Port 53500、port-forward 是否仍在執行。

## 8. 本週心得（示範草稿，請依實際經驗改寫）
這週除了認識 Docker 指令，也開始理解如何將自己寫的 Flask 程式包裝成 Image。比起直接執行 Python，Dockerfile 把安裝與啟動流程寫成固定步驟，讓應用程式更容易重現。接著透過 Minikube，看到 Kubernetes 是用 Pod 管理容器，而 kubectl 可以查看執行狀態與日誌。接下來想更進一步了解 Pod 內如果有兩個 Container，它們如何交換資料。

## 9. 自我檢核
- [ ] 能獨立講出 Dockerfile、Image、Container 的不同。
- [ ] 能不看講義完成 Docker build、run 和 curl。
- [ ] 能辨別主機 Port 與容器 Port。
- [ ] 能啟動 Minikube 並確認 Node Ready。
- [ ] 能使用 kubectl 建立、查看、刪除 Pod。
- [ ] 已貼上自己實際測試的輸出、截圖與日期。
