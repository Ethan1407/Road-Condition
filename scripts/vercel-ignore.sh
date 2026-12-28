#!/usr/bin/env bash
# Vercel 建置前執行：結束碼 0 是略過、1 是照常建置。只有草稿、抓取狀態、文件變動時不重新部署。
# 和上次成功部署的版本比，不和前一個 commit 比，才不會漏掉中間的變動。查不到就照常建置。
base="${VERCEL_GIT_PREVIOUS_SHA:-}"
[ -n "$base" ] || exit 1
git cat-file -e "$base^{commit}" 2>/dev/null || git fetch -q --depth=200 origin "${VERCEL_GIT_COMMIT_REF:-main}" 2>/dev/null
git diff --quiet "$base" HEAD -- . ':(exclude)data/drafts' ':(exclude)data/status' ':(exclude)docs' ':(exclude)*.md' || exit 1
exit 0
