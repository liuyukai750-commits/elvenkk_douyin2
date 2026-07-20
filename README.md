# 抖音法律线索工作流

这是一个只在本机运行的普通抖音账号辅助工具。它先按帖子标题或主题判断是否涉及法律纠纷，再只处理相关帖子中已经合法导出的公开评论：筛选强意向线索、生成评论回复草稿、整理主动私信中的姓氏和电话，并导出 CSV/XLSX。

不包含自动登录、绕过验证码、自动批量发布评论或自动发送私信。普通账号在网页端完成评论回复和私信操作，工具只提供队列与本地数据整理。

## 快速验证

```powershell
cd D:\Douyin_workflow
npm.cmd run sample
npm.cmd test
```

样例输出在 `output\YYYYMMDD\`：`法律线索.json`、`法律线索.csv`、`法律线索.xlsx`。CSV/XLSX 固定为四列：`账号ID / 姓氏 / 纠纷大致内容 / 电话号码`。

## 筛选顺序

1. 轮换搜索婚姻、劳动、债务、合同、交通、房产、继承和法律援助等关键词，每个关键词最多抽取少量帖子，避免样本集中。
2. 只读取帖子标题或主题，不读取视频正文；优先选择含“怎么办、如何处理、赔偿、起诉、仲裁”等实际问题的标题，排除直播切片、剧情演绎和纯营销内容。
3. 标题命中法律、纠纷、律师、诉讼或具体纠纷关键词后，才进入该帖评论区。
4. 评论必须同时包含具体纠纷和明确求助/处理需求，普通围观、点赞、同行和泛泛讨论不进入线索表。
5. 生成固定模板回复，交由人工发布，引导用户主动私聊建联。
6. 初始表中 `姓氏`、`电话号码` 留空；私聊取得信息后，按 `账号ID` 回填。

## 运行流程

```powershell
# 1. 导入带帖子标题的公开评论 JSON，先做标题预筛和强意向筛选
npm.cmd run from-file -- --input D:\Douyin_workflow\input\comments.json

# 2. 生成待人工发布的评论回复队列
npm.cmd run reply-queue -- --output-dir D:\Douyin_workflow\output\YYYYMMDD

# 3. 用户主动私信后，导入手动导出的消息文本，按账号 ID 回填姓氏、纠纷概况和电话
npm.cmd run inbound -- --input D:\Douyin_workflow\input\inbound.json --output-dir D:\Douyin_workflow\output\YYYYMMDD
```

评论输入字段支持：`account_id`、`account_name`、`profile_url`、`comment`、`video_title`、`video_url`、`is_reply`、`video_author_id`。回复输入字段支持：`account_id`、`account_name`、`text`。

原始评论写入本地 `input`，电话号码、姓氏、私信正文写入本地 `output`；两个目录均被 Git 忽略。
