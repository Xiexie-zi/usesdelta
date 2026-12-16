# UsesDelta

[English](README.md) · [下载免安装版](https://github.com/Xiexie-zi/usesdelta/releases/latest/download/UsesDelta.html) · [查看真实案例](docs/case-study.md)

**升级一个 GitHub Action，自己的工作流到底要改哪几行？**

UsesDelta 对比新旧版本声明，再看你的工作流传了哪些参数、读了哪些输出。报告会把需要处理的变化放在前面，点行号就能看到原文。提供浏览器单文件、命令行和 GitHub Action 三种用法。

![中文版示例，标出两处旧参数和一项需要复核的运行时变化](docs/preview-zh.png)

## 第一次使用

1. 下载 [UsesDelta.html](https://github.com/Xiexie-zi/usesdelta/releases/latest/download/UsesDelta.html)，双击用现代浏览器打开。无需安装运行环境，无需账号或 API 密钥。右上角可以切换语言。
2. 点示例报告的 `coverage.yml:10`，删去选中的 `gcov` 一行，再点「比较版本」。直接影响会从两项变成一项。这个例子可以离线使用。
3. 切到「公开 PR」，填入自己的 GitHub PR 链接，也可以点击「填入 DDNet #7995」试用。报告中的行号会打开对应提交的原文。私有项目请选择「本地 YAML」。

在[固定版本的历史回放](docs/case-study.md)中，Codecov 的两个版本间移除了 17 个输入。DDNet 的工作流使用了其中两个，分布在六行。这个公开案例用于验证工具，未声称相关项目在用 UsesDelta。

## 在自己的项目里使用

下载 [usesdelta.cjs](https://github.com/Xiexie-zi/usesdelta/releases/latest/download/usesdelta.cjs)，用 Node.js 20 或更新版本执行。源码仓库中使用 `node dist/usesdelta.cjs`。

```sh
# 离线演示
node usesdelta.cjs demo --lang zh

# 查看公开 PR 并生成 Markdown 报告
node usesdelta.cjs github https://github.com/ddnet/ddnet/pull/7995 --lang zh --format markdown --fail-on never

# 检查你的工作流是否依赖旧版的默认值
node usesdelta.cjs diff actions/labeler@v4.3.0 v5.0.0 --workflow .github/workflows/labels.yml --lang zh

# 离线对比两个 action.yml，也可以传入两份含 workflow_call 的工作流
node usesdelta.cjs diff old/action.yml new/action.yml --workflow ci.yml --uses owner/repo --lang zh

# 对比两份调用方文件，或检查本地分支相对共同祖先的变动
node usesdelta.cjs check before.yml after.yml --allow actions/checkout,actions/setup-node
node usesdelta.cjs pr --base origin/main --head HEAD --allow actions/checkout
```

直接比较时，`--workflow` 可以传文件、工作流目录或仓库根目录。省略时检查整个接口。`--uses` 填写仓库与子路径，不含版本。直接对比会查看路径匹配的所有调用，不限原版本。自动检查 PR 时，只配对同一任务内依赖路径相同且版本发生变化的调用。

## 读懂报告

| 分类 | 含义 |
| --- | --- |
| 直接影响 | 移除仍在传入的参数或密钥，移除仍被读取的输出，收紧必填项或改变已传入参数的类型。没有提供调用方时显示潜在影响 |
| 需复核 | 更换运行时、弃用参数、改变调用方依赖的默认值，或发现无法确定的动态引用和密钥继承 |
| 未直接用到 | 声明有变化，当前文件中没有匹配到直接影响。例如默认值变了，但调用方显式传了值 |
| 其他变更 | 增加可选参数、增加输出或放宽要求 |

报告按每组版本的声明变化计数，同一参数涉及多处时会列出所有行号。`--all` 展开全部变化，`--format json` 导出结构化数据。

默认 `--fail-on impact` 在命中直接影响时返回 1。`review` 会把需复核项也计入，`never` 只报告。没有达到阈值返回 0。检查不完整或输入错误始终返回 2。演示命令成功时返回 0。[GitHub Action 配置示例](README.md#add-a-pr-check)使用只读权限，并在任务摘要展示结果。

## 哪些情况需要人工判断

公开 PR 返回 HTTP 403 或 429 时，请检查 [GitHub API 限额](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)。同一网络的匿名请求可能共用额度。额度用完时可以等待恢复，也可以先用「本地 YAML」比较文件，无需填写账号令牌。普通的 403 也可能表示没有访问权限。

- 工具只读声明，不运行第三方代码。上游只改内部实现时可能没有提示。[普通 Action 的必填声明](https://docs.github.com/en/actions/reference/workflows-and-actions/metadata-syntax)也不总会让任务失败。仍需查看迁移说明并运行实际测试。
- 本地比较不联网。公开版本向 GitHub 请求仓库路径和版本，公开 PR 模式还读取公开 PR 元数据和变更文件。工具不上传本地 YAML。报告会列出文件名、标识符、密钥名称和行号，不记录参数值或密钥值。对外分享前请核对名称。
- 比较本地工作流或 Git 版本时，`--allow` 指定可查询的公开仓库。`--online` 和 Action 中的 `allow: '*'` 会查询全部匹配项，可能向 GitHub 发送私有依赖名称、路径和版本。建议按需放行。
- 新增、删除、改名的文件，改名的任务，本地动作和 Docker 镜像不参与 PR 自动配对。不执行动态表达式，不递归展开整个调用链。遇到 YAML 别名、旧版本不明确或无法读取的文件时会报告未完成。
- 每份 YAML 上限 1 MiB，每次最多比较 32 组升级。公开 PR 最多 300 个变更文件和 25 份已修改工作流，本地 Git 最多 80 份。版本标签按查询时的指向读取，复现实验建议使用完整提交 SHA。

[开发与贡献](CONTRIBUTING.md) · [版本记录](CHANGELOG.md) · [MIT 许可证](LICENSE)
