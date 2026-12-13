# 操作与数据格式

运行环境为 Python 3.10 或以上。命令从技能目录启动。无图形环境时可使用命令行。

| 操作 | 命令 |
|---|---|
| 启动本机界面 | python -X utf8 scripts/workbench.py serve |
| 列出编号 | python -X utf8 scripts/workbench.py list |
| 导入 UTF-8 JSON 数组 | python -X utf8 scripts/workbench.py import --file 外部文件 |
| 刷新所有已配置公开来源 | python -X utf8 scripts/workbench.py refresh |
| 为指定编号新增文字材料 | python -X utf8 scripts/workbench.py version --id 岗位编号 --file 外部文件 |

import 和 version 也可从标准输入读取，不必在仓库内创建中间文件。不要在命令行参数里写入敏感信息。只接受公开职位链接。每批最多 500 条，按规范化后的 URL 更新。使用同一链接更新时保留进度、版本和已有的非空薪资及出勤数据。以下是纯虚构的格式示例。

```json
[
  {
    "company": "Example Organization",
    "title": "Example Role",
    "url": "https://example.invalid/jobs/example",
    "city": "",
    "jd": "负责维护公开示例的数据质量，编写测试并记录结果。要求能阅读现有测试用例。",
    "pay": null,
    "days": null
  }
]
```

pay 是可比较的最低日薪整数，days 是每周最低到岗天数。币种不同、月薪无法折算或出勤信息冲突时留空，并在 jd 中写明。来源中的联系方式、追踪参数、登录链接和私人对话不应导入。原文过长时可保留已核实的摘要，说明是摘要。

## 核对结果

- 来源核验保留职位页链接、核对日期、有效性与异常情况。刷新时间只代表抓取时间。
- 条件对照区分「符合」「证据不足」「明确不符」。日薪及出勤过滤器开启时排除相应未知项。
- 估算有效时薪时使用同一周期的收入减增量成本，再除以在岗、通勤和额外工作总时长。未知工时只做假设情景。
- 申请材料按岗位分版本，打印前检查页数、文字、链接和事实。记录下一步和日期，到期列表仅在打开页面时显示。
