# 排球战术板

## 放上 GitHub Pages
1. 开一个新 repository，把 index.html、app.js、config.js、setup.sql、README.md 上传到根目录。
2. Settings > Pages > Source 选 "Deploy from a branch"，branch 选 main、资料夹 /(root)。

## 接 Supabase（要多台设备共用资料才需要）
1. 建一个 Supabase project（或沿用现有的）。
2. SQL Editor 执行 setup.sql。
3. Authentication > Users > Add user 建教练账号，再执行 setup.sql 最后那句 insert。
4. 把 Project URL 和 anon / publishable key 填进 config.js。

## 注意
- 接了 Supabase 后，任何拿到网址的人都能看到名单和比赛记录，只有教练账号能改。
- 不要把带球员真实姓名的备份文件上传到公开的 repository。
- 第一次接云端时，先在本机版「名单 > 导出备份」，登录后再「导入」。
