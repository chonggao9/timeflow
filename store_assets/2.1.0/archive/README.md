# 2.1.0-Store-01 交付快照

[返回物料索引](../../README.md) · [本版详情](../README.md)

固定提交 `4e587dfd779b8862571beeb89cf07f0766945407`。使用仓库根目录的 Git 历史恢复原始预览、图标、发布说明和该版物料，避免重复保存整套位图。在空的输出位置生成以下文件，不覆盖已有快照。

```sh
git archive --format=zip --output=TimeFlow-2.1.0-Store-01.zip 4e587dfd779b8862571beeb89cf07f0766945407 store_assets/2.1.0 store_assets/store_listing_preview.html store_assets/app_icon_512x512.png store_assets/app_icon_master_1254.png release_notes.txt
```

解压到独立目录，打开其中的 `store_assets/store_listing_preview.html`。不引用工作区的当前预览。本版共 32 个物料文件，保留当时的横版设计稿。未找到独立排版源稿。
