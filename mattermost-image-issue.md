# Mattermost 图片发送问题报告

## 问题描述

OpenClaw 的 `read` 工具在读取图片文件后，无法通过 Mattermost 成功发送图片给用户。

## 环境信息

- **OpenClaw 版本**: 源码启动（非标准安装）
- **运行环境**: hserver5 (Ubuntu, Linux 5.15.0-171-generic)
- **Node 版本**: v24.14.0
- **渠道**: Mattermost
- **会话类型**: Direct Message (user:6bpnfhfuntnxtmwzc3re6dmi7c)

## 复现步骤

1. 用户请求发送图片：`/home/lyle/clawd/cyber_wangzai.png`
2. Agent 使用 `read` 工具读取图片文件
3. `read` 工具返回：`MEDIA:/home/lyle/.openclaw/media/outbound/cyber_wangzai---1dfcc6c2-049d-4b2e-9ec2-cd9e63b6da5b.png`
4. 用户端未收到图片

## 技术分析

### 1. 媒体文件准备成功

图片已成功复制到 outbound 目录：

```bash
$ ls -lh /home/lyle/.openclaw/media/outbound/
-rw-r--r-- 1 lyle lyle 11K Mar  5 17:39 cyber_wangzai---1dfcc6c2-049d-4b2e-9ec2-cd9e63b6da5b.png
```

### 2. Mattermost 插件支持图片上传

代码审查确认 Mattermost 插件具备图片上传功能：

**文件**: `/home/lyle/openclaw/extensions/mattermost/src/mattermost/send.ts`

- 实现了 `uploadMattermostFile` 函数
- 调用 Mattermost API `/api/v4/files` 上传文件
- 上传成功后将 file_id 附加到消息

**文件**: `/home/lyle/openclaw/extensions/mattermost/src/mattermost/reply-delivery.ts`

- `deliverMattermostReplyPayload` 正确提取 `payload.mediaUrl`
- 传递给 `sendMessage` 函数

### 3. 发现权限问题

检查 delivery-queue 发现失败的消息：

**失败消息 1**: `c8e05019-e1e3-49e6-a3a9-e3d9e0354820.json`

```json
{
  "to": "channel:6bpnfhfuntnxtmwzc3re6dmi7c",
  "retryCount": 5,
  "lastError": "Mattermost API 403 Forbidden: You do not have the appropriate permissions."
}
```

**失败消息 2**: `6007a59b-4c9c-4304-86a6-1377a29c74ff.json`

```json
{
  "to": "channel:6bpnfhfuntnxtmwzc3re6dmi7c",
  "retryCount": 5,
  "lastError": "Mattermost API 403 Forbidden: You do not have the appropriate permissions."
}
```

## 问题根源推测

### 可能原因 1: Bot 缺少文件上传权限

Mattermost bot token 可能没有 `upload_file` 权限，导致调用 `/api/v4/files` 时被拒绝。

### 可能原因 2: 频道权限问题

失败的消息目标都是 `channel:` 而非 `user:`，说明 bot 在频道中权限不足。但这不能解释为什么 Direct Message 也收不到图片。

### 可能原因 3: 媒体 URL 未正确传递

`read` 工具返回的 `MEDIA:` 路径可能没有被正确解析到 `ReplyPayload.mediaUrl` 字段，导致上传逻辑未被触发。

## 预期行为

1. Agent 使用 `read` 工具读取图片
2. OpenClaw 将图片复制到 outbound 目录
3. Mattermost 插件调用 `/api/v4/files` 上传文件
4. 上传成功后，将 file_id 附加到消息
5. 用户在 Mattermost 中看到图片

## 实际行为

1. ✅ 图片成功复制到 outbound 目录
2. ❌ 用户未收到图片
3. ❌ 部分消息因 403 错误进入 failed 队列

## 需要的信息

1. **Mattermost bot token 的权限范围**
   - 是否包含文件上传权限？
   - 是否有 API 调用日志可以查看？

2. **OpenClaw 的调试日志**
   - 当前日志级别较低，无法看到详细的上传过程
   - 需要启用 verbose/debug 模式

3. **Direct Message 的权限要求**
   - Bot 向用户发送 DM 时是否需要特殊权限？
   - 文件上传是否有额外限制？

## 建议的调试步骤

1. **启用详细日志**

   ```bash
   # 需要确认如何为源码启动的 OpenClaw 启用 debug 日志
   ```

2. **手动测试 Mattermost API**

   ```bash
   # 使用 bot token 直接调用 /api/v4/files
   # 确认是否是权限问题
   ```

3. **检查 bot 配置**
   - 查看 Mattermost 后台 bot 的权限设置
   - 确认 bot 是否有文件上传权限

## 临时解决方案

如果短期内无法修复，可以考虑：

1. 使用 base64 编码发送图片内容（会很长）
2. 发送图片的文件路径，让用户自行查看
3. 使用外部图床服务，发送图片链接

## 联系信息

- **用户**: Lyle (@lyle)
- **会话**: agent:main:mattermost:direct:6bpnfhfuntnxtmwzc3re6dmi7c
- **报告时间**: 2026-03-05 17:50 GMT+8
