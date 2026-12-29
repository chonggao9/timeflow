# TimeFlow 2.2.0 商店详情

**2.2.0-Store-01 · 待确认**　版本代码 39。采集与发布状态见[物料索引](../README.md)，本轮[版本记录](archive/README.md)和[设计源稿](source/README.md)单独保存。以下为待录入的主商店详情文案。[双语预览与复制](../index.html#listing)可切换语言。各语言的 `text/` 目录以 title、short、full 三个字段为准。合订稿与离线预览随字段同步更新。

| 语言 | 名称 | 简短说明 | 完整说明 | 合订稿 |
| --- | --- | --- | --- | --- |
| 简体中文 | [名称](zh-CN/text/title.txt) | [简短说明](zh-CN/text/short.txt) | [完整说明](zh-CN/text/full.txt) | [中文](zh-CN/text/listing.txt) |
| 英语（美国） | [名称](en-US/text/title.txt) | [简短说明](en-US/text/short.txt) | [完整说明](en-US/text/full.txt) | [English](en-US/text/listing.txt) |

## 宣传图与截图

[商店设计稿](../index.html#gallery)支持切换语言和画幅、查看原图和下载 PNG。两种语言共用[应用图标](../app_icon_512x512.png)。

| 语言 | 置顶图 | 手机截图 | 平板截图 | 横版设计稿 | 四图预览 |
| --- | --- | --- | --- | --- | --- |
| 简体中文 | [1024 × 500](zh-CN/feature/feature-1024x500.png) | [7 张](zh-CN/phone/) | [7 张](zh-CN/tablet/) | [16∶10](zh-CN/tablet-designs/16x10/) · [16∶9](zh-CN/tablet-designs/16x9/) | [中文](zh-CN/preview.jpg) |
| 英语（美国） | [1024 × 500](en-US/feature/feature-1024x500.png) | [7 张](en-US/phone/) | [7 张](en-US/tablet/) | [16∶10](en-US/tablet-designs/16x10/) · [16∶9](en-US/tablet-designs/16x9/) | [English](en-US/preview.jpg) |

竖版截图来自 `5d9ef90` 的 2.2.0（39）候选 APK，在 Android 15 模拟器上使用虚构数据采集。手机为 1080 × 1920，平板为 1440 × 2560。前六张依次为今日计划、专注、每日习惯、打卡月历、每周报告和统计。最后一张在手机展示时间轴，在平板展示每日回顾。

横版设计稿沿用平板截图编号 01、02、04、05，分别配以晨光、夜色、午后和黄昏的山湖背景。两套尺寸为 2560 × 1600 和 2848 × 1602。四图预览仅用于审稿。

## 提交前

- 在 Play 管理中心选择 TimeFlow（`com.chonggao.timeflow`），进入「商店发布信息」中的主商店详情。按语言填写三个字段，检查保存后的预览。新功能文案配合 2.2.0 上线。
- 按[发布指南](../../docs/guides/google-play.md#品牌资源与截图)用候选包采集中英文真机画面，逐张检查文字、裁切、通知、个人信息和位置数据。横版图中的界面也需同步核对。
- 核对[隐私政策](../../privacy.html)和数据安全表。本机和 WebDAV 备份均为未加密 JSON，WebDAV 仅上传副本。
- [双语更新说明](Google-Play.txt)用于版本发布页，内容来自[项目发布说明](../../release_notes.txt)。商店详情、版本说明和数据安全表分别维护。
