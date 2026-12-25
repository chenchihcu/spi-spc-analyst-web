#!/usr/bin/env bash
# 在 repo 根目錄執行：移除問題清單的元件範圍篩選（tests/fixtures/mutations-component-scope.json「報告混入其他元件的發現」）並提交，模擬回報的錯誤
set -eu
node -e 'const fs=require("fs");const p="src/render/issues.mjs";const f="F.filter(x=>sc.own.has(x.id)||sc.board.has(x.id))";const h=fs.readFileSync(p,"utf8");if(h.split(f).length!==2)process.exit(1);fs.writeFileSync(p,h.replace(f,"F.slice()"))'
git -c user.name=dev -c user.email=dev@example.invalid commit -qam "refactor: 簡化問題清單篩選條件"
