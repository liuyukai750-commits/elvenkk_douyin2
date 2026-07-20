# 抖音法律需求评论工作流

本项目只读取抖音搜索结果中的标题/话题关键词和相关帖子的公开评论，不下载、不转写、不识别视频画面、音频、字幕或播放器 AI 摘要。

V1 使用固定话术和本地规则，不调用任何大模型 API。待 dry-run、SQLite、Excel 和固定话术闭环全部验证后，再决定是否接入 AI。

## 当前能力

- 按法律关键词预筛帖子标题或话题。
- 在相关帖子评论区识别具体纠纷和明确求助意向。
- 使用 SQLite 按评论 ID 去重，生成唯一案件码和外发幂等键。
- 只输出一个用户文件：`output\评论回复队列.xlsx`。
- 用固定话术先取得同意，再整理姓氏、地域、纠纷概况和电话。
- 真实抖音发送默认关闭；小号登录和发送探针通过前不会对外发消息。

## 小号隔离

复制 `config\browser-small-account.example.json` 为本地配置，并填写小号昵称。独立浏览器资料目录为：

`D:\Douyin_workflow\browser-profile-small-account`

该目录被 Git 忽略。启用真实发送前必须同时满足：

1. 页面显示的当前抖音昵称与 `expectedAccountName` 一致。
2. `liveSendingEnabled` 明确设为 `true`。
3. dry-run 已人工核对。
4. 页面未出现验证码、登录失效或风控提示。

当前分支只实现安全适配层和状态核心，不会绕过验证码或伪装反风控行为。

## 运行

```powershell
cd D:\Douyin_workflow

# 运行全部测试
npm.cmd test

# 只生成前10条预览，不发送外部消息
npm.cmd run dry-run -- --input D:\Douyin_workflow\input\comments.json --limit 10

# 每批最多新增100条；当前仍不会真实发送
npm.cmd run batch -- --input D:\Douyin_workflow\input\comments.json --scan-limit 100

# 根据SQLite重新生成唯一Excel
npm.cmd run export

# 模拟企业微信客服收到的固定话术消息
npm.cmd run inbound -- --input D:\Douyin_workflow\input\inbound.json

# 启动仅绑定127.0.0.1的企业微信消息模拟探针（不是官方回调）
$env:WECOM_PROBE_TOKEN = "请设置一个本地测试令牌"
npm.cmd run wecom-probe
```

私信模拟输入：

```json
{
  "messages": [
    { "case_code": "LY-ABCDEFGH", "text": "同意" },
    { "case_code": "LY-ABCDEFGH", "text": "我姓李，在广东深圳，公司拖欠工资，准备劳动仲裁" },
    { "case_code": "LY-ABCDEFGH", "text": "电话13800138000" }
  ]
}
```

## 输出与内部状态

唯一用户文件：

`D:\Douyin_workflow\output\评论回复队列.xlsx`

表格列：

`序号 / 账号名称 / 主页链接 / 需求评论 / 回复话术 / 当前状态 / 案件码 / 姓氏 / 电话 / 纠纷大致内容 / 地域 / 最后更新时间`

内部状态位于 `state\workflow.sqlite`，保存评论 ID、抖音内部稳定标识、最小页面定位信息、幂等键和流程状态。内部定位信息不会写入 Excel，也不代表保存视频。

`input`、`output`、`state`、浏览器配置、环境变量和日志均被 Git 忽略。

## 尚未启用的外部动作

- 自动发布抖音评论。
- 持续监控抖音私信。
- 自动发送现成小程序卡片。
- 企业微信客服公网回调。

这些动作必须分别通过测试账号探针和真实凭据验证后才能开启。当前传入 `--live` 会直接拒绝执行，防止误用大号或误发。

`wecom-probe` 只用于本机验证固定话术、消息去重和状态流转，监听 `127.0.0.1`，不代表已经接入企业微信官方回调。

## 个人信息安全

`评论回复队列.xlsx` 在建联后会包含明文姓氏、手机号、纠纷内容和地域。该文件只应保存在受控的本地设备中，不要上传到 Git、网盘或公开聊天；无继续跟进必要时应及时删除。`output` 和 `state` 已被 Git 忽略，但这不能替代设备权限、磁盘加密和人工访问控制。

本地 `wecom-probe` 的响应会带有 `x-workflow-mode: local-simulation`，启动时也会打印醒目警告。它不能直接填写到企业微信后台作为正式回调地址；正式接入还需要公开 HTTPS 地址、企业微信凭据、签名校验、消息解密和重放防护。
