@echo off
kubectl --kubeconfig "%~dp0.runtime\kubeconfig" --context kind-shop-lab %*
