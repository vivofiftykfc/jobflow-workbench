<p align="center">
  <img src="docs/images/cover.svg" width="100%" alt="Jobflow Workbench · 岗位筛选、材料版本、投递跟进">
</p>

<p align="center">
  <strong>把一份职位描述、为它改过的简历和下一次跟进放在一起。</strong>
</p>
<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="#从一条职位开始">使用示例</a> ·
  <a href="#让助手参与">Agent Skill</a> ·
  <a href="references/workflow.md">命令行与批量导入</a> ·
  <a href="#数据与隐私">数据与隐私</a>
</p>

Jobflow 是一个用 Python 标准库搭建的本地求职工作台。打开浏览器就能筛选职位、保存多版材料、记录面试和回访日期。网页可以独立运行，无需账号、模型密钥或额外的数据库服务。

![岗位列表和详情并排展示，可按关键词、最低日薪、每周出勤和投递阶段筛选](docs/images/overview.png)

> 截图使用虚构数据。首次启动是空白工作台，不会自动读取简历或招聘账号。

## 快速开始

使用 **Python 3.10 或更高版本**。下载仓库并解压，在包含 `SKILL.md` 的目录运行以下命令。

```sh
python -X utf8 scripts/workbench.py serve
```

打开 [http://127.0.0.1:8765](http://127.0.0.1:8765)。如果端口已占用，在命令末尾加上 `--port 8766`，然后打开终端显示的地址。按 `Ctrl+C` 关闭服务，已保存的记录会保留。

## 从一条职位开始

例如，你想找每周最多到岗三天的产品设计实习。先在 **收录岗位** 中粘贴公开链接和职位描述，再填写招聘方明确给出的日薪和出勤天数。输入关键词「设计」，把每周最多天数设为 3，就能逐条比较职责和要求。

**薪资或出勤没写怎么办？** 留空即可。开启对应数字筛选后，未知值会暂时隐藏。清空筛选条件，就能找回这些岗位，单独向招聘方核实。

| 手头有什么 | 怎么收录 |
| --- | --- |
| 一条公开招聘信息 | 点 **收录岗位**，填写公司、职位、HTTPS 链接和 JD |
| 一家公司的公开招聘页 | 在 **招聘来源** 添加 [Greenhouse](https://developers.greenhouse.io/job-board.html) 或 [Lever](https://github.com/lever/postings-api) 的企业站点标识，保存后点 **更新岗位** |
| 已整理的一批岗位 | 参考 [JSON 示例和导入命令](references/workflow.md)，每批最多 500 条 |

同一链接再次导入时，工作台会更新 JD 简介，保留已有材料和跟进记录。**刷新数据** 只重读本地数据库。要查询招聘网站，请在 **招聘来源** 中更新相应企业。Lever 每次最多读取前 1,000 条。旧岗位不会因为某次未返回而消失，申请前请核对原页。

### 面试前，找回上次发出的版本

<table>
<tr>
<th width="50%">保存材料版本</th>
<th width="50%">安排下一步</th>
</tr>
<tr>
<td valign="top"><img src="docs/images/versions.png" alt="材料版本列表、编辑另存、打印和操作记录"></td>
<td valign="top"><img src="docs/images/follow.png" alt="更新面试阶段、跟进日期和备注"></td>
</tr>
<tr>
<td valign="top">在材料正文第一行注明用途，例如「一面作品集讲解」。选择 <strong>编辑并另存</strong> 保留旧稿，或用 <strong>打印 / PDF</strong> 导出当前版本。</td>
<td valign="top">把阶段改为 <strong>面试</strong>，填下次联系日期和准备事项。打开 <strong>待跟进</strong> 就能查看到期记录。工作台不会自动发消息。</td>
</tr>
</table>

## 让助手参与

仓库根目录也是一个 Agent Skill。把整个 `jobflow-workbench` 目录放进客户端支持的技能目录，保留 [SKILL.md](SKILL.md)、[scripts](scripts) 和 [references](references) 的相对位置。重新加载技能后，可以这样开始。

**筛选岗位**

> 用 $jobflow-workbench 对比下面三份 JD。把硬性要求、加分项和未写明的条件分开，列出最影响选择的三个问题。

**逐岗修改材料**

> 根据我提供的去标识化项目要点，逐条对照这份 JD。先指出证据缺口，再给出修改前后对照。保留原始数字和职责范围，缺少的信息留空。

**准备面试**

> 按岗位职责列出可能追问的项目细节，再帮我准备几个问题，确认日常工作量、带教安排和交付标准。

网页负责记录和检索，JD 简介从原文按句提取。联网调研、证据对照和文字改写由运行技能的助手完成，具体能力取决于客户端。工作台不会登录招聘账号、发送申请或自动推断投递结果。

## 数据与隐私

- **存放位置**　默认保存在用户主目录下的 `.jobflow-local/workbench.sqlite3`。设置 `JOBFLOW_HOME` 可指定仓库外的独立目录。
- **访问范围**　服务只监听本机回环地址。数据库为明文 SQLite 文件，请避免共享或云同步目录。备份前先关闭服务。
- **对外请求**　主动更新招聘来源时才会查询对应公开接口。使用远程助手前，请自行移除姓名、联系方式、私有链接和其他敏感内容。
- **操作记录**　每个岗位显示最近 500 条全局操作中与它相关的记录。跟进日期用于页面筛选，不会在后台推送提醒。

<details>
<summary><strong>开发与测试</strong></summary>

测试使用临时数据目录和模拟招聘源，无需联网或招聘账号。

```sh
python -X utf8 -m unittest discover -s tests -v
```

| 文件 | 用途 |
| --- | --- |
| [SKILL.md](SKILL.md) | 助手的任务流程与隐私边界 |
| [workbench.py](scripts/workbench.py) | 本地服务、命令行、招聘源与 SQLite |
| [index.html](scripts/index.html) | 工作台界面 |
| [workflow.md](references/workflow.md) | 数据格式、导入与刷新说明 |
| [test_workbench.py](tests/test_workbench.py) | 数据隔离、更新、导入与回滚测试 |

</details>
