#!/usr/bin/env bash
# 只給 GitHub Actions 用：提交草稿和狀態。遇到別人剛推送就先接上再推，不強制覆蓋。
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = "true" ] || { echo "只能在 GitHub Actions 執行"; exit 1; }
for d in data/drafts data/status data/unverified; do
  if [ -e "$d" ] || [ -n "$(git ls-files -- "$d")" ]; then git add -A -- "$d"; fi
done
if git diff --cached --quiet; then echo "沒有變動"; exit 0; fi
git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" commit -q -m "${1:-自動收集：更新草稿和抓取狀態}"
for i in 1 2 3; do
  if git push -q origin HEAD:main; then echo "已提交"; exit 0; fi
  git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" pull -q --rebase origin main
done
echo "推送三次都沒有成功"; exit 1
