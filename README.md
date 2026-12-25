# LakeHouseLab

在订单数据上比较全量重写（COW）和增量叠加（MOR），可回溯不同快照，并导入 Spark 上 Paimon 与 Iceberg 的实测结果。

![工作台预览](./preview.png)

## 界面与快捷操作

蓝色分层动画和双策略渐变柱状图。 首页插画为装饰动效。右上角可切换明暗主题、暂停动效或进入全屏。按 `Ctrl + K`（macOS 使用 `⌘ + K`）搜索页面，按回车打开首项。偏好保存在当前浏览器。

侧栏的「切换工作台」可打开本机其他服务，使用默认端口 4310 至 4313。

## 本地启动

使用 Node.js 22.12+ 和 npm，在仓库根目录运行

```sh
npm ci
npm test
npm start
```

打开 [本地工作台](http://127.0.0.1:4311)。服务仅监听回环地址，面向本机单用户。可在 .env 中设置 PORT 修改端口。图表、图标由本机依赖提供。

## 本机实验

首次打开会在 .data 生成 12 次提交。打开实时写入页，追加、更新或删除一批订单，也可以每两秒提交一批，最多 30 次。离开写入页会停止定时器。实验限制为单批 5 万、当前版本 30 万行。更新或删除针对主键升序的前 N 行。

COW 每次重写基线，MOR 按顺序合并 JSONL 变更。引擎对两种路径的有效记录排序并计算 SHA-256，摘要一致后原子替换目录清单。合并和恢复均创建新版本，旧文件不自动回收。数据浏览按所选快照检索，最多返回 200 行。

性能对比统计准备并写文件的时间、读取合并时间和本次文件字节数。先 COW 后 MOR，结果包含本地文件缓存影响，不代表任何分布式表格式的性能。使用单个服务进程操作同一目录。

## Spark 双格式实验（选配）

在已有 PySpark 环境中，先按 [Paimon Spark 指南](https://paimon.apache.org/docs/master/spark/quick-start/) 和 [Iceberg Spark 指南](https://iceberg.apache.org/docs/latest/spark-getting-started/) 配置适配集群版本的连接器，注册名为 paimon、iceberg 的 catalog。两边需有可写的 default 命名空间及独立实验仓库。建议使用 client 部署模式，便于取回驱动端报告。

```sh
spark-submit spark_compare.py --batch-size 100000 --batches 5 --output comparison.json
```

脚本创建两个带随机后缀的追加表，不删除已有数据。各轮写入相同 ID 序列，校验行数及金额总和，记录写入与聚合毫秒数。可通过 `--first iceberg` 反转执行顺序。将输出文件导入「Spark 对比」。实验表会保留，请按报告内的精确表名管理生命周期。

本地测试覆盖快照回溯、摘要一致性和重启。Spark 脚本仅完成命令行与模拟结果导入检查，未连接实际集群。
