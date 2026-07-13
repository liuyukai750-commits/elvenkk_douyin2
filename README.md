# 抖音法律线索工作流

这是一个只在本机运行的普通抖音账号辅助工具。它处理已经合法导出的公开评论：筛选潜在线索、生成评论回复草稿、整理主动私信中的姓名和电话，并导出 CSV/XLSX。

不包含自动登录、绕过验证码、自动批量发布评论或自动发送私信。普通账号在网页端完成评论回复和私信操作，工具只提供队列与本地数据整理。

## 快速验证

```powershell
cd D:\Douyin_workflow
npm.cmd run sample
npm.cmd test
```

样例输出在 `output\YYYYMMDD\`：`法律线索.json`、`法律线索.csv`、`法律线索.xlsx`。

## 运行流程

```powershell
# 1. 导入已导出的公开评论 JSON
npm.cmd run from-file -- --input D:\Douyin_workflow\input\comments.json

# 2. 生成待人工发布的评论回复队列
npm.cmd run reply-queue -- --output-dir D:\Douyin_workflow\output\YYYYMMDD

# 3. 用户主动私信后，导入手动导出的消息文本并回填信息
npm.cmd run inbound -- --input D:\Douyin_workflow\input\inbound.json --output-dir D:\Douyin_workflow\output\YYYYMMDD
```

评论输入字段支持：`account_id`、`account_name`、`profile_url`、`comment`、`video_title`、`video_url`、`is_reply`、`video_author_id`。回复输入字段支持：`account_id`、`account_name`、`text`。

电话、姓/称呼、私信正文只写入本地 `output`，该目录被 Git 忽略。
